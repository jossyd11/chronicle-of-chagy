import type { SaveStorage } from '../regions/saveGame';
import { addDays, daysBetween } from './dailySeed';
import { isDateKey, isFaction, type FactionId } from './types';

/**
 * Local social progress (S1-R8, S1-R16, S1-R17): best daily score per day, the days played,
 * and the chosen faction. It follows the project's versioned save (`src/core/regions/saveGame.ts`):
 * the same `SaveStorage` interface and the same rule that parsing never throws and any problem
 * gives a fresh state. It has its own key, so neither save can wipe the other.
 * Pure and immutable: every update returns a new state.
 */

export const PROGRESS_VERSION = 1;
export const PROGRESS_KEY = 'chagy.social';
/** Days of history kept (enough for this week and last week's best). */
export const PROGRESS_KEEP_DAYS = 21;

export interface SocialProgress {
  readonly v: 1;
  /** null until the player picks a team. */
  readonly faction: FactionId | null;
  /** Best daily score per challenge day. */
  readonly best: Readonly<Record<string, number>>;
  /** Challenge days with at least one finished daily run, oldest first. */
  readonly played: readonly string[];
}

export function freshProgress(): SocialProgress {
  return { v: 1, faction: null, best: {}, played: [] };
}

const isScore = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 0xffffffff;

/** Drops anything older than `PROGRESS_KEEP_DAYS` before `today` (and anything in the future). */
function trim(best: Record<string, number>, played: string[], today: string): { best: Record<string, number>; played: string[] } {
  const keep = (d: string): boolean => {
    const age = daysBetween(d, today);
    return age >= -1 && age < PROGRESS_KEEP_DAYS;
  };
  const b: Record<string, number> = {};
  for (const [d, s] of Object.entries(best)) if (keep(d)) b[d] = s;
  return { best: b, played: [...new Set(played.filter(keep))].sort() };
}

/** Reads a stored string. Never throws: any problem gives a fresh state. */
export function parseProgress(raw: string | null): SocialProgress {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 20_000) return freshProgress();
  try {
    const o = JSON.parse(raw) as unknown;
    if (!o || typeof o !== 'object' || Array.isArray(o)) return freshProgress();
    const r = o as Record<string, unknown>;
    if (r.v !== PROGRESS_VERSION) return freshProgress();
    const faction = r.faction === null || r.faction === undefined ? null : isFaction(r.faction) ? r.faction : null;
    const best: Record<string, number> = {};
    if (r.best && typeof r.best === 'object' && !Array.isArray(r.best)) {
      for (const [d, s] of Object.entries(r.best as Record<string, unknown>)) if (isDateKey(d) && isScore(s)) best[d] = s;
    }
    const played = Array.isArray(r.played) ? r.played.filter(isDateKey) : [];
    return { v: 1, faction, best, played: [...new Set(played)].sort() };
  } catch {
    return freshProgress();
  }
}

export function serializeProgress(p: SocialProgress): string {
  return JSON.stringify(p);
}

export function loadProgress(storage: SaveStorage): SocialProgress {
  try {
    return parseProgress(storage.getItem(PROGRESS_KEY));
  } catch {
    return freshProgress();
  }
}

/** Returns false if storage refused the write (private mode, quota); the game carries on. */
export function writeProgress(storage: SaveStorage, p: SocialProgress): boolean {
  try {
    storage.setItem(PROGRESS_KEY, serializeProgress(p));
    return true;
  } catch {
    return false;
  }
}

/** Records a finished daily run on `date`. The best score for a day never goes down. */
export function recordRun(p: SocialProgress, date: string, score: number, today: string): SocialProgress {
  if (!isDateKey(date) || !isDateKey(today) || !isScore(score)) return p;
  const best = { ...p.best, [date]: Math.max(p.best[date] ?? 0, score) };
  const t = trim(best, [...p.played, date], today);
  return { v: 1, faction: p.faction, best: t.best, played: t.played };
}

export function setFaction(p: SocialProgress, f: FactionId): SocialProgress {
  return isFaction(f) ? { ...p, faction: f } : p;
}

export function bestFor(p: SocialProgress, date: string): number {
  return p.best[date] ?? 0;
}

/** Monday (UTC) of the ISO week containing `day`. */
export function weekStart(day: string): string {
  const dow = new Date(`${day}T00:00:00Z`).getUTCDay(); // 0 Sunday
  return addDays(day, -((dow + 6) % 7));
}

/** Days with a finished daily run in the ISO week (Monday to Sunday, UTC) containing `today`: 0..7. */
export function daysPlayedThisWeek(p: SocialProgress, today: string): number {
  if (!isDateKey(today)) return 0;
  const start = weekStart(today);
  return p.played.filter((d) => {
    const k = daysBetween(start, d);
    return k >= 0 && k < 7;
  }).length;
}
