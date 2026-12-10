/**
 * The player's own log of what they did on the Debt Exchange (TM-T15): bubbles cracked, calls made, days visited.
 * Pure. It is kept in this browser only and is never sent anywhere: no id, no wallet address, no timestamps beyond
 * three UTC day numbers. The player can read it on the page and clear it. Nothing in the game reads it.
 */
export interface Stats {
  v: 1;
  cracks: number;
  practiceCracks: number;
  calls: number;
  practiceCalls: number;
  /** Distinct UTC days the page was opened. */
  days: number;
  firstDay: number;
  lastDay: number;
}

export const STATS_KEY = 'chagy.market.stats';
export const EMPTY_STATS: Stats = { v: 1, cracks: 0, practiceCracks: 0, calls: 0, practiceCalls: 0, days: 0, firstDay: 0, lastDay: 0 };

/** Counts stop here, so a bad value in storage cannot grow without bound. */
const MAX = 1_000_000;
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(MAX, Math.max(0, Math.floor(v))) : 0);

export function parseStats(raw: string | null): Stats {
  if (!raw) return EMPTY_STATS;
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    if (!o || o.v !== 1) return EMPTY_STATS;
    const s: Stats = { v: 1, cracks: num(o.cracks), practiceCracks: num(o.practiceCracks), calls: num(o.calls), practiceCalls: num(o.practiceCalls), days: num(o.days), firstDay: num(o.firstDay), lastDay: num(o.lastDay) };
    return s.firstDay > s.lastDay ? EMPTY_STATS : s;
  } catch {
    return EMPTY_STATS;
  }
}

export const serializeStats = (s: Stats): string => JSON.stringify(s);

const bump = (n: number): number => Math.min(MAX, n + 1);

/** One bubble revealed. Practice rolls are counted apart from real ones. */
export const recordCrack = (s: Stats, practice: boolean): Stats => (practice ? { ...s, practiceCracks: bump(s.practiceCracks) } : { ...s, cracks: bump(s.cracks) });

/** One call settled. */
export const recordCall = (s: Stats, practice: boolean): Stats => (practice ? { ...s, practiceCalls: bump(s.practiceCalls) } : { ...s, calls: bump(s.calls) });

/** The page was opened on this UTC day: counted once per day. A clock that goes backwards changes nothing. */
export function recordVisit(s: Stats, day: number): Stats {
  if (!Number.isFinite(day) || day <= 0 || day <= s.lastDay) return s;
  return { ...s, days: bump(s.days), firstDay: s.firstDay || day, lastDay: day };
}
