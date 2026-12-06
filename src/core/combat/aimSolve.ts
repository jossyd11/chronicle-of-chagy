/**
 * One aim solution for every shot (pure, no Three.js): the slope a shot is fired at, where it
 * stops (a prop, a spire, the terrain, or nothing within reach), and where a beam may scorch the
 * grass. Bullets, beams, the visor, the scope laser, the tracer and the crosshair all use it, so
 * what the crosshair promises is what the round does.
 * Tested in tests/aimSolve.test.ts.
 */

export const SHOT = {
  /** Steepest shot, rise per horizontal metre (about 80 degrees): enough to fire down a cliff. */
  slopeMax: 6,
  /** Under this much rise over `snapRun` metres a shot is fired level, so flat-ground combat is
   *  exactly as it was. */
  snapRise: 0.45,
  snapRun: 12,
  /** A muzzle tucked against a ledge fires from the eye line instead: this much higher (m). */
  muzzleLift: 0.55,
  /** ...when the terrain would stop the shot this close to the muzzle (m). */
  muzzleBlockedWithin: 1.5,
  /** Beams only scorch the grass where they pass this close to the ground (m), and where they land. */
  burnBand: 1.2,
  /** Stable sky fallback for the cursor: this far out horizontally (m). */
  skyDistance: 90,
} as const;

/** Final slope for a raw rise-per-metre `k`: small rises snap to level, extremes are clamped. */
export function shotSlope(k: number, reach: number): number {
  if (!Number.isFinite(k)) return 0;
  if (Math.abs(k) * Math.min(reach, SHOT.snapRun) < SHOT.snapRise) return 0;
  return Math.max(-SHOT.slopeMax, Math.min(SHOT.slopeMax, k));
}

export type ShotStop = 'none' | 'prop' | 'spire' | 'terrain';

export interface ShotTrace {
  /** Horizontal distance the shot travels (m). */
  len: number;
  stop: ShotStop;
  /** Index of the spire that stopped it (when `stop === 'spire'`). */
  spire: number;
}

export interface ShotWorld {
  /** Horizontal distance to the first prop on the 3D shot line, or null. */
  prop(ox: number, oy: number, oz: number, dx: number, dz: number, slope: number, maxLen: number): number | null;
  /** Horizontal distance to where the shot meets the terrain, or null. */
  terrain(ox: number, oy: number, oz: number, dx: number, dz: number, slope: number, maxLen: number): number | null;
  /** Distance to the nearest solid spire on the 2D line and its index, or null. */
  spire?(ox: number, oz: number, dx: number, dz: number, maxLen: number): { t: number; i: number } | null;
}

/** Where a shot from (ox, oy, oz) along unit (dx, dz) at `slope` stops within `reach`. */
export function traceShot(ox: number, oy: number, oz: number, dx: number, dz: number, slope: number, reach: number, w: ShotWorld): ShotTrace {
  const out: ShotTrace = { len: reach, stop: 'none', spire: -1 };
  const p = w.prop(ox, oy, oz, dx, dz, slope, reach);
  if (p !== null && p < out.len) { out.len = p; out.stop = 'prop'; }
  const t = w.terrain(ox, oy, oz, dx, dz, slope, out.len);
  if (t !== null && t < out.len) { out.len = t; out.stop = 'terrain'; }
  const s = w.spire?.(ox, oz, dx, dz, out.len) ?? null;
  if (s !== null && s.t < out.len) { out.len = s.t; out.stop = 'spire'; out.spire = s.i; }
  out.len = Math.max(0, out.len);
  return out;
}

/**
 * Distances along a beam where it scorches the grass: every `spacing` metres from `start` where
 * the beam is within `SHOT.burnBand` of the ground, plus the spot where it lands (if it lands on
 * the ground, not a wall). A beam fired off a summit leaves no scar across the air below it.
 */
export function burnAlong(ox: number, oy: number, oz: number, dx: number, dz: number, slope: number, len: number, ground: (x: number, z: number) => number, start: number, spacing: number, landed: boolean): number[] {
  const out: number[] = [];
  for (let d = start; d < len; d += spacing) {
    const y = oy + slope * d;
    if (y - ground(ox + dx * d, oz + dz * d) < SHOT.burnBand) out.push(d);
  }
  if (landed && len > 0.5 && (out.length === 0 || len - out[out.length - 1] > spacing * 0.5)) {
    const y = oy + slope * len;
    if (y - ground(ox + dx * len, oz + dz * len) < SHOT.burnBand) out.push(len);
  }
  return out;
}

/**
 * Eases the aim point toward a new cursor target so the shot height does not jump when the
 * cursor slides off a ridge or past the horizon. Small moves follow at once; large jumps ease in
 * at `rate` per second. Writes into `cur` and returns it.
 */
export function easeAim(cur: { x: number; y: number; z: number }, raw: { x: number; y: number; z: number }, dt: number, rate = 18, snap = 2.5): { x: number; y: number; z: number } {
  const d = Math.hypot(raw.x - cur.x, raw.y - cur.y, raw.z - cur.z);
  if (!Number.isFinite(d)) { cur.x = raw.x; cur.y = raw.y; cur.z = raw.z; return cur; }
  if (d < snap || !(dt > 0)) {
    if (d < snap) { cur.x = raw.x; cur.y = raw.y; cur.z = raw.z; }
    return cur;
  }
  const k = 1 - Math.exp(-rate * dt);
  cur.x += (raw.x - cur.x) * k;
  cur.y += (raw.y - cur.y) * k;
  cur.z += (raw.z - cur.z) * k;
  return cur;
}
