import { inRiver, onMesa, regionWeights, riverZ, RIVER_HALF_WIDTH } from '../map';
import { clamp, smoothstep } from '../math';
import type { Heightfield } from '../terrain';
import { WATER } from '../terrain';
import { FIRE } from './fireConfig';

/** The static ground the fire simulation runs on: how much grass each cell holds, and its height. */
export interface FireGround {
  /** Cells per side. */
  size: number;
  /** World half-extent covered by the grid (metres). */
  half: number;
  /** 0..1 grass fuel when fully grown. 0 on water, snow, ice, roads, rock and steep faces. */
  baseFuel: Float32Array;
  /** Ground height at each cell centre (metres), for uphill spread. */
  height: Float32Array;
}

function distToPolyline(x: number, z: number, pts: readonly { x: number; z: number }[]): number {
  let best = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const t = clamp(((x - a.x) * abx + (z - a.z) * abz) / (abx * abx + abz * abz || 1), 0, 1);
    best = Math.min(best, Math.hypot(x - (a.x + abx * t), z - (a.z + abz * t)));
  }
  return best;
}

/**
 * Fuel at one world point. Mirrors where the grass shader grows blades (`grass.ts`), without its
 * per-blade noise: no grass in the city, campus, Dome, desert, Rustworks or Pure Winter, little in
 * the dry riverbed and on the coast, none on water, steep rock, high ground or the Mesa top.
 */
export function fuelAt(hf: Heightfield, x: number, z: number): number {
  if (Math.abs(x) > FIRE.half - 0.5 || Math.abs(z) > FIRE.half - 0.5) return 0;
  const w = regionWeights(x, z);
  let f = 1 - Math.max(w.campus, w.city, w.dome);
  f *= 1 - w.coast * 0.8;
  f *= (1 - w.desert) * (1 - w.industrial);
  f *= 1 - smoothstep(0.15, 0.7, w.winter);
  if (f <= 0) return 0;
  const riverD = Math.abs(z - riverZ(x));
  f *= 1 - (1 - smoothstep(3, RIVER_HALF_WIDTH, riverD)) * 0.88;
  if (inRiver(x, z)) f = Math.min(f, 0.12);
  const h = hf.heightAt(x, z);
  if (h < -0.05) return 0;
  const s = hf.slopeAt(x, z);
  f *= 1 - smoothstep(0.5, 0.85, s);
  f *= 1 - smoothstep(11, 19, h) * 0.85;
  if (onMesa(x, z) && h >= 2) f *= 0.15;
  const pool = WATER.pool;
  if (Math.hypot(x - pool.x, z - pool.z) < pool.r + 0.5) return 0;
  if (distToPolyline(x, z, WATER.stream) < WATER.streamHalfWidth + 0.4) return 0;
  return clamp(f, 0, 1);
}

/** Bakes the fuel and height grids once, at load. About 260k cells at the default size. */
export function bakeFireGround(hf: Heightfield, size: number = FIRE.size, half: number = FIRE.half): FireGround {
  const n = size * size;
  const baseFuel = new Float32Array(n);
  const height = new Float32Array(n);
  const cell = (half * 2) / size;
  for (let j = 0; j < size; j++) {
    const z = -half + (j + 0.5) * cell;
    for (let i = 0; i < size; i++) {
      const x = -half + (i + 0.5) * cell;
      const k = j * size + i;
      height[k] = hf.heightAt(x, z);
      baseFuel[k] = fuelAt(hf, x, z);
    }
  }
  return { size, half, baseFuel, height };
}
