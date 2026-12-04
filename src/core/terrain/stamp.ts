import { lerp, smoothstep, type Vec2 } from '../math';
import type { Grid } from './buildTerrain';
import type { TerrainPatch } from './heightfield';

/**
 * Stamps a polyline onto the grid.
 * - `set`: the ground under the path becomes the path's own height (a trail bench), blending
 *   back to the surrounding ground across the shoulder.
 * - `carve`: a channel `depth` deep is cut into whatever ground is there (a stream bed).
 *
 * Each cell takes its value from the nearest segment only, so where a spiral trail passes close
 * to its own previous loop the two benches do not fight.
 */
export function stampPath(
  g: Grid,
  pts: readonly (Vec2 & { y: number })[],
  halfWidth: number,
  shoulder: number,
  mode: 'set' | 'carve',
  patch: TerrainPatch,
  depth = 0,
  mask: Float32Array | null = null,
): void {
  const reach = halfWidth + shoulder;
  const best = new Map<number, { d: number; y: number }>();
  for (let s = 1; s < pts.length; s++) {
    const a = pts[s - 1];
    const b = pts[s];
    const x0 = Math.max(patch.x0, Math.min(a.x, b.x) - reach);
    const x1 = Math.min(patch.x1, Math.max(a.x, b.x) + reach);
    const z0 = Math.max(patch.z0, Math.min(a.z, b.z) - reach);
    const z1 = Math.min(patch.z1, Math.max(a.z, b.z) + reach);
    const i0 = Math.max(0, Math.floor((x0 + g.half) / g.cell));
    const i1 = Math.min(g.n - 1, Math.ceil((x1 + g.half) / g.cell));
    const j0 = Math.max(0, Math.floor((z0 + g.half) / g.cell));
    const j1 = Math.min(g.n - 1, Math.ceil((z1 + g.half) / g.cell));
    const ex = b.x - a.x;
    const ez = b.z - a.z;
    const len2 = ex * ex + ez * ez || 1;
    for (let j = j0; j <= j1; j++) {
      const z = -g.half + j * g.cell;
      for (let i = i0; i <= i1; i++) {
        const x = -g.half + i * g.cell;
        const t = Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.z) * ez) / len2));
        const d = Math.hypot(x - (a.x + ex * t), z - (a.z + ez * t));
        if (d > reach) continue;
        const k = j * g.n + i;
        const prev = best.get(k);
        if (!prev || d < prev.d) best.set(k, { d, y: lerp(a.y, b.y, t) });
      }
    }
  }
  for (const [k, { d, y }] of best) {
    if (mode === 'set') {
      const w = 1 - smoothstep(halfWidth, reach, d);
      g.data[k] = lerp(g.data[k], y, w);
      if (mask) mask[k] = Math.max(mask[k], 1 - smoothstep(halfWidth * 0.7, halfWidth + 0.6, d));
    } else {
      g.data[k] -= depth * (1 - smoothstep(halfWidth * 0.45, reach, d));
    }
  }
}
