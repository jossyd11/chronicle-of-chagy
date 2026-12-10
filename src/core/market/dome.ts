/**
 * Mend the Dome, pure: a weekly goal that everyone's calls fill together (TM-R11).
 * The total is read from the players' own records (`week` and `week_calls` on each Duel), so there is
 * no shared account to write to. It restarts on its own when the week turns over on Monday 00:00 UTC.
 * Nothing about it is a reward or a countdown: it is a real count against a fixed goal.
 */

/** Calls the whole Zone needs in a week. A placeholder for the owner to tune. */
export const DOME_WEEKLY_GOAL = 500;

export interface Standing {
  owner: string;
  week: number;
  weekCalls: number;
}

export interface DomeFill {
  /** Calls this week, everyone's. */
  calls: number;
  goal: number;
  /** 0 to 1. */
  fraction: number;
  full: boolean;
  /** Players who made at least one call this week. */
  players: number;
}

/** One record per player: where a player has two copies (the rollup and Solana), the first listed wins. */
export function onePerPlayer<T extends { owner: string }>(records: readonly T[]): T[] {
  const seen = new Set<string>();
  return records.filter((r) => (seen.has(r.owner) ? false : (seen.add(r.owner), true)));
}

/** Adds up this week's calls. A record from an earlier week counts for nothing: the week has turned over. */
export function domeFill(records: readonly Standing[], currentWeek: number, goal = DOME_WEEKLY_GOAL): DomeFill {
  const mine = onePerPlayer(records).filter((r) => r.week === currentWeek && r.weekCalls > 0);
  const calls = mine.reduce((n, r) => n + r.weekCalls, 0);
  return { calls, goal, fraction: Math.min(1, calls / goal), full: calls >= goal, players: mine.length };
}

/** A player's own calls this week (0 if their count is from an earlier week). */
export const callsThisWeek = (week: number, weekCalls: number, currentWeek: number): number => (week === currentWeek ? weekCalls : 0);
