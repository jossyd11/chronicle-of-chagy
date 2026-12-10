/**
 * UTC days, the day streak with its free missed day, the daily bubble and the paid cap, pure.
 * The same rules as the program (`onchain/programs/chagy-market/src/days.rs`); `tests/days.test.ts`
 * replays the vectors that `cargo test` writes. Days are counted from the Unix epoch in UTC, so a
 * player's day turns over at 00:00 UTC wherever they are.
 */

export const SECONDS_PER_DAY = 86_400;
/** Paid cracks per player per UTC day (TM-R13). */
export const PAID_CAP_PER_DAY = 10;

/** Day number since the Unix epoch, UTC. */
export const dayOf = (unixSeconds: number): number => Math.floor(Math.max(0, unixSeconds) / SECONDS_PER_DAY);

/** Week number, Monday first: day 0 (1 Jan 1970) was a Thursday. */
export const weekOf = (day: number): number => Math.floor((day + 3) / 7);

export interface Streak {
  /** The last day with a settled call; 0 means none yet. */
  day: number;
  streak: number;
  /** The week in which the free missed day was last used; 0 means never. */
  graceWeek: number;
}

export const NO_STREAK: Streak = { day: 0, streak: 0, graceWeek: 0 };

const U16_MAX = 65_535;

/**
 * A call settled on `today` (TM-R10). The streak grows by one for each new day. One missed day a week is
 * free: missing exactly one day keeps the streak if that week's free day is unused, else it starts over at 1.
 */
export function touchDay(s: Streak, today: number): Streak {
  if (s.day === 0) return { ...s, day: today, streak: 1 };
  if (today <= s.day) return s;
  const gap = today - s.day;
  if (gap === 1) return { ...s, day: today, streak: Math.min(U16_MAX, s.streak + 1) };
  if (gap === 2) {
    const missedWeek = weekOf(today - 1);
    if (s.graceWeek !== missedWeek) return { day: today, streak: Math.min(U16_MAX, s.streak + 1), graceWeek: missedWeek };
  }
  return { ...s, day: today, streak: 1 };
}

/** Whether this week's free missed day (the week of `today`) is still unused. */
export const graceAvailable = (s: Streak, today: number): boolean => s.graceWeek !== weekOf(today);

/** The signals a player can call. The names match `FEEDS` in `src/market/chain.ts` (a test checks). */
export const SIGNALS = ['SOL', 'BTC', 'ETH'] as const;

/** The Daily Signal: one feed per UTC date (TM-R9). It only features a feed; no feed scores differently. */
export const dailySignal = (day: number): (typeof SIGNALS)[number] => SIGNALS[day % SIGNALS.length];

/** The daily bubble is rent-only and offered once per UTC day (TM-R4). */
export const dailyReady = (freeDay: number, today: number): boolean => freeDay !== today;

/** Paid cracks left today (TM-R13): a new day starts the count again. */
export const paidLeft = (paidDay: number, paidToday: number, today: number): number =>
  Math.max(0, PAID_CAP_PER_DAY - (paidDay === today ? paidToday : 0));

/** A player's settled calls in one week: what Mend the Dome adds up (TM-R11). */
export interface WeekCalls {
  week: number;
  calls: number;
}

export const NO_CALLS: WeekCalls = { week: 0, calls: 0 };

/** One more settled call on `today`; the count starts again when the week changes (Monday 00:00 UTC). */
export function countCall(w: WeekCalls, today: number): WeekCalls {
  const week = weekOf(today);
  return week === w.week ? { week, calls: Math.min(0xffff_ffff, w.calls + 1) } : { week, calls: 1 };
}
