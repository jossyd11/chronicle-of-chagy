/**
 * A single Rift Cage's lifecycle: appears, can be unbound by holding the interact key in
 * range, releases its squirrel. Pure logic; the render layer drives `holdInRange`/
 * `holdOutOfRange` from player input each frame and reads `snapshot()` to draw the ring and
 * trigger the Unbinding effect. See docs/blueprint-squirrel-arc.md Addendum A.3-A.4 and
 * U1-U3.
 */
export type RiftCageState = 'DORMANT' | 'OPENING' | 'ACTIVE' | 'UNBINDING' | 'FREED' | 'COLLAPSING';

export interface RiftCageSnapshot {
  state: RiftCageState;
  /** Unbinding ring progress, 0..1. Only meaningful in ACTIVE/UNBINDING. */
  progress: number;
}

export class RiftCage {
  private state: RiftCageState = 'DORMANT';
  private progress = 0;

  constructor(private readonly holdSeconds: number) {}

  snapshot(): RiftCageSnapshot {
    return { state: this.state, progress: this.progress };
  }

  /** The Spawn Director has materialised this cage; it is now visible and interactable. */
  open(): void {
    if (this.state === 'DORMANT') this.state = 'OPENING';
  }

  /** The opening animation/ping has finished; the cage accepts unbinding. */
  openDone(): void {
    if (this.state === 'OPENING') this.state = 'ACTIVE';
  }

  /**
   * Called every frame with whether the player is holding interact while in range. Progress
   * only ever moves toward 1 while held-in-range and toward 0 otherwise (U2); it never jumps,
   * and reaching 1 starts the Unbinding (U1). Leaving range or releasing the key never frees
   * or destroys the cage (U2) — it just pauses and drains progress.
   */
  tick(heldInRange: boolean, dt: number): void {
    if (this.state !== 'ACTIVE' && this.state !== 'UNBINDING') return;
    // one bad frame (NaN or Infinity from a stalled clock) must not poison the progress forever
    if (!Number.isFinite(dt) || dt <= 0) return;
    const rate = 1 / Math.max(0.0001, this.holdSeconds);
    if (heldInRange) {
      this.state = 'UNBINDING';
      this.progress = Math.min(1, this.progress + rate * dt);
      if (this.progress >= 1) this.state = 'FREED';
    } else {
      this.progress = Math.max(0, this.progress - rate * dt);
      if (this.state === 'UNBINDING' && this.progress <= 0) this.state = 'ACTIVE';
    }
  }

  /** Optional P1: an unstable cage flickers away to relocate instead of staying ACTIVE forever. */
  collapse(): void {
    if (this.state === 'ACTIVE') this.state = 'COLLAPSING';
  }
}
