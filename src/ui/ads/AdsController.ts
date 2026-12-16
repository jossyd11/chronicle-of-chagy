import { V1_FORMATS, canShow, type AdContext, type AdFlags } from '../../core/ads/adPolicy';
import { AD_OFFER_TEXT, rewardFor } from '../../core/ads/adRewards';
import { parseSwitch, resolveSwitch, type SwitchKey } from '../../core/ads/adSwitch';
import type { AdPlacement, AdProvider } from '../../core/ads/adTypes';
import type { GamePhase, PlatformInfo } from '../../core/platform/platform';
import { ADS_BUILD, type AdMobHooks, type AdMobSession, type AdsBuildConfig, type FireosAdsConfig, type PlaygamaAdsConfig } from './adsBuild';
import { noAdsProvider } from './noAdsProvider';
import { persist } from '../../game/persist';
import { notifyAdBonus, setAdBonusApi, type BonusKind } from './adBonus';

/**
 * Puts the v1 ad placements around the game, through the `AdProvider` interface and the
 * policy in core/ads (docs/SOLANA_DAPP_STORE_PLAN.md, Addendum 1):
 * - rewarded revive: an opt-in button on the end screen after a defeat by damage, once per run,
 *   never in the Daily Challenge; the reward is granted only after AdMob reports it earned;
 * - run-end interstitial: when the player leaves the end screen (AGAIN), after the first runs,
 *   at most one per 4 minutes and three per session;
 * - menu banner: title and end screens only, hidden for every moment of a run.
 * Does nothing at all in the web build (no config) or outside the native Android shell.
 */
export interface AdHooks {
  phase(): GamePhase;
  revive(hpFraction: number, invulnSec: number): boolean;
  suspendAudio(): void;
  resumeAudio(): void;
  /** The run-end screen has a shard bonus or the daily chest that a rewarded ad could pay (the economy). */
  bonusOffered(): boolean;
}

interface RunEnd {
  win: boolean;
  cause: string;
  daily: boolean;
  revived: boolean;
}

const SWITCH_TIMEOUT_MS = 4000;
const RUNS_KEY = 'chagy.ads.runs';

