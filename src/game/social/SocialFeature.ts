import {
  DailyRun, buildRunSummary, generateDailyChallenge, loadProgress, outcomeFor, recordRun, runSetup, utcDayKey, writeProgress,
  NEUTRAL_MODS, bestFor, type DailyChallenge, type EndCause, type RunMods, type RunSetup, type RunSummary, type SocialProgress,
} from '../../core/social';
import type { SaveStorage } from '../../core/regions/saveGame';
import { t, type StringKey } from '../../i18n/strings';
import { FEATURES } from '../features';
import { persist } from '../persist';
import { riftFor } from './riftOracle';

/** The game version baked in at build time (see `vite.config.ts`). */
export const GAME_VERSION: string = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0';

/** The run's numbers at the moment it ends, as `Game` has them. */
export interface RunEndStats {
  runScore: number;
  alliesFreed: number;
  enemiesDefeated: number;
  contractsCompleted: number;
  region: string;
  simNow: number;
}

/** What `SocialFeature` asks of the UI (implemented by `SocialUi`; absent in tests and with the flag off). */
export interface SocialUiPort {
  refreshTitle(): void;
  tick(modifierId: string | null, left: number | null): void;
  showEnd(summary: RunSummary | null, newBest: boolean): void;
  hideEnd(): void;
  /** Called right after each `gr.render()`, while the drawing buffer is still valid. */
  afterRender(canvas: HTMLCanvasElement): void;
  /** True while a share card is being made (end screen only): the 3D view may hold still. */
  readonly busy: boolean;
  /** Debug only: both cards for `summary` from the next frame, as base64 PNGs. */
  previewCards(summary: RunSummary): Promise<Record<string, string>>;
}

/** What the last finished run produced, for the end screen. */
export interface RunEndResult {
  summary: RunSummary;
  previousBest: number;
  newBest: boolean;
}

const browserStorage: SaveStorage = {
  getItem: (k) => persist.getItem(k),
  setItem: (k, v) => persist.setItem(k, v),
};

/**
 * The social layer's single entry point for `Game` (Social S1). It owns the daily run, the
 * local progress and the end-of-run summary; `Game` only calls it at a few hook points and
 * reads `mods`. With the feature flag off, every method is neutral: no daily run, neutral mods,
 * no storage writes, and no DOM.
 */
export class SocialFeature {
  readonly enabled: boolean;
  private run: DailyRun | null = null;
  private setup: RunSetup = runSetup(null);
  private progressState: SocialProgress;
  private lastWasDaily = false;
  private last: RunEndResult | null = null;
  private ui: SocialUiPort | null = null;

  constructor(private readonly now: () => number = () => Date.now(), private readonly storage: SaveStorage = browserStorage, enabled = FEATURES.socialS1) {
    this.enabled = enabled;
    this.progressState = enabled ? loadProgress(storage) : loadProgress({ getItem: () => null, setItem: () => {} });
  }

  attachUi(ui: SocialUiPort): void {
    if (this.enabled) this.ui = ui;
  }

  /** Per-frame UI tick (the daily timer pill). */
  tickHud(simNow: number): void {
    this.ui?.tick(this.run ? this.run.challenge.modifierId : null, this.timeLeft(simNow));
  }

  /** Per-frame, right after the frame is rendered (frame capture for the share card). */
  afterRender(canvas: HTMLCanvasElement): void {
    this.ui?.afterRender(canvas);
  }

  refreshTitle(): void {
    this.ui?.refreshTitle();
  }

  /**
   * True while a share card is being made. Only ever on the end screen (no gameplay), for about
   * a tenth of a second on real hardware: the 3D view behind the end screen holds its last frame
   * so the encode gets the GPU and the main thread to itself (S1-R10: no frame hitch).
   */
  get holdRender(): boolean {
    return !!this.ui?.busy;
  }

  /** The knobs for the run in progress (neutral outside a daily run). */
  get mods(): Readonly<RunMods> {
    return this.enabled ? this.setup.mods : NEUTRAL_MODS;
  }

  get daily(): DailyChallenge | null {
    return this.run ? this.run.challenge : null;
  }

