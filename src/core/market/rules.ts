/**
 * Time Market rules, pure: the rarity table and call judging, the same as the on-chain program
 * (`onchain/programs/chagy-market/src/rules.rs`); change both together. The Memories and their roll are in `memories.ts`.
 */

export const RARITIES = [
  { slug: 'common', name: 'Common', chance: 60, color: '#9fb6bd' },
  { slug: 'rare', name: 'Rare', chance: 28, color: '#4da3ff' },
  { slug: 'epic', name: 'Epic', chance: 10, color: '#c46bff' },
  { slug: 'legendary', name: 'Legendary', chance: 2, color: '#ffc94d' },
] as const;

export const CACHE_PRICE_SOL = 0.02;
export const REWARD_CACHE_PRICE_SOL = 0.007;
export const CALL_SECONDS = 30;
export const SETTLE_WINDOW = 5;
export const STREAK_PER_REWARD = 3;

export type Outcome = 'win' | 'loss' | 'tie';

export function judge(up: boolean, open: number | bigint, close: number | bigint, late = false): Outcome {
  if (late) return 'loss';
  if (close === open) return 'tie';
  return close > open === up ? 'win' : 'loss';
}

export interface Record_ {
  wins: number;
  losses: number;
  ties: number;
  streak: number;
  bestStreak: number;
  rewards: number;
}

export const EMPTY_RECORD: Record_ = { wins: 0, losses: 0, ties: 0, streak: 0, bestStreak: 0, rewards: 0 };

export function applyOutcome(r: Record_, outcome: Outcome): Record_ {
  if (outcome === 'tie') return { ...r, ties: r.ties + 1 };
  if (outcome === 'loss') return { ...r, losses: r.losses + 1, streak: 0 };
  const streak = r.streak + 1;
  return {
    ...r,
    wins: r.wins + 1,
    streak,
    bestStreak: Math.max(r.bestStreak, streak),
    rewards: r.rewards + (streak % STREAK_PER_REWARD === 0 ? 1 : 0),
  };
}
