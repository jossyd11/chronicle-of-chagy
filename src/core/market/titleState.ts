/**
 * What the title screen's link to the Debt Exchange says: "BUBBLE READY", "MARU IS 20 BEHIND", or its plain name.
 * The market page writes a few facts about the player's records; the game turns them into one of three states.
 * The facts are not trusted for anything but this label.
 */
import { dailyReady, dayOf } from './days';
import { FRAGMENTS_PER_BUBBLE } from './fragments';

export interface MarketFacts {
  /** When the page last wrote these, in ms. Old facts are ignored. */
  at: number;
  /** The UTC days of the last daily and fragment bubbles (0: never). */
  freeDay: number;
  fragmentDay: number;
  /** Reward bubbles earned and not yet redeemed. */
  rewardsLeft: number;
  /** The gap to MARU, and whether any call has been settled. */
  gap: number;
  played: boolean;
}

export type TitleState = { kind: 'plain' } | { kind: 'bubble' } | { kind: 'behind'; gap: number };

/** Facts older than this say nothing about today. */
export const FACTS_MAX_AGE_MS = 14 * 86_400_000;

export function titleState(facts: MarketFacts | null, fragments: number, nowMs: number): TitleState {
  if (!facts || !(nowMs - facts.at <= FACTS_MAX_AGE_MS)) return { kind: 'plain' };
  const today = dayOf(nowMs / 1000);
  const bubble = dailyReady(facts.freeDay, today) || facts.rewardsLeft > 0 || (fragments >= FRAGMENTS_PER_BUBBLE && facts.fragmentDay !== today);
  if (bubble) return { kind: 'bubble' };
  if (facts.played && facts.gap >= 0 && facts.gap <= 100) return { kind: 'behind', gap: Math.round(facts.gap) };
  return { kind: 'plain' };
}

const num = (v: unknown, fallback = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

/** Reads stored facts defensively. */
export function parseFacts(raw: string | null | undefined): MarketFacts | null {
  if (!raw) return null;
  try {
    const j = JSON.parse(raw) as Record<string, unknown>;
    if (!j || typeof j !== 'object' || typeof j.at !== 'number') return null;
    return { at: num(j.at), freeDay: num(j.freeDay), fragmentDay: num(j.fragmentDay), rewardsLeft: Math.max(0, num(j.rewardsLeft)), gap: num(j.gap, 50), played: j.played === true };
  } catch {
    return null;
  }
}
