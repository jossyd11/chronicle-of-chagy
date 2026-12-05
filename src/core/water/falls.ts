/**
 * Waterfall maths (pure): the ballistic arc off the lip, the water's speed as it falls, and the
 * pulsing emitter that throws spray off the impact in bursts instead of a steady fountain.
 */

export const FALLS = {
  gravity: 9.8,
  /** How fast the stream leaves the lip, m/s: sets how far the falls arc out from the face. */
  lipSpeed: 1.9,
  /** The falls mesh starts this far upstream of the lip, on the stream bed, so the water rolls over. */
  leadIn: 1.4,
  /** How much wider the sheet is at the bottom than at the lip. */
  spread: 0.45,
} as const;

/** Seconds to fall `drop` metres from rest (vertically). */
export function fallTime(drop: number): number {
  return Math.sqrt((2 * Math.max(0, drop)) / FALLS.gravity);
}

/** Speed (m/s) of water `t` seconds after it left the lip. */
export function fallSpeed(t: number): number {
  const vy = FALLS.gravity * Math.max(0, t);
  return Math.hypot(FALLS.lipSpeed, vy);
}

/** Position on the arc `t` seconds after the lip: horizontal distance out and height below the lip. */
export function arcAt(t: number): { out: number; down: number } {
  const tt = Math.max(0, t);
  return { out: FALLS.lipSpeed * tt, down: 0.5 * FALLS.gravity * tt * tt };
}

/**
 * Emits an average of `rate` items per second, in uneven pulses: the rate swells and drops with
 * two incommensurate slow waves plus a little seeded jitter, but over time it averages `rate`.
 * Deterministic for a given seed and independent of frame rate (it integrates the rate).
 */
export class PulseEmitter {
  private t = 0;
  private acc = 0;
  private s: number;

  constructor(public rate: number, seed = 1) {
    this.s = (seed >>> 0) || 1;
  }

  /** The instantaneous rate multiplier at time t (always >= 0, mean 1). */
  static envelope(t: number, phase = 0): number {
    const a = Math.sin(t * 2.3 + phase);
    const b = Math.sin(t * 5.1 + phase * 1.7 + 1.3);
    // squared positive lobes make short strong bursts with quieter gaps between them
    const e = 0.35 + 0.65 * (Math.max(0, a) * Math.max(0, a) * 2 + Math.max(0, b) * Math.max(0, b) * 2) * 0.5;
    // e has mean 0.35 + 0.65 * 0.5 = 0.675; normalise to mean 1
    return e / 0.675;
  }

  /** Advances by dt and returns how many items to emit this step. */
  step(dt: number): number {
    if (!(dt > 0) || !Number.isFinite(dt) || !(this.rate > 0)) return 0;
    const d = Math.min(dt, 0.25);
    // integrate with a few sub-steps so a long frame still follows the envelope
    const n = Math.max(1, Math.ceil(d / 0.02));
    const h = d / n;
    for (let i = 0; i < n; i++) {
      this.t += h;
      this.acc += this.rate * PulseEmitter.envelope(this.t, this.phase()) * h;
    }
    const k = Math.floor(this.acc);
    this.acc -= k;
    return k;
  }

  /** A fixed per-emitter phase from the seed, so two emitters don't pulse in step. */
  private phase(): number {
    return ((this.s * 2654435761) >>> 0) / 4294967296 * Math.PI * 2;
  }
}
