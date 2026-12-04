/**
 * Link Strike / Overclock trigger rules (P1) and Legion Sync (Addendum A.6). Pure logic: the
 * render layer calls these on the relevant game events and draws the resulting effects; this
 * module only decides whether an effect is allowed to fire and tracks its own cooldowns/
 * charge. None of it touches Time Debt (L-series requirements, S6).
 */
import { clamp } from '../math';

/** Caps how often a Link Strike can fire (L2), independent of how often weapons are summoned. */
export class LinkComboGate {
  private cooldown = 0;

  tick(dt: number): void {
    this.cooldown = Math.max(0, this.cooldown - dt);
  }

  /** Call when the player summons a weapon. Returns true if a Link Strike should fire now
   *  (there is a second enemy, a squirrel is in range, and the cooldown has elapsed). */
  tryTrigger(hasSecondEnemy: boolean, squirrelInRange: boolean, cooldownSeconds: number): boolean {
    if (!hasSecondEnemy || !squirrelInRange || this.cooldown > 0) return false;
    this.cooldown = cooldownSeconds;
    return true;
  }
}

/** Legion charge: fills from kills/hacks (fed externally, never from Time Debt), fires Legion
 *  Sync once full and at least two squirrels are active, then resets to 0 (L3). */
export class LegionCharge {
  private charge = 0;

  get value(): number {
    return this.charge;
  }

  /** Add charge from a kill, hack, or other eligible action. Clamped to [0,1]. */
  add(amount: number): void {
    if (!Number.isFinite(amount)) return;
    this.charge = clamp(this.charge + amount, 0, 1);
  }

  /** True only when charge is full (1) and at least 2 squirrels are active. Does not mutate
   *  state; call `consume()` separately once the caller has actually fired the effect. */
  canTrigger(activeSquirrelCount: number): boolean {
    return this.charge >= 1 && activeSquirrelCount >= 2;
  }

  /** Resets charge to 0 after Legion Sync fires. No-op if it was not actually full. */
  consume(activeSquirrelCount: number): boolean {
    if (!this.canTrigger(activeSquirrelCount)) return false;
    this.charge = 0;
    return true;
  }
}

/** F1: the finale requires a synchronised hack from min(freedCount, 3) squirrels, never fewer
 *  than 1 even if the player freed none beyond Prime, and never more than freedCount. */
export function requiredSyncCount(freedCount: number): number {
  return Math.max(1, Math.min(freedCount, 3));
}
