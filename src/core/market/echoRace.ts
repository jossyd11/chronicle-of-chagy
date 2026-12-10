/**
 * Race an Echo, pure: the player picks someone from The Hunted and runs against the gap that player holds.
 * Client only (TM-T13). Nothing is written to the chain, nothing is staked, and nothing is awarded: it is a
 * second marker on the chase, not a reward and not a Time Debt. The chain keeps one gap per player (the one
 * they hold now), so "their best" is that gap as last read.
 */
import { GAP_MAX } from './chase';

export const ECHO_KEY = 'chagy.market.echo';

/** The market writes how far ahead of (or behind) the picked Echo the player is, for the title screen's link. */
export const ECHO_LEAD_KEY = 'chagy.market.echoLead';
/** An Echo lead older than a day says nothing about now. */
export const ECHO_LEAD_MAX_AGE_MS = 86_400_000;

export const serializeEchoLead = (lead: number, at: number): string => JSON.stringify({ v: 1, at, lead: Math.max(-100, Math.min(100, Math.round(lead))) });

/** The lead (positive: the player is ahead), or null when absent, malformed or old. */
export function parseEchoLead(raw: string | null | undefined, nowMs: number): number | null {
  if (!raw) return null;
  try {
    const j = JSON.parse(raw) as { v?: unknown; at?: unknown; lead?: unknown };
    if (!j || j.v !== 1 || typeof j.at !== 'number' || typeof j.lead !== 'number' || !Number.isFinite(j.lead)) return null;
    if (!(nowMs - j.at >= -60_000 && nowMs - j.at <= ECHO_LEAD_MAX_AGE_MS)) return null;
    return Math.max(-100, Math.min(100, Math.round(j.lead)));
  } catch {
    return null;
  }
}

export type RaceState = 'ahead' | 'level' | 'behind';

/** How far apart the player and the Echo are. `lead` is positive when the player is ahead. */
export function race(mine: number, theirs: number): { state: RaceState; lead: number; away: number } {
  const lead = Math.round(mine) - Math.round(theirs);
  return { state: lead > 0 ? 'ahead' : lead < 0 ? 'behind' : 'level', lead, away: Math.abs(lead) };
}

/** Where a marker sits on the 0 to 100 track, as a fraction. */
export const trackAt = (gap: number): number => Math.min(1, Math.max(0, gap / GAP_MAX));

const KEY_SHAPE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** The saved pick: a wallet address, or null. The value comes from storage, so it is checked. */
export function parsePick(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as { v?: unknown; owner?: unknown };
    return v && v.v === 1 && typeof v.owner === 'string' && KEY_SHAPE.test(v.owner) ? v.owner : null;
  } catch {
    return null;
  }
}

export const serializePick = (owner: string): string => JSON.stringify({ v: 1, owner });
