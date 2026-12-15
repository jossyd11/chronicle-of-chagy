import '../../ui/social/social.css';
import type { DailyChallenge, FactionId, RunSummary } from '../../core/social';
import { readDeepLink, setFaction, withoutShareParam } from '../../core/social';
import { DailyPanel } from '../../ui/social/DailyPanel';
import { DailyHud } from '../../ui/social/DailyHud';
import { EndShare, type ShareKind } from '../../ui/social/EndShare';
import { DeepLinkBanner } from '../../ui/social/DeepLinkBanner';
import type { SocialFeature, SocialUiPort } from './SocialFeature';
import { FrameGrabber } from '../../render/social/captureFrame';
import { CardCache, shareRun } from './shareFlow';
import { HOST } from '../hostPlatform';

export interface SocialUiHost {
  /** Start a run on this challenge. */
  play: (c: DailyChallenge) => void;
}

/** Delay before the landscape card is drawn on the end screen (lets the end screen settle first). */
const PRERENDER_MS = 300;

/**
 * Mounts the social UI into the existing screens: the Daily panel in `#title`, the timer pill in
 * the HUD's top-centre block and the run summary in `#end .panel`. Only built when the feature
 * flag is on, so with it off the page is exactly as before.
 */
export class SocialUi implements SocialUiPort {
  private readonly panel: DailyPanel;
  private readonly hud: DailyHud;
  private readonly end: EndShare;
  private readonly grabber = new FrameGrabber();
  private banner: DeepLinkBanner | null = null;
  private cards: CardCache | null = null;
  private prerender = 0;

  constructor(social: SocialFeature, host: SocialUiHost) {
    const title = document.getElementById('title')!;
    this.panel = new DailyPanel(title, {
      now: () => Date.now(),
      today: () => social.today(),
      challenge: () => social.todayChallenge(),
      progress: () => social.progress,
      pickFaction: (f: FactionId) => social.setProgress(setFaction(social.progress, f)),
      play: host.play,
    });
    this.hud = new DailyHud(document.querySelector('#hud .hud-tc') as HTMLElement);
    this.end = new EndShare(document.querySelector('#end .panel') as HTMLElement, document.getElementById('btn-again') as HTMLButtonElement, {
      share: (kind) => this.share(kind),
      canShare: () => HOST.externalLinks,
      playToday: () => host.play(social.todayChallenge()),
    });
    this.openLink(social, host, title);
  }

  /** A `?c=` link (S1-R14): show the banner; a bad code is ignored (S1-R15). */
  private openLink(social: SocialFeature, host: SocialUiHost, title: HTMLElement): void {
    const link = readDeepLink(location.search, social.today());
    if (!link) return;
    // drop the code from the address bar, so a reload or a copied URL does not bring it back
    try {
      history.replaceState(history.state, '', `${location.pathname}${withoutShareParam(location.search)}${location.hash}`);
    } catch { /* not allowed (file://): keep the URL */ }
    this.banner = new DeepLinkBanner(title, link, {
      progress: () => social.progress,
      pickFaction: (f: FactionId) => social.setProgress(setFaction(social.progress, f)),
      play: (date) => host.play(social.challengeFor(date)),
    });
  }

  refreshTitle(): void {
    this.panel.refresh();
  }

  tick(modifierId: string | null, left: number | null): void {
    this.hud.update(modifierId, left);
  }

  showEnd(summary: RunSummary | null, newBest: boolean): void {
    this.end.show(summary, newBest);
    window.clearTimeout(this.prerender);
    this.cards = null;
    if (!summary) return;
    const cards = new CardCache(summary, () => this.grabber.frame);
    this.cards = cards;
    // the next rendered frame is the run's last; draw the card from it once the end screen settles
    this.grabber.request(() => {
      // landscape first (the Share button), then the story, so neither tap waits on a draw
      this.prerender = window.setTimeout(() => {
        void cards.get('card').ms.then((ms) => {
          this.note(ms);
          if (this.cards === cards) void cards.get('story').ms.then((s) => this.note(s, 'story'));
        });
      }, PRERENDER_MS);
    });
  }

  hideEnd(): void {
    window.clearTimeout(this.prerender);
    this.grabber.cancel();
    this.cards = null;
    this.end.hide();
    // a run has begun: the shared-result banner has done its job (its code is already off the URL)
    this.banner?.close();
    this.banner = null;
  }

  get busy(): boolean {
    return !!this.cards?.busy;
  }

  afterRender(canvas: HTMLCanvasElement): void {
    this.grabber.afterRender(canvas);
  }

  async previewCards(summary: RunSummary): Promise<Record<string, string>> {
    await new Promise<void>((r) => this.grabber.request(() => r()));
    const cards = new CardCache(summary, () => this.grabber.frame);
    const out: Record<string, string> = {};
    for (const v of ['card', 'story'] as const) {
      const bytes = new Uint8Array(await (await cards.get(v).blob).arrayBuffer());
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      out[v] = btoa(bin);
    }
    return out;
  }

  private async share(kind: ShareKind): Promise<{ status: string; link?: string }> {
    if (!this.cards) return { status: '' };
    const t0 = performance.now();
    const r = await shareRun(kind, this.cards);
    this.note(r.ms, kind);
    // tap to share sheet (or download), for checks
    document.body.dataset.shareTapMs = String(Math.round((r.at ?? performance.now()) - t0));
    // a shared card or link, for the optional anonymous usage counts (docs/ANALYTICS.md); nothing else listens
    if (r.via && r.status !== '') window.dispatchEvent(new CustomEvent('chagy:share', { detail: { kind, via: r.via } }));
    return r;
  }

  private note(ms: number, kind: ShareKind = 'card'): void {
    document.body.dataset[kind === 'story' ? 'shareStoryMs' : 'shareMs'] = String(Math.round(ms));
  }

  dispose(): void {
    window.clearTimeout(this.prerender);
    this.grabber.dispose();
    this.banner?.close();
    this.panel.dispose();
    this.hud.dispose();
    this.end.dispose();
  }
}
