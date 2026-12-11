import { parseCommand } from '../../core/kick/commands';
import { ELITE_SWARM_SIZE, EffectGate, HEAL_HP, POLL_EVERY_S, POLL_FIRST_S, POLL_OPEN_S, SWARM_SIZE } from '../../core/kick/effects';
import type { EffectKind, StreamEvent, StreamHooks } from '../../core/kick/kickTypes';
import { DEFAULT_SHOW, type AlertKind, type OverlayAlert, type OverlayShow, type OverlayState } from '../../core/kick/overlayState';
import { EFFECT_LABEL, POLL_OPTIONS, Poll } from '../../core/kick/poll';
import { rewardEffect } from '../../core/kick/rewards';
import { persist } from '../../game/persist';
import { HttpBackend, NotConnected, type KickBackend, type KickMe } from './backend';
import { KickHud } from './KickHud';
import { StreamerPanel, type PanelSettings } from './StreamerPanel';
import { SimBackend } from './simBackend';
import { appAuth, takeAppSignIn } from './appAuth';
import { streamContext, type StreamContext } from '../stream/device';
import './kick.css';

/**
 * Kick Streamer Mode for YAWA ZONE GENESIS. A streamer connects their Kick channel from the
 * title menu; their chat can then help or hinder the run (commands, votes, channel point
 * rewards), alerts play in the game and on the OBS overlay, results are posted to chat, and
 * every run counts on the global streamers leaderboard.
 *
 * Rules: chat effects only happen mid-run, never in a Daily Challenge, with cooldowns per effect
 * and per viewer, and the streamer can stop them all at once. Web build only (app.ts).
 */

const SETTINGS_KEY = 'chagy.kick.settings';
const ALERT_KEEP = 8;
const PAID_TTL_MS = 120_000;
const PAID_GAP_S = 1.5;

interface Paid {
  effect: EffectKind;
  by: string;
  size?: number;
  at: number;
}

function loadSettings(): PanelSettings {
  const d: PanelSettings = { effects: true, votes: true, chat: true, intensity: 'normal', show: { ...DEFAULT_SHOW } };
  try {
    const raw = JSON.parse(persist.getItem(SETTINGS_KEY) ?? '{}') as Partial<PanelSettings>;
    return {
      effects: typeof raw.effects === 'boolean' ? raw.effects : d.effects,
      votes: typeof raw.votes === 'boolean' ? raw.votes : d.votes,
      chat: typeof raw.chat === 'boolean' ? raw.chat : d.chat,
      intensity: raw.intensity === 'low' || raw.intensity === 'high' || raw.intensity === 'normal' ? raw.intensity : d.intensity,
      show: { ...d.show, ...(raw.show && typeof raw.show === 'object' ? raw.show : {}) } as OverlayShow,
    };
  } catch {
    return d;
  }
}

export class StreamerController {
  private me: KickMe = { connected: false };
  private settings = loadSettings();
  private stopped = false;
  private readonly gate = new EffectGate(this.settings.intensity);
  private poll: Poll | null = null;
  private playClock = 0;
  private nextPollAt = POLL_FIRST_S;
  private lastPaidAt = -Infinity;
  private runEffects = 0;
  private alerts: OverlayAlert[] = [];
  private paid: Paid[] = [];
  private accept: string[] = [];
  private reject: string[] = [];
  private cursor = '';
  private eventsDue = 0;
  private stateDue = 0;
  private stateDirty = true;
  private failures = 0;
  private alertN = 0;
  private readonly hud: KickHud;
  private readonly panel: StreamerPanel;
  /** Simulator only (?kicksim&kickpoll=N): votes open after N s and last N s, for quick checks. */
  private readonly quickPoll: number | null;

  constructor(private readonly hooks: StreamHooks, private readonly backend: KickBackend, configured: boolean, externalLinks: boolean, ctx: StreamContext = 'desktop') {
    const qp = Number(new URLSearchParams(location.search).get('kickpoll'));
    this.quickPoll = backend.sim && qp > 0 ? qp : null;
    this.hud = new KickHud();
    this.panel = new StreamerPanel(backend, this.settings, configured, externalLinks, {
      connect: () => backend.login(),
      disconnect: () => void this.disconnect(),
      settings: (s) => this.applySettings(s),
      stopAll: () => this.toggleStop(),
      rewards: (action) => this.setRewards(action),
      resetOverlay: () => backend.resetOverlay(),
    }, ctx);
    window.addEventListener('chagy:run-start', () => this.onRunStart());
    window.addEventListener('chagy:run-end', (e) => void this.onRunEnd((e as CustomEvent<{ daily: boolean }>).detail));
    window.addEventListener('chagy:kick-sim-login', () => void this.refreshMe(true, true));
    window.addEventListener('chagy:kick-app-login', () => {
      const done = takeAppSignIn();
      if (done) void this.refreshMe(true, done.streaming);
    });
    window.addEventListener('chagy:kick-app-error', (e) => {
      this.panel.showError((e as CustomEvent<string>).detail);
      this.panel.open();
    });
    const q = new URLSearchParams(location.search);
    const appIn = takeAppSignIn();
    void this.refreshMe(q.get('kick') === 'connected' || !!appIn, q.get('streaming') === '1' || !!appIn?.streaming);
    this.handleReturnParams();
    window.setInterval(() => this.tick(), 250);
  }

