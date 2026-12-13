import { cleanLabel } from './names';

/**
 * The global streamers leaderboard: each streamer's best run of the current week (ISO week,
 * UTC), and who is playing right now. Shared by the game client and the Netlify functions.
 */

/** A streamer counts as active (playing now) if the game checked in this recently. */
export const ACTIVE_WINDOW_MS = 3 * 60_000;
/** Rows returned by the leaderboard. */
export const BOARD_SIZE = 50;

export const LIMITS = { score: 50_000_000, tier: 99, kills: 100_000, minSeconds: 15, maxSeconds: 4 * 3600, chatEffects: 10_000 } as const;

/** ISO 8601 week of a UTC instant, e.g. "2026-W49". */
export function weekId(ms: number): string {
  const d = new Date(ms);
  const day = (d.getUTCDay() + 6) % 7; // Monday = 0
  const thursday = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day + 3);
  const year = new Date(thursday).getUTCFullYear();
  const firstThursday = Date.UTC(year, 0, 4);
  const firstDay = (new Date(firstThursday).getUTCDay() + 6) % 7;
  const week = 1 + Math.round((thursday - (firstThursday - firstDay * 86_400_000 + 3 * 86_400_000)) / (7 * 86_400_000));
  return `${year}-W${String(week).padStart(2, '0')}`;
}

/** A finished run, as the game reports it. */
export interface RunReport {
  score: number;
  tier: number;
  region: string;
  kills: number;
  seconds: number;
  /** Chat effects played during the run (0 = played without chat help). */
  chatEffects: number;
}

const int = (v: unknown, max: number): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max ? v : null);

/**
 * Checks a run report from the client. Scores are reported by the streamer's own game, so these
 * are plausibility limits, not proof; a report outside them is refused.
 */
export function validateRun(x: unknown): RunReport | { error: string } {
  if (!x || typeof x !== 'object') return { error: 'bad body' };
  const o = x as Record<string, unknown>;
  const score = int(o.score, LIMITS.score);
  const tier = int(o.tier, LIMITS.tier);
  const kills = int(o.kills, LIMITS.kills);
  const seconds = int(o.seconds, LIMITS.maxSeconds);
  const chatEffects = int(o.chatEffects, LIMITS.chatEffects);
  if (score === null || tier === null || kills === null || seconds === null || chatEffects === null) return { error: 'out of range' };
  if (seconds < LIMITS.minSeconds) return { error: 'run too short' };
  return { score, tier, kills, seconds, chatEffects, region: cleanLabel(o.region) };
}

/** A streamer's best run this week. */
export interface BoardEntry {
  userId: number;
  name: string;
  slug: string;
  avatar: string;
  best: number;
  tier: number;
  region: string;
  runs: number;
  /** When the best run was set (ms). */
  at: number;
}

/** What the game reports every ~20 s while Streamer Mode is on. */
export interface Presence {
  userId: number;
  name: string;
  slug: string;
  avatar: string;
  lastSeen: number;
  /** The Kick channel is live (from Kick, not from the game). */
  live: boolean;
  playing: boolean;
  score: number;
  tier: number;
  region: string;
}

export interface BoardRow {
  rank: number;
  userId: number;
  name: string;
  slug: string;
  avatar: string;
  best: number;
  tier: number;
  region: string;
  runs: number;
  /** Checked in within ACTIVE_WINDOW_MS. */
  active: boolean;
  /** On air on Kick right now. */
  live: boolean;
  /** The current run's score, while active and in a run. */
  current: number | null;
  /** Follows the studio's Kick channel (added by the server). */
  crew?: boolean;
}

/** Folds a run into the streamer's weekly entry (keeps the best, counts every run). */
export function mergeBest(prev: BoardEntry | null, run: RunReport, who: Pick<BoardEntry, 'userId' | 'name' | 'slug' | 'avatar'>, now: number): { entry: BoardEntry; improved: boolean } {
  const improved = !prev || run.score > prev.best;
  const base = { ...who, runs: (prev?.runs ?? 0) + 1 };
  const entry: BoardEntry = improved
    ? { ...base, best: run.score, tier: run.tier, region: run.region, at: now }
    : { ...base, best: prev!.best, tier: prev!.tier, region: prev!.region, at: prev!.at };
  return { entry, improved };
}

/**
 * The rows to show: this week's entries ranked by best score (earlier record wins a tie), with
 * live and playing state joined in. Active streamers without a run this week are listed after
 * the ranked ones with best 0. `liveOnly` keeps only streamers active right now.
 */
export function buildBoard(entries: readonly BoardEntry[], presences: readonly Presence[], now: number, opts: { liveOnly?: boolean } = {}): BoardRow[] {
  const pres = new Map(presences.map((p) => [p.userId, p]));
  const isActive = (id: number): boolean => {
    const p = pres.get(id);
    return !!p && now - p.lastSeen <= ACTIVE_WINDOW_MS;
  };
  const ranked = [...entries].sort((a, b) => b.best - a.best || a.at - b.at);
  const seen = new Set(ranked.map((e) => e.userId));
  const extra: BoardEntry[] = presences
    .filter((p) => !seen.has(p.userId) && isActive(p.userId))
    .map((p) => ({ userId: p.userId, name: p.name, slug: p.slug, avatar: p.avatar, best: 0, tier: 0, region: '', runs: 0, at: p.lastSeen }));
  let rows = [...ranked, ...extra].map((e, i): BoardRow => {
    const p = pres.get(e.userId);
    const active = isActive(e.userId);
    return {
      rank: i + 1,
      userId: e.userId,
      name: p?.name ?? e.name,
      slug: p?.slug ?? e.slug,
      avatar: p?.avatar ?? e.avatar,
      best: e.best,
      tier: e.tier,
      region: e.region,
      runs: e.runs,
      active,
      live: active && !!p?.live,
      current: active && p?.playing ? p.score : null,
    };
  });
  if (opts.liveOnly) rows = rows.filter((r) => r.active);
  return rows.slice(0, BOARD_SIZE);
}
