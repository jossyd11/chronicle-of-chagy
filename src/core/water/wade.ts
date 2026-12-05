import type { Heightfield } from '../terrain/heightfield';
import type { WaterLayout } from './layout';

/** Where (x, z) is under water: the surface height and the depth there, or null on dry ground. */
export function waterAt(L: WaterLayout, hf: Heightfield, x: number, z: number): { surface: number; depth: number; inPool: boolean } | null {
  const ground = hf.heightAt(x, z);
  if (Math.hypot(x - L.pool.x, z - L.pool.z) < L.pool.r + 1) {
    const depth = L.pool.y - ground;
    if (depth > 0.02) return { surface: L.pool.y, depth, inPool: true };
  }
  const s = L.streamSurface;
  let best = Infinity;
  let surf = 0;
  for (let i = 0; i < s.length - 1; i++) {
    const a = s[i], b = s[i + 1];
    const vx = b.x - a.x, vz = b.z - a.z;
    const l2 = vx * vx + vz * vz || 1;
    const t = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / l2));
    const d = Math.hypot(x - a.x - vx * t, z - a.z - vz * t);
    if (d < best) { best = d; surf = a.y + (b.y - a.y) * t; }
  }
  if (best < L.streamHalf) {
    const depth = surf - ground;
    if (depth > 0.02) return { surface: surf, depth, inPool: false };
  }
  return null;
}

export const WAKE = {
  /** A wake ripple every this many metres moved through water. */
  spacing: 0.45,
  /** Speed (m/s) that gives a full-strength wake. */
  fullSpeed: 6,
  /** Ripple amplitude at full speed. */
  amp: 0.05,
  /** Above this speed, running kicks up little splashes as well. */
  splashSpeed: 4,
} as const;

/**
 * Turns movement through water into wake ripples, by distance travelled, so the wake is the same
 * at any frame rate. Standing still or leaving the water makes none.
 */
export class WakeEmitter {
  private px = NaN;
  private pz = NaN;
  private acc = 0;
  /** Smoothed speed, m/s (for the wading sound). */
  speed = 0;

  /** Calls `emit(x, z, amp, splash)` for each wake ripple since the last call. */
  update(x: number, z: number, dt: number, inWater: boolean, emit: (x: number, z: number, amp: number, splash: boolean) => void): void {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    if (!inWater || Number.isNaN(this.px)) {
      this.px = x; this.pz = z; this.acc = 0;
      this.speed += (0 - this.speed) * Math.min(1, (dt > 0 ? dt : 0) * 6);
      return;
    }
    const d = Math.hypot(x - this.px, z - this.pz);
    // a teleport or respawn is not a wake
    if (d > 3) { this.px = x; this.pz = z; this.acc = 0; return; }
    const v = dt > 0 ? d / dt : 0;
    this.speed += (v - this.speed) * Math.min(1, (dt > 0 ? dt : 0) * 6);
    const ox = this.px, oz = this.pz;
    this.px = x; this.pz = z;
    if (d <= 0) return;
    const amp = WAKE.amp * Math.min(1, this.speed / WAKE.fullSpeed);
    const splash = this.speed > WAKE.splashSpeed;
    // ripples sit every `spacing` metres along the path, carried over between frames
    let at = WAKE.spacing - this.acc;
    while (at <= d) {
      const t = at / d;
      emit(ox + (x - ox) * t, oz + (z - oz) * t, amp, splash);
      at += WAKE.spacing;
    }
    this.acc = d - (at - WAKE.spacing);
  }
}
