import '../../ui/social/social.css';
import type { DailyChallenge, FactionId, RunSummary } from '../../core/social';
import { setFaction } from '../../core/social';
import { DailyPanel } from '../../ui/social/DailyPanel';
import { DailyHud } from '../../ui/social/DailyHud';
import { EndShare, type ShareKind } from '../../ui/social/EndShare';
import type { SocialFeature, SocialUiPort } from './SocialFeature';

export interface SocialUiHost {
  /** Start a run on this challenge. */
  play: (c: DailyChallenge) => void;
  /** Make and share the card for the last run (Social S1-T8). */
  share: (kind: ShareKind, summary: RunSummary) => Promise<{ status: string; link?: string }>;
}

/**
 * Mounts the social UI into the existing screens: the Daily panel in `#title`, the timer pill in
 * the HUD's top-centre block and the run summary in `#end .panel`. Only built when the feature
 * flag is on, so with it off the page is exactly as before.
 */
export class SocialUi implements SocialUiPort {
  private readonly panel: DailyPanel;
  private readonly hud: DailyHud;
  private readonly end: EndShare;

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
      share: (kind) => {
        const s = social.lastResult?.summary;
        return s ? host.share(kind, s) : Promise.resolve({ status: '' });
      },
      playToday: () => host.play(social.todayChallenge()),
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
  }

  hideEnd(): void {
    this.end.hide();
  }

  afterRender(_canvas: HTMLCanvasElement): void {
    // frame capture for the share card arrives in S1-T8
  }

  dispose(): void {
    this.panel.dispose();
    this.hud.dispose();
    this.end.dispose();
  }
}
