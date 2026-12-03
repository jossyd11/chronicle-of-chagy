/**
 * Hack Pulse targets implement this. Pure logic: a stun timer and two callbacks. The render/
 * game layer wires `onHacked`/`onRecover` to pause/resume AI update and toggle the visual
 * scanline effect; this module only tracks whether the target is currently stunned.
 *
 * See docs/blueprint-squirrel-arc.md Section 5.3 and H1-H3.
 */
export interface Hackable {
  readonly id: string;
  /** False for targets immune to hacking (e.g. already hacked, or a kind that never hacks). */
  canHack(): boolean;
  /** Seconds the stun lasts. Bosses/mini-bosses return a shorter value (H2). */
  hackDuration(): number;
  onHacked(): void;
  onRecover(): void;
}

/**
 * Drives the stun timer for one Hackable target. Call `hack()` to start a stun (ignored if
 * already stunned or `canHack()` is false), and `tick(dt)` every frame. Guarantees `onRecover`
 * fires exactly once for every `onHacked` call that actually started a stun.
 */
export class HackStunController {
  private stunned = false;
  private remaining = 0;

  constructor(private readonly target: Hackable) {}

  get isStunned(): boolean {
    return this.stunned;
  }

  hack(): boolean {
    if (this.stunned || !this.target.canHack()) return false;
    const duration = Math.max(0, this.target.hackDuration());
    this.stunned = true;
    this.remaining = duration;
    this.target.onHacked();
    if (duration === 0) {
      // zero-duration stun still fires the full onHacked/onRecover pair, just in the same tick
      this.stunned = false;
      this.target.onRecover();
    }
    return true;
  }

  tick(dt: number): void {
    if (!this.stunned) return;
    this.remaining = Math.max(0, this.remaining - dt);
    if (this.remaining <= 0) {
      this.stunned = false;
      this.target.onRecover();
    }
  }
}

/** Standard stun/cooldown numbers; bosses use the shorter/longer boss pair (H2). */
export const HACK_PULSE = {
  standardStun: 3,
  standardCooldown: 6,
  bossStun: 1.2,
  bossCooldown: 10,
} as const;
