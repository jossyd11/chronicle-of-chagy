/** Seconds between kills that keep a streak alive. */
export const FLOW_WINDOW = 3.2;
/** A power-up is earned every this many streak points. */
export const FLOW_AWARD_EVERY = 6;

/**
 * "Flow": consecutive kills (and Phase dodges) made without a long gap. Taking damage breaks it.
 * It multiplies score and, every FLOW_AWARD_EVERY points, earns a power-up.
 */
export class Flow {
  count = 0;
  best = 0;
  private timer = 0;

  /** Register a kill or a Phase dodge. `award` is true when this point earns a power-up. */
  hit(): { count: number; award: boolean } {
    this.count = this.timer > 0 ? this.count + 1 : 1;
    this.timer = FLOW_WINDOW;
    if (this.count > this.best) this.best = this.count;
    return { count: this.count, award: this.count % FLOW_AWARD_EVERY === 0 };
  }

  /** Advance time. Returns true if a running streak just ran out. */
  update(dt: number): boolean {
    if (this.timer <= 0 || !(dt > 0)) return false;
    this.timer = Math.max(0, this.timer - dt);
    if (this.timer === 0) {
      const had = this.count >= 2;
      this.count = 0;
      return had;
    }
    return false;
  }

  /** Taking damage ends the streak immediately. */
  breakStreak(): void {
    this.count = 0;
    this.timer = 0;
  }

  /** Score multiplier: +4% per streak point, capped at x1.8. */
  multiplier(): number {
    return 1 + Math.min(this.count, 20) * 0.04;
  }

  fraction(): number {
    return this.timer / FLOW_WINDOW;
  }

  reset(): void {
    this.count = 0;
    this.best = 0;
    this.timer = 0;
  }
}
