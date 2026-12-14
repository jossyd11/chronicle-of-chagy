/**
 * Pacing simulator for the card unlock rules. It plays made-up players through the economy's real
 * code (`applyRun`, `grantUnlocks`, `rankOf`), so it follows any change to rewards or ranks, and
 * reports on which day each card unlocks. The player profiles are ASSUMPTIONS, not measurements:
 * replace them with real telemetry or playtest numbers when there are some (docs/PLAYTEST.md).
 */
import { CARDS, PILOT_CARDS, applyRun, grantUnlocks, newEconomy, unlockedCardIds, type EconomyState } from '../../src/core/economy';

export interface Profile {
  name: string;
  /** Days played in a week (the first days of it), and normal runs on each. */
  daysPerWeek: number;
  runsPerDay: number;
  /** Daily Challenges played in a week (on the days played). */
  dailiesPerWeek: number;
  /** One normal run. */
  seconds: number;
  kills: number;
  score: number;
  win: boolean;
  /** Contracts completed and cages freed in one normal run. */
  contracts: number;
  rescues: number;
}

export const PROFILES: readonly Profile[] = [
  { name: 'casual', daysPerWeek: 3, runsPerDay: 1, dailiesPerWeek: 1, seconds: 240, kills: 40, score: 5000, win: false, contracts: 1, rescues: 1 },
  { name: 'regular', daysPerWeek: 5, runsPerDay: 2, dailiesPerWeek: 3, seconds: 420, kills: 80, score: 11000, win: false, contracts: 2, rescues: 2 },
  { name: 'dedicated', daysPerWeek: 7, runsPerDay: 3, dailiesPerWeek: 7, seconds: 720, kills: 130, score: 30000, win: true, contracts: 3, rescues: 4 },
];

const RULES = ['reward.hunt', 'reward.survive', 'reward.defend', 'reward.rescue', 'reward.salvage', 'reward.holdLine'];
const DAY = 86_400_000;
const START = Date.UTC(2026, 11, 14, 12);

export interface PacingResult {
  profile: string;
  /** Day (1 = the first day played, counted in calendar days) each card unlocks, by card id. */
  day: Record<string, number>;
  /** Run number (all runs, in order) each card unlocks on. */
  run: Record<string, number>;
  /** The calendar day the whole set is complete, or null within `maxDays`. */
  completeDay: number | null;
  /** The day the pilot set (cards 1 to 18, what CHRONICLER counts) is complete. */
  pilotDay: number | null;
  /** Cards after the first day played. */
  firstDay: number;
}

export function simulate(p: Profile, maxDays = 600): PacingResult {
  let s: EconomyState = grantUnlocks(newEconomy(START)).state;
  const day: Record<string, number> = {};
  const run: Record<string, number> = {};
  let n = 0;
  let firstDay = 0;
  let completeDay: number | null = null;
  let pilotDay: number | null = null;
  const note = (calendarDay: number): void => {
    for (const id of unlockedCardIds(s)) if (!(id in day)) { day[id] = calendarDay; run[id] = n; }
  };
  note(1);
  for (let d = 0; d < maxDays && completeDay === null; d++) {
    const k = d % 7;
    if (k >= p.daysPerWeek) continue;
    const now = START + d * DAY;
    const doRun = (daily: boolean): void => {
      n++;
      const contracts = daily ? [] : Array.from({ length: p.contracts }, (_, i) => RULES[(n + i) % RULES.length]);
      s = grantUnlocks(applyRun(s, { runId: `sim-${n}`, score: p.score, kills: p.kills, seconds: p.seconds, win: p.win, daily, contracts, rescues: p.rescues, now }).state).state;
      note(d + 1);
    };
    if (k < p.dailiesPerWeek) doRun(true);
    for (let i = 0; i < p.runsPerDay; i++) doRun(false);
    if (d === 0) firstDay = unlockedCardIds(s).length;
    if (pilotDay === null && PILOT_CARDS.every((c) => c.id in day)) pilotDay = d + 1;
    if (unlockedCardIds(s).length === CARDS.length) completeDay = d + 1;
  }
  return { profile: p.name, day, run, completeDay, pilotDay, firstDay };
}

/** A readable table: one row per card, the day each profile gets it. */
export function pacingTable(results: readonly PacingResult[]): string {
  const rows = [`| # | Card | Rarity | Rule | ${results.map((r) => r.profile).join(' | ')} |`, `|---|---|---|---|${results.map(() => '---').join('|')}|`];
  for (const c of CARDS) {
    const rule = c.unlock.rule === 'start' ? 'start' : `${c.unlock.rule} ${c.unlock.n}`;
    rows.push(`| ${c.number} | ${c.id} | ${c.rarity} | ${rule} | ${results.map((r) => r.day[c.id] ?? 'never').join(' | ')} |`);
  }
  rows.push(`| | Pilot set (1 to 18) complete (day) | | | ${results.map((r) => r.pilotDay ?? 'never').join(' | ')} |`);
  rows.push(`| | Whole set complete (day) | | | ${results.map((r) => r.completeDay ?? 'never').join(' | ')} |`);
  return rows.join('\n');
}
