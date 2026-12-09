import { beforeAll, describe, expect, it } from 'vitest';
import { ColliderGrid } from '../src/core/colliders';
import { GridNavigator } from '../src/core/nav/gridNavigator';
import { bakeWalkGrid, populateColliders } from '../src/core/nav/navWorld';
import { generateLayout, START, WORLD_HALF } from '../src/core/map';
import { getTerrain, groundY, reachable } from '../src/core/terrain';

describe('navigation over the real world', () => {
  let nav: GridNavigator;
  let colliders: ColliderGrid;
  beforeAll(() => {
    colliders = populateColliders(new ColliderGrid(), generateLayout(), groundY);
    nav = new GridNavigator(bakeWalkGrid(getTerrain(), colliders));
  });

  it('bakes a grid that covers the world and leaves most of it walkable', () => {
    const g = nav.grid;
    expect(g.n).toBeGreaterThan(WORLD_HALF * 2);
    const walkable = g.walk.reduce((a, b) => a + b, 0) / g.walk.length;
    expect(walkable).toBeGreaterThan(0.5);
    expect(walkable).toBeLessThan(0.999);
  });

  it('the start is walkable', () => {
    expect(nav.isWalkable(START.x, START.z)).toBe(true);
  });

  it('finds a route from the start to far corners of the world, and every leg is clear', () => {
    for (const [x, z] of [[-100, -100], [100, -100], [-100, 80], [90, 60], [0, -60]] as const) {
      const goal = nav.nearestWalkable(x, z, 12);
      if (!goal) continue;
      const p = nav.findPath(START.x, START.z, goal.x, goal.z, { maxNodes: 40000 });
      expect(p, `route to ${x},${z}`).not.toBeNull();
      let px = START.x;
      let pz = START.z;
      for (const q of p!.points) {
        expect(nav.lineClear(px, pz, q.x, q.z)).toBe(true);
        px = q.x; pz = q.z;
      }
      expect(p!.length).toBeGreaterThanOrEqual(Math.hypot(goal.x - START.x, goal.z - START.z) - 1e-6);
    }
  });

  it('agrees with the terrain flood fill: where it finds a full route, the flood fill reaches too', () => {
    const hf = getTerrain();
    const seen = reachable(hf, START.x, START.z);
    let checked = 0;
    for (let x = -120; x <= 120; x += 30) {
      for (let z = -120; z <= 120; z += 30) {
        if (!nav.isWalkable(x, z)) continue;
        const p = nav.findPath(START.x, START.z, x, z, { maxNodes: 40000 });
        if (!p || p.partial) continue;
        const i = Math.round((x + hf.half) / hf.cell);
        const j = Math.round((z + hf.half) / hf.cell);
        expect(seen[j * hf.n + i], `flood fill at ${x},${z}`).toBe(1);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(20);
  });

  it('a route round a building is longer than the straight line and never enters a blocker', () => {
    const b = generateLayout().buildings[0];
    const a = nav.nearestWalkable(b.x - b.hw - 6, b.z, 6)!;
    const c = nav.nearestWalkable(b.x + b.hw + 6, b.z, 6)!;
    const p = nav.findPath(a.x, a.z, c.x, c.z, { maxNodes: 20000 })!;
    expect(p).not.toBeNull();
    expect(p.length).toBeGreaterThan(Math.hypot(c.x - a.x, c.z - a.z));
    for (const q of p.points) expect(colliders.blocked(q.x, q.z, 0.1)).toBe(false);
  });

  it('a query stays cheap: a cross-world route expands a bounded number of nodes', () => {
    const t0 = performance.now();
    for (let i = 0; i < 20; i++) nav.findPath(-110, -110, 110, 90, { maxNodes: 40000 });
    expect((performance.now() - t0) / 20).toBeLessThan(60);
  });
});
