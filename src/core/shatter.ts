export type ShatterPhase = 'intact' | 'shattering' | 'scattered' | 'reassembling';

export const SHATTER_TIME = 1.1;
export const SCATTER_TIME = 3.4;
export const REASSEMBLE_TIME = 2.8;

export type ShatterEvent = 'scattered' | 'reassembling' | 'restored';

/**
 * Life cycle of a glass object: intact, then blown apart, lying in pieces, then slowly stitching
 * itself whole. "Destruction and repair, in front of you." Only an intact object is solid.
 */
export class Shatterable {
  phase: ShatterPhase = 'intact';
  private t = 0;

  get solid(): boolean {
    return this.phase === 'intact';
  }

  /** Restore instantly (new run). */
  reset(): void {
    this.phase = 'intact';
    this.t = 0;
  }

  /** Break it. Returns false if it was already broken. */
  shatter(): boolean {
    if (this.phase !== 'intact') return false;
    this.phase = 'shattering';
    this.t = 0;
    return true;
  }

  /** Advance time. `speed` above 1 plays the repair faster. Returns the event if the phase just changed. */
  update(dt: number, speed = 1): ShatterEvent | null {
    if (this.phase === 'intact' || !(dt > 0)) return null;
    this.t += dt * Math.max(speed, 0);
    switch (this.phase) {
      case 'shattering':
        if (this.t >= SHATTER_TIME) { this.phase = 'scattered'; this.t = 0; return 'scattered'; }
        break;
      case 'scattered':
        if (this.t >= SCATTER_TIME) { this.phase = 'reassembling'; this.t = 0; return 'reassembling'; }
        break;
      case 'reassembling':
        if (this.t >= REASSEMBLE_TIME) { this.phase = 'intact'; this.t = 0; return 'restored'; }
        break;
      default:
        break;
    }
    return null;
  }

  /** 0..1 through the current phase. */
  progress(): number {
    const len = this.phase === 'shattering' ? SHATTER_TIME : this.phase === 'scattered' ? SCATTER_TIME : this.phase === 'reassembling' ? REASSEMBLE_TIME : 1;
    return Math.min(1, this.t / len);
  }
}
