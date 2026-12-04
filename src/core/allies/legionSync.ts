/**
 * Legion Sync (requirement L8): with a full Legion charge and two or more active allies, enemies
 * freeze for 1.2 s and then the squad fires one synchronised volley, scaled by how many allies are
 * active. This module only works out the plan; `LegionCharge` (link/linkCombo.ts) owns the charge
 * and decides when it may fire. Neither touches Time Debt.
 */
export const LEGION_SYNC = {
  freezeSeconds: 1.2,
  /** Minimum active allies for the effect to fire at all. */
  minAllies: 2,
  /** Damage per ally's shot in the volley. */
  damagePerShot: 28,
  /** Extra damage multiplier per active ally beyond the second. */
  perExtraAllyBonus: 0.2,
} as const;

export interface LegionSyncPlan {
  freezeSeconds: number;
  /** One shot per active ally. */
  shots: number;
  damagePerShot: number;
}

/** Plan for a Legion Sync with `activeAllies` allies, or null if there are too few to fire. */
export function legionSyncPlan(activeAllies: number): LegionSyncPlan | null {
  const n = Math.floor(activeAllies);
  if (!Number.isFinite(n) || n < LEGION_SYNC.minAllies) return null;
  const bonus = 1 + (n - LEGION_SYNC.minAllies) * LEGION_SYNC.perExtraAllyBonus;
  return { freezeSeconds: LEGION_SYNC.freezeSeconds, shots: n, damagePerShot: LEGION_SYNC.damagePerShot * bonus };
}
