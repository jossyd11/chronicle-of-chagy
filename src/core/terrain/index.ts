import { buildTerrain } from './buildTerrain';
import type { Heightfield } from './heightfield';

export type { Heightfield, Summit, TerrainPatch, TrailPath } from './heightfield';
export { MESA_TERRAIN, MOUNTAINS, WALK, WATER } from './terrainConfig';
export { lineOfSight, rayTerrain } from './sight';
export { moveOnTerrain, reachable, standable } from './walk';

let terrain: Heightfield | null = null;

/** The world's heightfield, baked on first use and shared by every system (requirement G2). */
export function getTerrain(): Heightfield {
  terrain ??= buildTerrain();
  return terrain;
}

/** Ground height at a world point (0 everywhere outside the terrain features). */
export function groundY(x: number, z: number): number {
  return getTerrain().heightAt(x, z);
}
