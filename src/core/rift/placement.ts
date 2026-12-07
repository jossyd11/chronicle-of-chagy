/**
 * Where a time rift may open (pure, no Three.js). A rift is a flat disc on the ground, so it
 * needs ground that is flat across its whole rim: on a slope or over a bump the disc would cut
 * into the hill or float over it. A spot is good when:
 *  - the ground round the rim varies by at most `rimVariance` and its slope is at most `maxSlope`;
 *  - it is in the world, outside the Dome, clear of colliders, and not in the pool or the river;
 *  - CHAGY can walk into it: no higher or lower than `maxStep` from where he stands (a rift on a
 *    ledge he cannot reach is no use to him);
 *  - on the Mesa's plateau, it is at least `lipClear` from the lip, so it never hangs over a cliff.
 * The disc is tilted to the ground's normal and sits at the rim's mean height.
 * Tested in tests/riftPlacement.test.ts.
 */
import { MESA } from '../worldConsts';

export interface RiftWorld {
  ground(x: number, z: number): number;
  /** A collider within `r` of the point. */
  blocked(x: number, z: number, r: number): boolean;
  /** Pool or river water at the point. */
  water(x: number, z: number): boolean;
  /** Inside the Mend Dome. */
  dome(x: number, z: number): boolean;
  /** Inside the world with `margin` to spare. */
  inWorld(x: number, z: number, margin: number): boolean;
}

export interface RiftSpot {
  x: number;
  y: number;
  z: number;
  /** Unit ground normal the disc is tilted to. */
  nx: number;
  ny: number;
  nz: number;
}

export const RIFT_PLACE = {
  radius: 3.2,
  /** Rim samples, and how far past the rim they look (as a share of the radius). */
  rimSamples: 12,
  rimReach: 1.1,
  rimVariance: 0.5,
  maxSlope: 0.3,
  /** Height difference from CHAGY's feet he can still walk (m). */
  maxStep: 3,
  /** Distance from the plateau's lip, past the rift's own radius (m). */
  lipClear: 4,
  /** Open rifts keep this far apart (centre to centre, m). */
  spacing: 10,
  /** The ring round CHAGY new rifts are tried in (m). */
  near: 12,
  far: 30,
  tries: 24,
} as const;

/** Whether (x, z) is on top of the Mesa (inside its footprint and up at plateau height). */
function onPlateau(x: number, z: number, y: number): boolean {
  return Math.abs(x - MESA.x) < MESA.hw && Math.abs(z - MESA.z) < MESA.hd && y > MESA.h - 1.5;
}

/** Distance from (x, z) inside the Mesa's footprint to its nearest edge. */
function lipDistance(x: number, z: number): number {
  return Math.min(MESA.hw - Math.abs(x - MESA.x), MESA.hd - Math.abs(z - MESA.z));
}

/** The spot for a rift of radius `r` at (x, z), or null when it is no good. `feetY` is CHAGY's. */
export function riftSite(w: RiftWorld, x: number, z: number, r: number, feetY: number): RiftSpot | null {
  const P = RIFT_PLACE;
  if (!w.inWorld(x, z, r + 3) || w.dome(x, z) || w.blocked(x, z, r + 0.6)) return null;
  const c = w.ground(x, z);
  if (w.water(x, z)) return null;
  let lo = c;
  let hi = c;
  let sum = c;
  const reach = r * P.rimReach;
  for (let i = 0; i < P.rimSamples; i++) {
    const a = (i / P.rimSamples) * Math.PI * 2;
    const sx = x + Math.cos(a) * reach;
    const sz = z + Math.sin(a) * reach;
    if (w.water(sx, sz)) return null;
    const h = w.ground(sx, sz);
    if (!Number.isFinite(h)) return null;
    lo = Math.min(lo, h);
    hi = Math.max(hi, h);
    sum += h;
  }
  if (hi - lo > P.rimVariance) return null;
  const gx = (w.ground(x + r, z) - w.ground(x - r, z)) / (2 * r);
  const gz = (w.ground(x, z + r) - w.ground(x, z - r)) / (2 * r);
  if (Math.hypot(gx, gz) > P.maxSlope) return null;
  const y = sum / (P.rimSamples + 1);
  if (Math.abs(y - feetY) > P.maxStep) return null;
  if (onPlateau(x, z, y) && lipDistance(x, z) < r + P.lipClear) return null;
  const nl = Math.hypot(gx, 1, gz);
  return { x, y, z, nx: -gx / nl, ny: 1 / nl, nz: -gz / nl };
}

/**
 * A seeded spot in the ring round CHAGY at (px, pz), away from `others`, or null when none of
 * the tries works. `rand` returns 0..1 (the run's seeded generator).
 */
export function pickRiftSpot(w: RiftWorld, rand: () => number, px: number, pz: number, others: readonly { x: number; z: number }[], r: number = RIFT_PLACE.radius): RiftSpot | null {
  const P = RIFT_PLACE;
  const feet = w.ground(px, pz);
  for (let i = 0; i < P.tries; i++) {
    const a = rand() * Math.PI * 2;
    const d = P.near + rand() * (P.far - P.near);
    const x = px + Math.cos(a) * d;
    const z = pz + Math.sin(a) * d;
    if (others.some((o) => Math.hypot(x - o.x, z - o.z) < P.spacing)) continue;
    const s = riftSite(w, x, z, r, feet);
    if (s) return s;
  }
  return null;
}
