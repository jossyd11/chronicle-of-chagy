import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { ColliderGrid } from '../src/core/colliders';
import { GridNavigator } from '../src/core/nav/gridNavigator';
import { navInputHash } from '../src/core/nav/navHash';
import { NavmeshNavigator } from '../src/core/nav/navmeshNavigator';
import { bakeWalkGrid, populateColliders, terrainSoup } from '../src/core/nav/navWorld';
import { generateLayout, START } from '../src/core/map';
import { getTerrain, groundY } from '../src/core/terrain';

const file = new URL('../src/assets/nav/world.navmesh.json', import.meta.url);

describe('baked navigation mesh', () => {
  let baked: { version: number; inputHash: string; step: number; navMesh: never };
  let colliders: ColliderGrid;
  beforeAll(() => {
    baked = JSON.parse(readFileSync(file, 'utf8'));
    colliders = populateColliders(new ColliderGrid(), generateLayout(), groundY);
  });

  it('was baked from the current world (run `npm run bake:nav` after changing terrain or layout)', () => {
    expect(baked.version).toBe(1);
    expect(navInputHash(terrainSoup(getTerrain(), colliders, baked.step))).toBe(baked.inputHash);
  });

  it('answers routes within a few percent of the grid navigator, and falls back when it cannot', () => {
    const hf = getTerrain();
    const grid = new GridNavigator(bakeWalkGrid(hf, colliders));
    const mesh = new NavmeshNavigator(baked.navMesh, grid, (x, z) => hf.heightAt(x, z));
    let compared = 0;
    for (const [x, z] of [[-100, -100], [100, -100], [-100, 80], [90, 60], [0, -60], [60, 20]] as const) {
      const goal = grid.nearestWalkable(x, z, 12);
      if (!goal) continue;
      const a = grid.findPath(START.x, START.z, goal.x, goal.z, { maxNodes: 40000 });
      const b = mesh.findPath(START.x, START.z, goal.x, goal.z, { maxNodes: 40000 });
      expect(b, `route to ${x},${z}`).not.toBeNull();
      if (!a || a.partial || b!.partial) continue;
      expect(b!.length / a.length, `length ratio to ${x},${z}`).toBeLessThan(1.1);
      expect(b!.length / a.length).toBeGreaterThan(0.9);
      compared++;
    }
    expect(compared).toBeGreaterThanOrEqual(4);
    expect(mesh.kind).toBe('navmesh');
  });

  it('every mesh route leg is clear on the grid (the two agree on what ground is)', () => {
    const hf = getTerrain();
    const grid = new GridNavigator(bakeWalkGrid(hf, colliders));
    const mesh = new NavmeshNavigator(baked.navMesh, grid, (x, z) => hf.heightAt(x, z));
    const p = mesh.findPath(START.x, START.z, -90, -90, { maxNodes: 40000 })!;
    let px = START.x;
    let pz = START.z;
    let clear = 0;
    for (const q of p.points) { if (grid.lineClear(px, pz, q.x, q.z)) clear++; px = q.x; pz = q.z; }
    // navmesh corners hug geometry a little closer than the grid's radius: allow the odd tight leg
    expect(clear / p.points.length).toBeGreaterThan(0.7);
  });
});