  // ---------- session ----------

  private handleReturnParams(): void {
    const u = new URL(location.href);
    const kick = u.searchParams.get('kick');
    if (!kick) return;
    if (kick === 'error') this.panel.showError(u.searchParams.get('reason') ?? 'unknown');
    if (kick === 'error') this.panel.open();
    u.searchParams.delete('kick');
    u.searchParams.delete('reason');
    u.searchParams.delete('streaming');
    history.replaceState(null, '', u);
  }

  private async refreshMe(justConnected = false, goLive = false): Promise<void> {
    this.me = await this.backend.me();
    this.panel.setMe(this.me);
    this.hud.setConnected(this.me.connected, this.badgeText());
    if (this.me.connected && justConnected) {
      this.panel.open();
      if (goLive && this.me.streaming) {
        window.setTimeout(() => this.panel.focusGoLive(), 300);
        return;
      }
      this.pushAlert('rank', 'STREAMER MODE ON', `@${this.me.user?.name ?? 'you'} · chat is in the zone`);
      if (this.settings.chat) void this.backend.chat('hello');
    }
  }

  private async disconnect(): Promise<void> {
    await this.backend.logout();
    this.me = { connected: false };
    this.cursor = '';
    this.poll = null;
    this.paid = [];
    this.panel.setMe(this.me);
    this.hud.setConnected(false, '');
  }

  private applySettings(s: PanelSettings): void {
    this.settings = s;
    this.gate.setIntensity(s.intensity);
    persist.setItem(SETTINGS_KEY, JSON.stringify(s));
    if (!s.votes) this.poll = null;
    this.stateDirty = true;
    this.hud.setConnected(this.me.connected, this.badgeText());
  }

  private toggleStop(): boolean {
    this.stopped = !this.stopped;
    if (this.stopped) {
      this.poll = null;
      this.paid = [];
    }
    this.stateDirty = true;
    this.hud.setConnected(this.me.connected, this.badgeText());
    return this.stopped;
  }

  private async setRewards(action: 'install' | 'remove'): Promise<boolean | null> {
    const r = await this.backend.rewards(action);
    if (r !== null) this.me = { ...this.me, rewardsInstalled: r };
    return r;
  }

  private badgeText(): string {
    if (this.stopped) return 'CHAT EFFECTS STOPPED';
    if (this.hooks.daily()) return 'DAILY CHALLENGE · CHAT EFFECTS OFF';
    if (!this.settings.effects) return 'ALERTS ONLY';
    return `CHAT ON · ${this.settings.intensity.toUpperCase()}`;
  }

  // ---------- run lifecycle ----------

  private onRunStart(): void {
    this.gate.resetEffects();
    this.lastPaidAt = -Infinity;
    this.runEffects = 0;
    this.playClock = 0;
    this.nextPollAt = this.quickPoll ?? POLL_FIRST_S;
    this.poll = null;
    this.stateDirty = true;
    this.hud.setConnected(this.me.connected, this.badgeText());
  }

  private async onRunEnd(d: { daily: boolean }): Promise<void> {
    this.poll = null;
    this.stateDirty = true;
    if (!this.me.connected || d?.daily) return;
    const s = this.hooks.state();
    if (s.seconds < 15) return;
    const res = await this.backend.run({ score: s.score, tier: s.tier, region: s.region, kills: s.kills, seconds: s.seconds, chatEffects: this.runEffects });
    if (res?.improved && res.rank) this.pushAlert('rank', 'NEW WEEKLY BEST', `#${res.rank} of ${res.of} streamers · ${res.best.toLocaleString()}`);
    if (res?.rank) {
      this.me = { ...this.me, rank: { rank: res.rank, best: res.best, of: res.of } };
      this.panel.setMe(this.me);
    }
    if (this.settings.chat) void this.backend.chat('run', { score: s.score, tier: s.tier, region: s.region, rank: res?.rank ?? 0, chatEffects: this.runEffects });
  }

  // ---------- effects ----------

  private effectsAllowed(): boolean {
    return this.me.connected && this.settings.effects && !this.stopped && this.hooks.phase() === 'playing' && !this.hooks.daily();
  }

