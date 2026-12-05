import type { Heightfield } from '../terrain/heightfield';
import { MESA_TERRAIN, WATER } from '../terrain/terrainConfig';
import { resample } from '../terrain/buildTerrain';
import { FALLS, fallTime } from './falls';
import type { WetSources } from './wet';

type V3 = { x: number; y: number; z: number };

/** Where the Mesa's water is, worked out once from the baked heightfield. */
export interface WaterLayout extends WetSources {
  /** Seconds from the lip to the pool surface. */
  fallTime: number;
  /** Where the falls hit the pool. */
  impact: V3;
  /** The stream surface from spring to lip, every 0.5 m, with its heights. */
  streamSurface: readonly V3[];
}

export function waterLayout(hf: Heightfield): WaterLayout {
  const pts = resample(WATER.stream, 0.25);
  let li = 0;
  for (let i = 0; i < pts.length; i++) {
    if (hf.heightAt(pts[i].x, pts[i].z) < MESA_TERRAIN.height - 2.5) break;
    li = i;
  }
  const lp = pts[li];
  const lip = { x: lp.x, y: hf.heightAt(lp.x, lp.z) + 0.3, z: lp.z };
  // the water leaves in the direction the stream was running over its last two metres
  const back = pts[Math.max(0, li - 8)];
  let dx = lp.x - back.x, dz = lp.z - back.z;
  const dl = Math.hypot(dx, dz) || 1;
  dx /= dl; dz /= dl;
  const ft = fallTime(lip.y - WATER.poolLevel);
  const out = FALLS.lipSpeed * ft;
  const surface = resample(WATER.stream, 0.5)
    .filter((p) => (p.x - lip.x) * dx + (p.z - lip.z) * dz <= 0.01)
    .map((p) => ({ x: p.x, y: hf.heightAt(p.x, p.z) + 0.32, z: p.z }));
  return {
    lip,
    dir: { x: dx, z: dz },
    widthTop: WATER.fallsWidth,
    widthBottom: WATER.fallsWidth * (1 + FALLS.spread),
    pool: { x: WATER.pool.x, z: WATER.pool.z, r: WATER.pool.r, y: WATER.poolLevel },
    stream: pts.slice(0, li + 1),
    streamHalf: WATER.streamHalfWidth,
    fallTime: ft,
    impact: { x: lip.x + dx * out, y: WATER.poolLevel, z: lip.z + dz * out },
    streamSurface: surface,
  };
}
