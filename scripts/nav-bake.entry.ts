// Bundled by scripts/bake-navmesh.mjs: the world's walkable surface and a hash of everything the navmesh depends on.
import { ColliderGrid } from '../src/core/colliders';
import { generateLayout } from '../src/core/map';
import { getTerrain, groundY } from '../src/core/terrain';
import { populateColliders, terrainSoup } from '../src/core/nav/navWorld';
import { navInputHash } from '../src/core/nav/navHash';

export function soupAndHash(step: number) {
  const colliders = populateColliders(new ColliderGrid(), generateLayout(), groundY);
  const soup = terrainSoup(getTerrain(), colliders, step);
  return { soup, hash: navInputHash(soup) };
}
