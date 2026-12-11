import type { GamePhase } from '../platform/platform';
import { PLACEMENT_FORMAT, type AdFormat, type AdPlacement } from './adTypes';

/**
 * When an ad may be shown. Every placement goes through `canShow`, whatever the provider.
 * All numbers live here, so they are tuned in one place and covered by tests/adPolicy.test.ts.
 */
export const AD_POLICY = {
  /** No passive ad (banner, interstitial) until this many runs have finished. */
  graceRuns: 3,
  /** At most one run-end interstitial per 4 minutes… */
  interstitialMinGapMs: 4 * 60_000,
  /** …and at most three per app session. */
  interstitialsPerSession: 3,
} as const;

/** Formats that may never run in v1, whatever the flags say. */
export const V1_BLOCKED_FORMATS: readonly AdFormat[] = ['appOpen'];

export interface AdFlags {
  /** The remote kill switch (and per-platform flag) resolved for this build. */
  enabled: boolean;
  formats: Readonly<Record<AdFormat, boolean>>;
  /**
   * The host platform sets how often ads may show (the Playgama Bridge). Then the game only
   * chooses where: no first-runs grace and no interval or session caps of its own, which
   * Playgama forbids. Never-during-a-run, consent and the Daily rules still apply.
   */
  platformFrequency?: boolean;
}

/** v1: rewarded, the capped run-end interstitial and the menu banner; the rest stay off. */
export const V1_FORMATS: Readonly<Record<AdFormat, boolean>> = {
  rewarded: true,
  interstitial: true,
  banner: true,
  native: false,
  rewardedInterstitial: false,
  appOpen: false,
};

export type EndCause = 'robots' | 'collapse' | 'retire' | 'win' | 'time' | string;

export interface AdContext {
  phase: GamePhase;
  /** The app or tab is in the background. */
  hidden: boolean;
  /** The consent flow has finished and the SDK may request ads. */
  consentReady: boolean;
  /** The run on screen (or just ended) is a Daily Challenge. */
  dailyRun: boolean;
  /** Runs finished on this device, including the one that just ended. */
  runsFinished: number;
  /** How the last run ended (only read when `phase` is `ended`). */
  win: boolean;
  cause: EndCause | null;
  revivedThisRun: boolean;
  /** A run-end bonus exists that a rewarded ad could double (the economy, later). */
  bonusOffered: boolean;
  now: number;
  /** When interstitials were shown this session (ms, same clock as `now`). */
  interstitialsShown: readonly number[];
}

export type Verdict = { ok: true } | { ok: false; reason: string };

const no = (reason: string): Verdict => ({ ok: false, reason });
const yes: Verdict = { ok: true };

export function canShow(placement: AdPlacement, c: AdContext, flags: AdFlags): Verdict {
  const format = PLACEMENT_FORMAT[placement];
  if (!flags.enabled) return no('ads switched off');
  if (V1_BLOCKED_FORMATS.includes(format)) return no('format not allowed in v1');
  if (!flags.formats[format]) return no('format disabled');
  if (!c.consentReady) return no('consent not complete');
  if (c.hidden) return no('app hidden');
  // menus only: never while a run is on screen (playing or paused)
  if (c.phase === 'playing' || c.phase === 'paused') return no('run in progress');

  switch (placement) {
    case 'menu-banner':
      return flags.platformFrequency || c.runsFinished >= AD_POLICY.graceRuns ? yes : no('first runs');
    case 'run-end-interstitial': {
      if (c.phase !== 'ended') return no('not at run end');
      if (flags.platformFrequency) return yes;
      if (c.runsFinished <= AD_POLICY.graceRuns) return no('first runs');
      if (c.interstitialsShown.length >= AD_POLICY.interstitialsPerSession) return no('session cap');
      const last = c.interstitialsShown.length ? Math.max(...c.interstitialsShown) : -Infinity;
      return c.now - last >= AD_POLICY.interstitialMinGapMs ? yes : no('too soon');
    }
    case 'rewarded-revive':
      if (c.phase !== 'ended') return no('not at run end');
      if (c.dailyRun) return no('daily challenge');
      // a Time Debt collapse is not revivable: that would change the Time Debt rules
      if (c.win || c.cause !== 'robots') return no('not a defeat by damage');
      return c.revivedThisRun ? no('already revived') : yes;
    case 'rewarded-menu':
      // opt-in, from the menus only; what it pays and how often is the economy's (caps and spacing)
      return c.phase === 'title' || c.phase === 'ended' ? yes : no('not on a menu');
    case 'rewarded-bonus':
    case 'rewarded-interstitial-bonus':
      if (c.phase !== 'ended') return no('not at run end');
      if (c.dailyRun) return no('daily challenge');
      return c.bonusOffered ? yes : no('no bonus to double');
    case 'native-card':
    case 'app-open':
      return no('not used in v1');
  }
}