  private play(effect: EffectKind, by: string, size?: number): boolean {
    if (!this.effectsAllowed()) return false;
    const ok = effect === 'heal' ? this.hooks.heal(HEAL_HP) : effect === 'swarm' ? this.hooks.swarm(size ?? SWARM_SIZE) : this.hooks.supply();
    if (ok) {
      this.runEffects += 1;
      this.pushAlert('effect', size && size > SWARM_SIZE ? 'ELITE SWARM' : EFFECT_LABEL[effect], `by @${by}`);
    }
    return ok;
  }

  private queuePaid(effect: EffectKind, by: string, size?: number): void {
    if (!this.settings.effects || this.stopped || this.hooks.daily()) return;
    if (this.paid.length < 6) this.paid.push({ effect, by, size, at: Date.now() });
  }

  private pushAlert(kind: AlertKind, title: string, sub: string): void {
    const a: OverlayAlert = { id: `a${Date.now().toString(36)}${++this.alertN}`, kind, title, sub, at: Date.now() };
    this.alerts = [...this.alerts, a].slice(-ALERT_KEEP);
    this.hud.alert(a);
    this.stateDirty = true;
  }

  private onEvent(ev: StreamEvent): void {
    const who = ev.user.name;
    const viewer = ev.user.id !== null ? `u${ev.user.id}` : `n${who}`;
    switch (ev.type) {
      case 'chat': {
        const cmd = parseCommand(ev.text);
        if (!cmd) return;
        if (cmd.kind === 'vote') {
          if (this.poll?.vote(viewer, cmd.option, this.playClock)) this.stateDirty = true;
          return;
        }
        if (!this.effectsAllowed()) return;
        if (!this.gate.tryUse(cmd.effect, viewer, this.playClock).ok) return;
        this.play(cmd.effect, who);
        return;
      }
      case 'follow':
        this.pushAlert('follow', 'NEW FOLLOWER', `@${who} joined the zone`);
        return;
      case 'sub':
        this.pushAlert('sub', ev.count && ev.count > 1 ? `RESUB · ${ev.count} MONTHS` : 'NEW SUBSCRIBER', `@${who} · supply drop incoming`);
        this.queuePaid('power', who);
        return;
      case 'gift_subs': {
        const n = Math.max(1, ev.count ?? 1);
        this.pushAlert('gift', `${n} GIFTED SUB${n > 1 ? 'S' : ''}`, `@${who} · ${Math.min(n, 3)} supply drop${Math.min(n, 3) > 1 ? 's' : ''}`);
        for (let i = 0; i < Math.min(n, 3); i++) this.queuePaid('power', who);
        return;
      }
      case 'kicks': {
        const amt = ev.amount ?? 0;
        const big = amt >= 100;
        this.pushAlert('kicks', `${amt.toLocaleString()} KICKS`, big ? `@${who} sent an ELITE SWARM` : `@${who} · supply drop`);
        if (big) this.queuePaid('swarm', who, ELITE_SWARM_SIZE);
        this.queuePaid('power', who);
        return;
      }
      case 'redemption': {
        if (ev.status !== 'pending' || !ev.redemptionId) return;
        const effect = rewardEffect(ev.rewardTitle);
        if (!effect) return;
        if (this.play(effect, who)) {
          this.accept.push(ev.redemptionId);
          this.pushAlert('reward', 'CHANNEL REWARD', `@${who} · ${EFFECT_LABEL[effect]}`);
        } else {
          this.reject.push(ev.redemptionId);
          this.pushAlert('refund', 'REWARD REFUNDED', `@${who} · ${this.effectsAllowed() ? 'not needed right now' : 'no run in progress'}`);
        }
        return;
      }
      case 'live':
        this.me = { ...this.me, live: !!ev.live };
        this.panel.setMe(this.me);
        return;
    }
  }

  // ---------- the loop ----------

  private tick(): void {
    const now = performance.now();
    const playing = this.hooks.phase() === 'playing';
    // the game's own run clock: seconds of play, pauses excluded, as fast as the game runs
    if (playing) this.playClock = this.hooks.state().seconds;
    if (this.me.connected) {
      this.updatePoll(playing);
      this.drainPaid();
      this.hud.update(this.poll, this.playClock, playing);
      if (now >= this.eventsDue) void this.pullEvents(playing);
      if (now >= this.stateDue || (this.stateDirty && now >= this.stateDue - (playing ? 1000 : 6000))) void this.pushState(playing);
    }
  }

