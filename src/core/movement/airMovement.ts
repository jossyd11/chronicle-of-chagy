import { clamp } from '../math';

/**
 * CHAGY's vertical movement: a jump, and a levitation he can hold to hover. Pure TypeScript and
 * fully bounded: height is never below the ground, the levitation meter stays within 0..1, and a
 * landing is reported exactly once per airtime. Horizontal movement and collisions stay with the
 * game; this module only owns height, vertical speed and the meter. Balance numbers are data.
 *
 *  - tap: jump (only from the ground)
 *  - hold while airborne: levitate, rising to `levitateHeight` and holding it while the meter drains
 *  - the meter recharges on the ground, never in the air
 *  - ground attacks (slams, lunges) cannot reach above `clearHeight`
 *  - landing after an apex of at least `poundHeight` is a ground-pound (a small shockwave)
 */
export const AIR = {
  jumpSpeed: 8.2,
  gravity: 24,
  levitateHeight: 2.4,
  /** Fastest climb toward the hover height while levitating. */
  levitateRise: 5,
  /** Meter lost per second while levitating (about 2.6 s from full). */
  levitateDrain: 0.38,
  /** Meter regained per second while on the ground. */
  levitateRegen: 0.55,
  /** Meter needed to start levitating, so a sliver of charge cannot be spammed. */
  levitateMinEnergy: 0.12,
  /** Seconds the button must be held, unbroken, before levitation starts. A quick tap is a plain
   *  jump and is never cut short by the few frames the key is down. */
  levitateHoldDelay: 0.2,
  /** Above this height, ground-based attacks miss. */
  clearHeight: 0.9,
  /** Apex height from which a landing becomes a ground-pound. */
  poundHeight: 1.6,
} as const;

export interface LandingEvent {
  /** Highest point of the airtime that just ended. */
  apex: number;
  /** True when the fall was high enough to make a shockwave. */
  pound: boolean;
}

export class AirState {
  y = 0;
  vy = 0;
  /** Levitation meter, 0..1. */
  energy = 1;
  levitating = false;
  private apex = 0;
  /** How long the levitate button has been held without a break, while airborne. */
  private heldFor = 0;

  get grounded(): boolean {
    return this.y <= 0 && this.vy <= 0;
  }

  /** True while high enough that ground attacks pass underneath. */
  get clearsGround(): boolean {
    return this.y > AIR.clearHeight;
  }

  /** Starts a jump. Only works from the ground; returns whether it took off. */
  jump(): boolean {
    if (!this.grounded) return false;
    this.vy = AIR.jumpSpeed;
    this.y = 1e-4; // leave the ground so `grounded` is false from this tick
    this.apex = 0;
    this.heldFor = 0;
    return true;
  }

  /** Back to standing on the ground with a full meter (a restart, a death, mounting a vehicle). */
  reset(): void {
    this.y = 0;
    this.vy = 0;
    this.energy = 1;
    this.levitating = false;
    this.apex = 0;
    this.heldFor = 0;
  }

  /**
   * Advances one tick. `held` is whether the levitate button is held. Returns a landing event on
   * the tick CHAGY touches down, otherwise null. Non-finite or non-positive `dt` does nothing.
   */
  step(dt: number, held: boolean): LandingEvent | null {
    if (!Number.isFinite(dt) || dt <= 0) return null;
    if (this.grounded) {
      this.y = 0;
      this.vy = 0;
      this.levitating = false;
      this.heldFor = 0;
      this.energy = clamp(this.energy + AIR.levitateRegen * dt, 0, 1);
      return null;
    }

    this.heldFor = held ? this.heldFor + dt : 0;
    const canStart = this.energy >= AIR.levitateMinEnergy && this.heldFor >= AIR.levitateHoldDelay;
    if (held && this.energy > 0 && (this.levitating || canStart)) {
      this.levitating = true;
      // climb toward the hover height, easing in so the rise and settle are smooth, not snapped
      const target = clamp((AIR.levitateHeight - this.y) * 6, -3, AIR.levitateRise);
      this.vy += (target - this.vy) * Math.min(1, dt * 10);
      this.energy = Math.max(0, this.energy - AIR.levitateDrain * dt);
      if (this.energy <= 0) this.levitating = false;
      this.y += this.vy * dt;
    } else {
      this.levitating = false;
      // exact for constant gravity (not "apply gravity, then move"), so jump height does not
      // depend on the frame rate: a slow machine jumps exactly as high as a fast one
      this.y += this.vy * dt - 0.5 * AIR.gravity * dt * dt;
      this.vy -= AIR.gravity * dt;
    }

    this.apex = Math.max(this.apex, this.y);

    if (this.y <= 0) {
      const apex = this.apex;
      this.y = 0;
      this.vy = 0;
      this.levitating = false;
      this.apex = 0;
      return { apex, pound: apex >= AIR.poundHeight };
    }
    return null;
  }
}
