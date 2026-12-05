import type { Heightfield } from './heightfield';
import { WALK } from './terrainConfig';

export interface Move {
  dx: number;
  dz: number;
}

/**
 * Projects a horizontal move onto what the terrain allows (requirement M2). Downhill and level
 * moves always pass. An uphill move steeper than `maxSlope`, or onto a cliff face, loses its
 * uphill component along the ground gradient, so the mover slides along the slope's contour
 * instead of climbing it. If even that would climb, the move is cancelled.
 */
export function moveOnTerrain(hf: Heightfield, x: number, z: number, dx: number, dz: number, maxSlope: number = WALK.maxSlope): Move {
  const d = Math.hypot(dx, dz);
  if (d < 1e-6) return { dx, dz };
  if (climbOk(hf, x, z, dx, dz, maxSlope)) return { dx, dz };
  const g = hf.gradientAt(x + dx, z + dz);
  const gl = Math.hypot(g.x, g.z);
  if (gl > 1e-6) {
    const nx = g.x / gl;
    const nz = g.z / gl;
    const up = dx * nx + dz * nz;
    if (up > 0) {
      const sx = dx - up * nx;
      const sz = dz - up * nz;
      if (climbOk(hf, x, z, sx, sz, maxSlope)) return { dx: sx, dz: sz };
    }
  }
  return { dx: 0, dz: 0 };
}

function climbOk(hf: Heightfield, x: number, z: number, dx: number, dz: number, maxSlope: number): boolean {
  const d = Math.hypot(dx, dz);
  if (d < 1e-6) return true;
  const h0 = hf.heightAt(x, z);
  const h1 = hf.heightAt(x + dx, z + dz);
  const rise = h1 - h0;
  if (rise <= 0) return true;
  if (rise / d > maxSlope) return false;
  // walking sideways across a cliff face is not allowed either: there is nothing to stand on
  return hf.slopeAt(x + dx, z + dz) <= WALK.cliffSlope;
}

/** True if something on foot could stand still at this point. */
export function standable(hf: Heightfield, x: number, z: number, maxSlope: number = WALK.maxSlope): boolean {
  return hf.slopeAt(x, z) <= maxSlope;
}

/**
 * Flood fill over grid cells reachable on foot from a start point, using the same rise-per-run
 * rule as `moveOnTerrain` (8-neighbour steps). Used by tests (every summit is reachable) and to
 * keep spawns off unreachable ledges.
 */
export function reachable(hf: Heightfield, sx: number, sz: number, maxSlope: number = WALK.maxSlope): Uint8Array {
  const n = hf.n;
  const seen = new Uint8Array(n * n);
  const si = Math.round((sx + hf.half) / hf.cell);
  const sj = Math.round((sz + hf.half) / hf.cell);
  const queue = new Int32Array(n * n);
  let head = 0;
  let tail = 0;
  queue[tail++] = sj * n + si;
  seen[sj * n + si] = 1;
  const steps = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  while (head < tail) {
    const k = queue[head++];
    const i = k % n;
    const j = (k - i) / n;
    const h = hf.data[k];
    for (const [di, dj] of steps) {
      const ni = i + di;
      const nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= n || nj >= n) continue;
      const nk = nj * n + ni;
      if (seen[nk]) continue;
      const run = hf.cell * (di && dj ? Math.SQRT2 : 1);
      if ((hf.data[nk] - h) / run > maxSlope) continue;
      seen[nk] = 1;
      queue[tail++] = nk;
    }
  }
  return seen;
}
