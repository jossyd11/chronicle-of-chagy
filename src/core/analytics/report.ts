import { daysBetween } from '../social/dailySeed';
import { parseDimKey } from './events';

/**
 * Turns the server's stored counters into the playbook's measures (docs/MARKETING_PLAYBOOK.md,
 * Section 6). Pure. These numbers describe only the visitors who chose to share counts, so they
 * show how the game behaves for them, not how many people visit in total.
 */

/** One day's counters, as the server stores them. */
export interface DayDoc {
  /** Counter key to count (see `dimKey`). */
  ev: Record<string, number>;
  /** Distinct origins seen that day (capped). */
  refs: string[];
  /** Distinct installs active that day. */
  dau: number;
  /** Installs first seen that day. */
  fresh: number;
  /** Events not counted because the day had too many distinct counters. */
  over: number;
}

/** Installs first seen on one day, and how many were active `offset` days later. */
export interface CohortDoc {
  n: number;
  d: Record<string, number>;
}

export interface DayRow extends DayDoc {
  day: string;
}

export interface CohortRow extends CohortDoc {
  first: string;
}

export interface Summary {
  days: number;
  /** Mean active installs per day. */
  avgDau: number;
  newInstalls: number;
  sessions: number;
  sessionsByRef: Array<{ ref: string; sessions: number }>;
  linkOpens: number;
  runsStarted: number;
  dailyRunsStarted: number;
  runsEnded: number;
  winRate: number | null;
  /** Share of visits whose first run began within 60 s of opening the page. */
  activation60: number | null;
  /** Shares per 100 runs started. */
  sharesPer100Runs: number | null;
  /** Share of an install cohort active the next day; null until a cohort is old enough. */
  retentionD1: number | null;
  retentionD7: number | null;
}

const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);
const ratio = (a: number, b: number): number | null => (b > 0 ? a / b : null);

/** Counts every key of an event, optionally only those whose fields match. */
function count(days: readonly DayRow[], name: string, where: Record<string, string> = {}): number {
  let n = 0;
  for (const d of days) {
    for (const [k, v] of Object.entries(d.ev)) {
      const p = parseDimKey(k);
      if (p.n === name && Object.entries(where).every(([f, x]) => p.f[f] === x)) n += v;
    }
  }
  return n;
}

function retention(cohorts: readonly CohortRow[], offset: number, today: string): number | null {
  // only cohorts old enough to have been observed on that day
  const old = cohorts.filter((c) => daysBetween(c.first, today) >= offset);
  return ratio(sum(old.map((c) => c.d[String(offset)] ?? 0)), sum(old.map((c) => c.d['0'] ?? 0)));
}

export function summarize(days: readonly DayRow[], cohorts: readonly CohortRow[], today: string): Summary {
  const byRef = new Map<string, number>();
  for (const d of days) {
    for (const [k, v] of Object.entries(d.ev)) {
      const p = parseDimKey(k);
      if (p.n === 'session' && p.f.ref) byRef.set(p.f.ref, (byRef.get(p.f.ref) ?? 0) + v);
    }
  }
  const sessions = count(days, 'session');
  const starts = count(days, 'run_start');
  const ends = count(days, 'run_end');
  return {
    days: days.length,
    avgDau: days.length ? sum(days.map((d) => d.dau)) / days.length : 0,
    newInstalls: sum(days.map((d) => d.fresh)),
    sessions,
    sessionsByRef: [...byRef].map(([ref, n]) => ({ ref, sessions: n })).sort((a, b) => b.sessions - a.sessions),
    linkOpens: count(days, 'link_open'),
    runsStarted: starts,
    dailyRunsStarted: count(days, 'run_start', { daily: '1' }),
    runsEnded: ends,
    winRate: ratio(count(days, 'run_end', { win: '1' }), ends),
    activation60: ratio(count(days, 'run_start', { first: '1', fast: '1' }), sessions),
    sharesPer100Runs: starts > 0 ? (count(days, 'share') / starts) * 100 : null,
    retentionD1: retention(cohorts, 1, today),
    retentionD7: retention(cohorts, 7, today),
  };
}
