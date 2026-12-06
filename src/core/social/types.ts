/** Shared types for the social layer (pure, no DOM, no Three.js). */

export type FactionId = 'squirrel' | 'pako';
export const FACTIONS: readonly FactionId[] = ['squirrel', 'pako'];

/** How a run ended. A daily run is won by defeating MARU; the timer gives `timeout`. */
export type RunOutcome = 'win' | 'loss' | 'timeout';

export function isFaction(v: unknown): v is FactionId {
  return v === 'squirrel' || v === 'pako';
}

/** 'YYYY-MM-DD' with a real calendar date (UTC), e.g. '2026-12-05'. */
export function isDateKey(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === v;
}
