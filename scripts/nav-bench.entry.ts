// Bundled by scripts/nav-bench.mjs: the world as a triangle soup plus the grid navigator, for comparing navmesh libraries.
import { ColliderGrid } from '../src/core/colliders';
import { generateLayout } from '../src/core/map';
import { getTerrain, groundY } from '../src/core/terrain';
import { GridNavigator } from '../src/core/nav/gridNavigator';
import { bakeWalkGrid, populateColliders, terrainSoup } from '../src/core/nav/navWorld';

export function world(step: number) {
  const colliders = populateColliders(new ColliderGrid(), generateLayout(), groundY);
  const hf = getTerrain();
  return { soup: terrainSoup(hf, colliders, step), grid: new GridNavigator(bakeWalkGrid(hf, colliders)) };
}
