import type { DailyChallenge } from './dailyChallenge';
import { NEUTRAL_MODS, modsFor, type RunMods } from './modifiers';
import type { RunOutcome } from './types';

/**
 * The daily run mode (S1-R6, S1-R9), pure. A run holds the challenge it started with, so a
 * run that crosses 00:00 UTC finishes on its original seed; the title panel works out the next
 * challenge from the clock after the run. The clock is sim time, so pauses do not count.
 */

export const DAILY_RUN = {
  /** S1-R9: an 8-minute timer. */
  limitSec: 8 * 60,
  /** Normal runs keep the Rift Cage seed they always had. */
  normalCageSeed: 1337,
  /** Rift Cages per run and at once, before the modifier's `allyMult`. */
  cagesTotal: 5,
  cagesActive: 2,
} as const;

/** What `Game` needs to set a run up: seeds for the existing generators and the knobs. */
export interface RunSetup {
  readonly daily: DailyChallenge | null;
  readonly mods: Readonly<RunMods>;
  /** Reseed the game's shared `Rng` with this (daily only; normal runs keep their stream). */
  readonly rngSeed: number | null;
  /** Rebuild the storm with this (daily only; normal runs keep the per-run clock seed). */
  readonly stormSeed: number | null;
  readonly cageSeed: number;
  readonly cagesTotal: number;
  readonly cagesActive: number;
  /** Contract rotation; empty means the default. */
  readonly contractOrder: readonly string[];
}

export function runSetup(daily: DailyChallenge | null): RunSetup {
  const mods = daily ? modsFor(daily.modifierId) : NEUTRAL_MODS;
  const allies = Math.max(1, Math.round(mods.allyMult));
  return Object.freeze({
    daily,
    mods,
    rngSeed: daily ? daily.seed : null,
    stormSeed: daily ? daily.stormSeed : null,
    cageSeed: daily ? daily.cageAnchorSeed : DAILY_RUN.normalCageSeed,
    cagesTotal: DAILY_RUN.cagesTotal * allies,
    cagesActive: DAILY_RUN.cagesActive * allies,
    contractOrder: daily ? daily.contractIds : [],
  });
}

/** Why the game ended a run (the existing causes plus the two a daily run adds). */
export type EndCause = 'robots' | 'collapse' | 'retire' | 'timeout' | 'victory';

/** Daily outcome for an end cause. Retiring is a loss, so it cannot collect the win bonus. */
export function outcomeFor(cause: EndCause): RunOutcome {
  return cause === 'victory' ? 'win' : cause === 'timeout' ? 'timeout' : 'loss';
}

export class DailyRun {
  constructor(readonly challenge: DailyChallenge, readonly startSim: number, readonly limitSec: number = DAILY_RUN.limitSec) {}

  /** Seconds left on the clock (never below 0). */
  remaining(simNow: number): number {
    const used = Number.isFinite(simNow) ? simNow - this.startSim : 0;
    return Math.max(0, this.limitSec - Math.max(0, used));
  }

  expired(simNow: number): boolean {
    return this.remaining(simNow) <= 0;
  }

  /** Seconds played, capped at the limit. */
  elapsed(simNow: number): number {
    return this.limitSec - this.remaining(simNow);
  }
}

/** Patrol size under `enemyScale`: rounded, at least one enemy, never more than the original. */
export function scaledCount(n: number, scale: number): number {
  if (!(n > 0)) return 0;
  if (!(scale > 0) || scale >= 1) return n;
  return Math.max(1, Math.min(n, Math.round(n * scale)));
}