  private updatePoll(playing: boolean): void {
    if (!playing) return;
    if (this.poll && !this.poll.isOpen(this.playClock)) {
      const w = this.poll.winner();
      const total = this.poll.total;
      this.poll = null;
      this.nextPollAt = this.playClock + POLL_EVERY_S[this.settings.intensity];
      this.stateDirty = true;
      if (w === null) {
        this.pushAlert('vote', 'CHAT WAS SILENT', 'no votes this time');
        return;
      }
      const opt = POLL_OPTIONS[w];
      this.play(opt.effect, 'chat vote', opt.effect === 'swarm' ? ELITE_SWARM_SIZE : undefined);
      this.pushAlert('vote', 'CHAT VOTED', `${opt.label} · ${total} vote${total === 1 ? '' : 's'}`);
      if (this.settings.chat) void this.backend.chat('vote', { option: w, votes: total });
      return;
    }
    if (!this.poll && this.settings.votes && this.effectsAllowed() && this.playClock >= this.nextPollAt) {
      this.poll = new Poll(POLL_OPTIONS, this.playClock + (this.quickPoll ?? POLL_OPEN_S));
      this.stateDirty = true;
      if (this.settings.chat) void this.backend.chat('poll');
    }
  }

  private drainPaid(): void {
    const now = Date.now();
    this.paid = this.paid.filter((p) => now - p.at < PAID_TTL_MS);
    if (!this.paid.length || !this.effectsAllowed() || this.playClock - this.lastPaidAt < PAID_GAP_S) return;
    const p = this.paid.shift()!;
    this.lastPaidAt = this.playClock;
    this.play(p.effect, p.by, p.size);
  }

  private async pullEvents(playing: boolean): Promise<void> {
    this.eventsDue = performance.now() + 60_000; // in flight
    try {
      const r = await this.backend.events(this.cursor);
      this.cursor = r.cursor;
      for (const ev of r.events) this.onEvent(ev);
      if (this.accept.length || this.reject.length) {
        const [a, j] = [this.accept, this.reject];
        this.accept = [];
        this.reject = [];
        void this.backend.redemptions(a, j);
      }
      this.failures = 0;
      this.eventsDue = performance.now() + (playing ? 1500 : 3000);
    } catch (err) {
      if (err instanceof NotConnected) {
        void this.refreshMe();
        this.eventsDue = performance.now() + 15_000;
        return;
      }
      this.failures += 1;
      this.eventsDue = performance.now() + Math.min(30_000, 1500 * 2 ** this.failures);
    }
  }

  private overlayState(playing: boolean): OverlayState {
    const s = this.hooks.state();
    const phase = this.hooks.phase();
    const inRun = phase === 'playing' || phase === 'paused';
    const t = this.poll?.tally();
    return {
      v: 1,
      at: Date.now(),
      chatOn: this.settings.effects && !this.stopped && !this.hooks.daily(),
      daily: this.hooks.daily(),
      run: inRun || phase === 'ended' ? { playing, score: s.score, tier: s.tier, region: s.region, hp: s.hp, seconds: s.seconds } : null,
      poll: this.poll && t ? { options: POLL_OPTIONS.map((o, i) => ({ label: o.label, votes: t[i] })), secondsLeft: this.poll.secondsLeft(this.playClock), total: this.poll.total } : null,
      cooldowns: { heal: Math.ceil(this.gate.remaining('heal', this.playClock)), swarm: Math.ceil(this.gate.remaining('swarm', this.playClock)), power: Math.ceil(this.gate.remaining('power', this.playClock)) },
      alerts: this.alerts,
      show: this.settings.show,
    };
  }

  private async pushState(playing: boolean): Promise<void> {
    this.stateDue = performance.now() + 60_000; // in flight
    this.stateDirty = false;
    try {
      await this.backend.state(this.overlayState(playing));
      this.stateDue = performance.now() + (playing ? 2000 : 8000);
    } catch (err) {
      if (err instanceof NotConnected) void this.refreshMe();
      this.stateDue = performance.now() + 10_000;
    }
  }
}

/**
 * Starts Streamer Mode when this host has its server (the Netlify site), or with ?kicksim for a
 * pretend channel. Elsewhere (GitHub Pages, local dev) nothing appears.
 */
export async function startStreamerMode(hooks: StreamHooks, externalLinks: boolean, native = false, os: 'android' | 'ios' = 'android'): Promise<void> {
  const sim = new URLSearchParams(location.search).has('kicksim');
  const ctx = streamContext(native, os);
  const backend: KickBackend = sim
    ? new SimBackend()
    : native
      ? new HttpBackend(
          appAuth(os, {
            signedIn: (streaming) => window.dispatchEvent(new CustomEvent('chagy:kick-app-login', { detail: streaming })),
            failed: (reason) => window.dispatchEvent(new CustomEvent('chagy:kick-app-error', { detail: reason })),
          }),
        )
      : new HttpBackend();
  const st = await backend.status();
  if (!st) return;
  new StreamerController(hooks, backend, st.configured, externalLinks, ctx);
}