  get progress(): SocialProgress {
    return this.progressState;
  }

  get lastResult(): RunEndResult | null {
    return this.last;
  }

  today(): string {
    return utcDayKey(this.now());
  }

  /** Today's challenge, from the device clock (UTC). */
  todayChallenge(): DailyChallenge {
    return this.challengeFor(this.today());
  }

  /** The day's world: the RIFT ORACLE draw when the device has one, otherwise the classic seed. */
  challengeFor(date: string): DailyChallenge {
    return generateDailyChallenge(date, GAME_VERSION, this.enabled ? riftFor(date) : undefined);
  }

  /** Starts a run: a daily one when `daily` is given, otherwise a normal one. */
  beginRun(daily: DailyChallenge | null, simNow: number): RunSetup {
    const d = this.enabled ? daily : null;
    this.run = d ? new DailyRun(d, simNow) : null;
    this.setup = runSetup(d);
    this.last = null;
    this.ui?.hideEnd();
    return this.setup;
  }

  /** Seconds left on the daily clock, or null outside a daily run. */
  timeLeft(simNow: number): number | null {
    return this.run ? this.run.remaining(simNow) : null;
  }

  /** True once the daily clock has run out (S1-R9). */
  timedOut(simNow: number): boolean {
    return !!this.run && this.run.expired(simNow);
  }

  /** The run ended. For a daily run: builds the summary and records the best score. */
  endRun(cause: EndCause, stats: RunEndStats): RunEndResult | null {
    const run = this.run;
    this.run = null;
    this.lastWasDaily = !!run;
    this.setup = runSetup(null);
    if (!run) {
      this.ui?.showEnd(null, false);
      return null;
    }
    const summary = buildRunSummary(
      {
        runScore: stats.runScore,
        alliesFreed: stats.alliesFreed,
        enemiesDefeated: stats.enemiesDefeated,
        contractsCompleted: stats.contractsCompleted,
        durationSec: run.elapsed(stats.simNow),
        region: stats.region,
      },
      {
        date: run.challenge.date,
        gameVersion: GAME_VERSION,
        modifierId: run.challenge.modifierId,
        faction: this.progressState.faction ?? 'squirrel',
        outcome: outcomeFor(cause),
      },
    );
    const previousBest = bestFor(this.progressState, summary.date);
    this.progressState = recordRun(this.progressState, summary.date, summary.score, this.today());
    writeProgress(this.storage, this.progressState);
    this.last = { summary, previousBest, newBest: summary.score > previousBest };
    this.ui?.showEnd(summary, this.last.newBest);
    return this.last;
  }

  /** End-screen title and text for a daily run, or null to keep the game's own text. */
  endText(cause: EndCause): { kicker: string; title: string; text: string } | null {
    const s = this.last?.summary;
    if (!s) return null;
    const o = outcomeFor(cause);
    const key = (o === 'win' ? 'victory' : o) as 'victory' | 'timeout' | 'loss';
    return {
      kicker: t('end.dailyKicker', { date: s.date, mod: t(`mod.${s.modifierId}.name` as StringKey) }),
      title: t(`end.${key}.title` as StringKey),
      text: t(`end.${key}.text` as StringKey),
    };
  }

  /** What "again" should start: today's challenge if the last run was a daily (S1-R6), else a normal run. */
  againChallenge(): DailyChallenge | null {
    return this.enabled && this.lastWasDaily ? this.todayChallenge() : null;
  }

  /** Debug only (`__chagy.previewCards`): render both share cards for any summary. */
  previewCards(summary: RunSummary): Promise<Record<string, string>> {
    return this.ui ? this.ui.previewCards(summary) : Promise.resolve({});
  }

  /** Debug only (`__chagy.daily`): restart the daily clock with a shorter limit. */
  debugLimit(limitSec: number, simNow: number): void {
    if (this.run) this.run = new DailyRun(this.run.challenge, simNow, Math.max(1, limitSec));
  }

  setProgress(p: SocialProgress): void {
    this.progressState = p;
    if (this.enabled) writeProgress(this.storage, p);
  }
}
