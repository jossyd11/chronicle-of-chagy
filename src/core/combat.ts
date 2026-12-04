import type { DebtStage } from './timeDebt';

/** Echo shots hit slightly softer than the original. */
export const ECHO_DAMAGE_MULT = 0.85;

/** Debt is a bargain: the deeper you are, the harder you hit... */
export function damageDealtMultiplier(stage: DebtStage): number {
  return [1, 1.08, 1.2, 1.4][stage];
}

/** ...and the harder you are hit. */
export function damageTakenMultiplier(stage: DebtStage): number {
  return [1, 1, 1.12, 1.3][stage];
}

/** Score multiplier for kills made while in debt. */
export function scoreMultiplier(stage: DebtStage): number {
  return [1, 1.25, 1.5, 2][stage];
}

/** Resolve damage against hit points. HP never goes below zero and damage never heals. */
export function applyDamage(hp: number, damage: number): { hp: number; dealt: number } {
  const d = Number.isFinite(damage) && damage > 0 ? damage : 0;
  const dealt = Math.min(Math.max(hp, 0), d);
  return { hp: Math.max(hp, 0) - dealt, dealt };
}
