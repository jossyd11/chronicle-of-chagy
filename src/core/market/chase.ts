/**
 * Outrun MARU, pure: the gap between CHAGY and MARU. The same rules as the program
 * (`onchain/programs/chagy-market/src/rules.rs`, `apply_gap`); `tests/chase.test.ts` replays every
 * gap and outcome from the fixture that `cargo test` writes.
 *
 * "Gap" is not Time Debt, and nothing here imports or changes Time Debt. There is no stake: a call
 * moves the gap and nothing else (TM-R8).
 */
import type { Outcome, Record_ } from './rules';

export const GAP_START = 50;
export const GAP_MAX = 100;
export const GAP_STEP = 10;
/** The last seconds of a call, when the heartbeat plays. */
export const HEARTBEAT_SECONDS = 5;

export type ChaseEvent = 'none' | 'escaped' | 'caught';

/**
 * A won call adds a step, a lost call takes one, a tie changes nothing (TM-R6).
 * At 100 the player escapes: a reward bubble, and the gap resets to 50.
 * At 0 MARU catches CHAGY: the gap resets to 50 and nothing is taken (TM-R7).
 */
export function applyGap(gap: number, outcome: Outcome): { gap: number; event: ChaseEvent } {
  const next = outcome === 'win' ? Math.min(GAP_MAX, gap + GAP_STEP) : outcome === 'loss' ? Math.max(0, gap - GAP_STEP) : Math.min(GAP_MAX, Math.max(0, gap));
  if (outcome === 'win' && next === GAP_MAX) return { gap: GAP_START, event: 'escaped' };
  if (outcome === 'loss' && next === 0) return { gap: GAP_START, event: 'caught' };
  return { gap: next, event: 'none' };
}

/** One settled call: the record's counters, the gap, and a reward bubble when the player escapes. */
export function applyCall(r: Record_, outcome: Outcome): { record: Record_; event: ChaseEvent } {
  const { gap, event } = applyGap(r.gap, outcome);
  const streak = outcome === 'win' ? r.streak + 1 : outcome === 'loss' ? 0 : r.streak;
  const record: Record_ = {
    wins: r.wins + (outcome === 'win' ? 1 : 0),
    losses: r.losses + (outcome === 'loss' ? 1 : 0),
    ties: r.ties + (outcome === 'tie' ? 1 : 0),
    streak,
    bestStreak: Math.max(r.bestStreak, streak),
    rewards: r.rewards + (event === 'escaped' ? 1 : 0),
    gap,
  };
  return { record, event };
}

/** Where MARU runs relative to CHAGY, 0 (on his heels) to 1 (far behind). */
export const maruDistance = (gap: number): number => Math.min(1, Math.max(0, gap / GAP_MAX));

/** True during the last seconds of a call. */
export const heartbeat = (secondsLeft: number): boolean => secondsLeft > 0 && secondsLeft <= HEARTBEAT_SECONDS;