function readNumber(key: string): number {
  const n = Number(persist.getItem(key));
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function writeValue(key: string, v: string): void {
  persist.setItem(key, v);
}

export class AdsController {
  private provider: AdProvider = noAdsProvider;
  private flags: AdFlags = { enabled: false, formats: V1_FORMATS };
  private consentReady = false;
  private last: RunEnd | null = null;
  private runs = readNumber(RUNS_KEY);
  private readonly interstitialsShown: number[] = [];
  private busy = false;
  private passAgain = false;
  private reviveBtn: HTMLButtonElement | null = null;
  private note: HTMLElement | null = null;
  private noteTimer = 0;

  constructor(private readonly hooks: AdHooks, platform: PlatformInfo) {
    if (!ADS_BUILD) return;
    // AdMob and DT Exchange only exist inside their native Android shells
    if ((ADS_BUILD.kind === 'admob' || ADS_BUILD.kind === 'dtexchange') && !platform.native) return;
    window.addEventListener('chagy:run-start', () => this.onRunStart());
    setAdBonusApi({ available: (k) => this.bonusAvailable(k), watch: (k) => this.watchBonus(k) });
    window.addEventListener('chagy:run-end', (e) => this.onRunEnd((e as CustomEvent<RunEnd>).detail));
    document.addEventListener('visibilitychange', () => void this.refreshBanner());
    document.getElementById('btn-again')?.addEventListener('click', (e) => this.onAgain(e), true);
    void this.start();
  }

  private async start(): Promise<void> {
    if (ADS_BUILD!.kind === 'playgama') return this.startPlaygama(ADS_BUILD as PlaygamaAdsConfig);
    if (ADS_BUILD!.kind === 'dtexchange') { const cfg = ADS_BUILD as FireosAdsConfig; return this.startNative(cfg, 'fireos', async (c, hooks) => (await c.loadProvider()).createDtExchangeProvider(c, hooks)); }
    const cfg = ADS_BUILD as AdsBuildConfig;
    return this.startNative(cfg, cfg.build, async (c, hooks) => (await c.loadProvider()).createAdMobProvider(c, hooks));
  }

  /** Shared startup for every native-shell ad kind (AdMob's build types, or the Fire OS build): the kill switch, then the provider, then the first preloads. */
  private async startNative<C extends { switchUrl: string }>(cfg: C, switchKey: SwitchKey, create: (cfg: C, hooks: AdMobHooks) => Promise<AdMobSession | null>): Promise<void> {
    if (!(await this.readSwitch(cfg.switchUrl, switchKey))) {
      console.info(`[ads] switched off for ${switchKey} builds (ads-switch.json)`);
      return;
    }
    let session: AdMobSession | null = null;
    try {
      session = await create(cfg, {
        onBannerHeight: (px) => document.documentElement.style.setProperty('--ad-banner-h', `${Math.round(px)}px`),
        onReadyChange: () => this.refreshOffers(),
      });
    } catch (err) {
      console.warn('[ads] the ad module failed to load; no ads', err);
    }
    if (!session) return;
    this.provider = session.provider;
    this.consentReady = session.provider.id !== 'none';
    this.flags = { enabled: true, formats: V1_FORMATS };
    if (session.privacyOptionsRequired) this.addPrivacyButtons(session);
    if (!this.consentReady) return;
    this.provider.load('rewarded');
    this.provider.load('interstitial');
    await this.refreshBanner();
  }

  /** Playgama: the platform handles consent and frequency; the game only chooses the moments. */
  private async startPlaygama(cfg: PlaygamaAdsConfig): Promise<void> {
    try {
      const mod = await cfg.loadProvider();
      this.provider = mod.createPlaygamaProvider({ onReadyChange: () => this.refreshOffers() });
    } catch (err) {
      console.warn('[ads] the Bridge ad module failed to load; no ads', err);
      return;
    }
    this.consentReady = this.provider.id !== 'none';
    this.flags = { enabled: this.consentReady, formats: V1_FORMATS, platformFrequency: true };
    if (!this.consentReady) return;
    this.provider.load('rewarded');
    this.provider.load('interstitial');
    await this.refreshBanner();
  }

  /** The remote kill switch, with the last answer cached for offline launches. */
  private async readSwitch(switchUrl: string, switchKey: SwitchKey): Promise<boolean> {
    const cacheKey = `chagy.ads.switch.${switchKey}`;
    let cached: boolean | null = null;
    const c = persist.getItem(cacheKey);
    cached = c === '1' ? true : c === '0' ? false : null;
    let remote: boolean | null = null;
    const ctl = new AbortController();
    const t = window.setTimeout(() => ctl.abort(), SWITCH_TIMEOUT_MS);
    try {
      const res = await fetch(switchUrl, { cache: 'no-store', signal: ctl.signal });
      if (res.ok) remote = parseSwitch(await res.json(), switchKey);
    } catch {
      remote = null;
    } finally {
      window.clearTimeout(t);
    }
    if (remote !== null) writeValue(cacheKey, remote ? '1' : '0');
    return resolveSwitch(remote, cached, switchKey);
  }

  private ctx(): AdContext {
    const l = this.last;
    return {
      phase: this.hooks.phase(),
      hidden: document.hidden,
      consentReady: this.consentReady,
      dailyRun: l?.daily ?? false,
      runsFinished: this.runs,
      win: l?.win ?? false,
      cause: l?.cause ?? null,
      revivedThisRun: l?.revived ?? false,
      bonusOffered: this.hooks.bonusOffered(),
      now: performance.now(),
      interstitialsShown: this.interstitialsShown,
    };
  }

  private allowed(p: AdPlacement): boolean {
    return canShow(p, this.ctx(), this.flags).ok;
  }

  private async refreshBanner(): Promise<void> {
    if (this.busy) return;
    if (this.allowed('menu-banner')) await this.provider.showBanner();
    else await this.provider.hideBanner();
  }

  private onRunStart(): void {
    this.last = null;
    this.removeRevive();
    void this.provider.hideBanner();
  }

  private onRunEnd(d: RunEnd): void {
    this.last = { ...d };
    // a revived run that ends again is still one run
    if (!d.revived) {
      this.runs += 1;
      writeValue(RUNS_KEY, String(this.runs));
    }
    // a run end is a natural break: top up anything not loaded (no loop, AD10)
    if ((this.allowed('rewarded-revive') || this.allowed('rewarded-bonus')) && !this.provider.isReady('rewarded')) this.provider.load('rewarded');
    if (this.allowed('run-end-interstitial') && !this.provider.isReady('interstitial')) this.provider.load('interstitial');
    this.refreshOffers();
    void this.refreshBanner();
  }

  private refreshOffers(): void {
    notifyAdBonus();
    const want = this.allowed('rewarded-revive') && this.provider.isReady('rewarded');
    if (!want) {
      if (!this.busy) this.removeRevive();
      return;
    }
    if (this.reviveBtn) return;
    const again = document.getElementById('btn-again');
    if (!again?.parentElement) return;
    const b = document.createElement('button');
    b.id = 'btn-revive';
    b.type = 'button';
    b.className = 'ghost ad-offer';
    b.innerHTML = `<span class="ad-tag">AD</span><span></span>`;
    b.lastElementChild!.textContent = AD_OFFER_TEXT['rewarded-revive'] ?? 'WATCH AN AD';
    b.addEventListener('click', () => void this.watchRevive());
    again.parentElement.insertBefore(b, again);
    this.reviveBtn = b;
  }

  private removeRevive(): void {
    this.reviveBtn?.remove();
    this.reviveBtn = null;
  }

  private async watchRevive(): Promise<void> {
    if (this.busy || !this.allowed('rewarded-revive')) return;
    this.busy = true;
    if (this.reviveBtn) this.reviveBtn.disabled = true;
    await this.provider.hideBanner();
    this.hooks.suspendAudio();
    const result = await this.provider.show('rewarded-revive');
    this.hooks.resumeAudio();
    this.busy = false;
    const reward = rewardFor('rewarded-revive', result, this.last?.daily ?? true);
    if (reward?.kind === 'revive' && this.hooks.revive(reward.hpFraction, reward.invulnSec)) {
      if (this.last) this.last.revived = true;
      this.removeRevive();
      return;
    }
    this.notify(result === 'skipped' ? 'NO REVIVE · THE AD WAS CLOSED BEFORE THE END' : 'NO AD AVAILABLE RIGHT NOW');
    this.removeRevive();
    void this.refreshBanner();
  }

  /** A rewarded ad for a shard bonus could play now: the same placement, caps and Daily rules as the revive. */
  private bonusAvailable(_kind: BonusKind): boolean {
    return !this.busy && this.allowed('rewarded-bonus') && this.provider.isReady('rewarded');
  }

  /** Play the rewarded ad for a bonus. True only when it completed (a skipped or failed ad pays nothing). */
  private async watchBonus(_kind: BonusKind): Promise<boolean> {
    if (!this.bonusAvailable(_kind)) return false;
    this.busy = true;
    await this.provider.hideBanner();
    this.hooks.suspendAudio();
    const result = await this.provider.show('rewarded-bonus');
    this.hooks.resumeAudio();
    this.busy = false;
    const reward = rewardFor('rewarded-bonus', result, this.last?.daily ?? true);
    if (!this.provider.isReady('rewarded')) this.provider.load('rewarded');
    notifyAdBonus();
    void this.refreshBanner();
    if (reward?.kind === 'double-bonus') return true;
    this.notify(result === 'skipped' ? 'NO BONUS · THE AD WAS CLOSED BEFORE THE END' : 'NO AD AVAILABLE RIGHT NOW');
    return false;
  }

  /** AGAIN on the end screen: the capped interstitial plays first, then the new run starts. */
  private onAgain(e: Event): void {
    if (this.passAgain) return;
    if (this.busy) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    if (!this.allowed('run-end-interstitial')) return;
    if (!this.provider.isReady('interstitial')) {
      this.provider.load('interstitial');
      return;
    }
    e.preventDefault();
    e.stopImmediatePropagation();
    const btn = e.currentTarget as HTMLElement;
    void (async () => {
      this.busy = true;
      const label = btn.textContent;
      btn.textContent = 'AD LOADING…';
      btn.setAttribute('aria-busy', 'true');
      await this.provider.hideBanner();
      this.hooks.suspendAudio();
      const result = await this.provider.show('run-end-interstitial');
      this.hooks.resumeAudio();
      if (result === 'completed' || result === 'skipped') this.interstitialsShown.push(performance.now());
      this.busy = false;
      btn.textContent = label;
      btn.removeAttribute('aria-busy');
      this.passAgain = true;
      btn.click();
      this.passAgain = false;
    })();
  }

  private addPrivacyButtons(session: AdMobSession): void {
    const make = (): HTMLButtonElement => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ghost ad-privacy';
      b.textContent = 'AD PRIVACY';
      b.addEventListener('click', () => void session.showPrivacyOptions());
      return b;
    };
    document.querySelector('#title .menu .row')?.appendChild(make());
    const pauseLinks = document.querySelector('#pause .doc-links');
    pauseLinks?.parentElement?.insertBefore(make(), pauseLinks);
  }

  private notify(text: string): void {
    if (!this.note) {
      this.note = document.createElement('div');
      this.note.id = 'ad-note';
      this.note.setAttribute('role', 'status');
      document.body.appendChild(this.note);
    }
    this.note.textContent = text;
    this.note.classList.add('show');
    window.clearTimeout(this.noteTimer);
    this.noteTimer = window.setTimeout(() => this.note?.classList.remove('show'), 2600);
  }
}
