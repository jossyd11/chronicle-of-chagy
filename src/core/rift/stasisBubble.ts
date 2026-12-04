import { RiftCage, type RiftCageSnapshot } from './riftCage';

/**
 * PAKO's Stasis Bubble: the same lifecycle as a Rift Cage (DORMANT, OPENING, ACTIVE, UNBINDING,
 * FREED; requirement R5) with one extra rule: it cannot be unlocked while any anchor still holds
 * it shut. The thaw ring fills only once `anchorsRemaining()` reports zero. Until then, holding
 * interact does nothing and the ring stays empty.
 *
 * It wraps a `RiftCage` rather than copying it, so the two can never drift apart.
 */
export class StasisBubble {
  private readonly cage: RiftCage;

  constructor(
    holdSeconds: number,
    private readonly anchorsRemaining: () => number,
  ) {
    this.cage = new RiftCage(holdSeconds);
  }

  /** True once every anchor is gone and the thaw can start. */
  get unlockable(): boolean {
    return this.anchorsRemaining() <= 0;
  }

  snapshot(): RiftCageSnapshot {
    return this.cage.snapshot();
  }

  open(): void {
    this.cage.open();
  }

  openDone(): void {
    this.cage.openDone();
  }

  /** Same contract as `RiftCage.tick`, but a held key counts only when the bubble is unlockable. */
  tick(heldInRange: boolean, dt: number): void {
    this.cage.tick(heldInRange && this.unlockable, dt);
  }
}
