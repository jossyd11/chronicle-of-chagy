/**
 * Daily score (S1-R2, S1-R3). Pure. Weights and caps live in `SCORE_CONFIG`.
 *
 * Inputs come from the run as it exists today (see "Social S1 audit" in docs/STATUS.md):
 * `runScore` is the game's own score, which already counts kills, contracts, MARU and pickups;
 * the extra weights reward the social goals (allies, contracts) and surviving the clock.
 * Every input is clamped to [0, cap] and a non-number counts as 0, so the result is always a
 * finite, non-negative integer, and raising any one input never lowers it.
 */

export interface ScoreStats {
  runScore: number;
  alliesFreed: number;
  enemiesDefeated: number;
  contractsCompleted: number;
  durationSec: number;
  won: boolean;
}

export interface ScoreConfig {
  weights: { runScore: number; alliesFreed: number; enemiesDefeated: number; contractsCompleted: number; durationSec: number };
  caps: { runScore: number; alliesFreed: number; enemiesDefeated: number; contractsCompleted: number; durationSec: number };
  winBonus: number;
}

export const SCORE_CONFIG: ScoreConfig = {
  weights: { runScore: 1, alliesFreed: 1000, enemiesDefeated: 10, contractsCompleted: 500, durationSec: 2 },
  // caps keep the score finite and well inside a share code's 32 bits
  caps: { runScore: 5_000_000, alliesFreed: 99, enemiesDefeated: 9_999, contractsCompleted: 999, durationSec: 480 },
  winBonus: 2500,
};

/** Highest score `computeScore` can return for a config (the share code checks against it). */
export function maxScore(config: ScoreConfig = SCORE_CONFIG): number {
  const { weights: w, caps: c } = config;
  return Math.floor(
    w.runScore * c.runScore + w.alliesFreed * c.alliesFreed + w.enemiesDefeated * c.enemiesDefeated + w.contractsCompleted * c.contractsCompleted + w.durationSec * c.durationSec + Math.max(0, config.winBonus),
  );
}

function clampInput(v: number, cap: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(Math.max(v, 0), cap) : 0;
}

export function computeScore(stats: ScoreStats, config: ScoreConfig = SCORE_CONFIG): number {
  const { weights: w, caps: c } = config;
  const weight = (x: number): number => (Number.isFinite(x) && x > 0 ? x : 0);
  const sum =
    weight(w.runScore) * clampInput(stats.runScore, c.runScore) +
    weight(w.alliesFreed) * clampInput(stats.alliesFreed, c.alliesFreed) +
    weight(w.enemiesDefeated) * clampInput(stats.enemiesDefeated, c.enemiesDefeated) +
    weight(w.contractsCompleted) * clampInput(stats.contractsCompleted, c.contractsCompleted) +
    weight(w.durationSec) * clampInput(stats.durationSec, c.durationSec) +
    (stats.won === true ? weight(config.winBonus) : 0);
  return Number.isFinite(sum) ? Math.floor(sum) : 0;
}
