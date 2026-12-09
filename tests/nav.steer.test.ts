import { describe, expect, it } from 'vitest';
import { GridNavigator } from '../src/core/nav/gridNavigator';
import { NavBudget, NavSteer } from '../src/core/nav/navSteer';
import { WalkGridBaker, type WalkGrid } from '../src/core/nav/navWorld';
import { ColliderGrid } from '../src/core/colliders';
import { getTerrain } from '../src/core/terrain';

function grid(rows: string[]): WalkGrid {
  const n = rows.length;
  const walk = new Uint8Array(n * n);
  rows.forEach((row, j) => [...row].forEach((c, i) => { walk[j * n + i] = c === '#' ? 0 : 1; }));
  return { n, cell: 1, origin: 0, walk, height: new Float32Array(n * n), radius: 0.5 };
}

const ROWS = [
  '..........',
  '..........',
  '..........',
  '#######...',
  '..........',
  '..........',
];
const nav = new GridNavigator(grid([...ROWS, '..........', '..........', '..........', '..........']), 0.9);

describe('NavSteer', () => {
  it('aims straight at the goal in the open: movement there is unchanged', () => {
    const s = new NavSteer();
    const a = s.aim(0.016, nav, 1, 1, 8, 1, new NavBudget());
    expect(a).toEqual({ x: 8, z: 1, routed: false });
    expect(s.routing).toBe(false);
  });

  it('routes round a wall, reaching the goal by following its waypoints', () => {
    const s = new NavSteer({ repathEvery: 0.5 });
    const b = new NavBudget();
    let x = 1;
    let z = 1;
    let routed = 0;
    for (let i = 0; i < 600 && Math.hypot(x - 1, z - 5) > 0.6; i++) {
      b.refill();
      const a = s.aim(0.05, nav, x, z, 1, 5, b);
      if (a.routed) routed++;
      const d = Math.hypot(a.x - x, a.z - z) || 1;
      x += ((a.x - x) / d) * 0.25;
      z += ((a.z - z) / d) * 0.25;
      expect(nav.isWalkable(x, z)).toBe(true); // never inside the wall
    }
    expect(Math.hypot(x - 1, z - 5)).toBeLessThan(0.7);
    expect(routed).toBeGreaterThan(10);
  });

  it('spends no more path requests than the budget allows in a frame', () => {
    const budget = new NavBudget(2);
    const steers = Array.from({ length: 6 }, () => new NavSteer());
    steers.forEach((s) => s.aim(0.016, nav, 1, 1, 1, 5, budget));
    expect(steers.filter((s) => s.routing)).toHaveLength(2);
    budget.refill();
    steers.forEach((s) => s.aim(0.016, nav, 1, 1, 1, 5, budget));
    expect(steers.filter((s) => s.routing)).toHaveLength(4);
  });

  it('drops its route once the line to the goal is clear again', () => {
    const s = new NavSteer();
    const b = new NavBudget();
    s.aim(0.016, nav, 1, 1, 1, 5, b);
    expect(s.routing).toBe(true);
    const a = s.aim(0.016, nav, 8, 4, 8, 6, b);
    expect(a.routed).toBe(false);
    expect(s.routing).toBe(false);
  });
});

describe('WalkGridBaker', () => {
  it('bakes the same grid as one go, in slices that respect the time budget', () => {
    const hf = getTerrain();
    const cg = new ColliderGrid();
    const sliced = new WalkGridBaker(hf, cg);
    let calls = 0;
    // a fake clock that advances 1 ms per row so each call does about 4 rows
    let t = 0;
    while (!sliced.step(4, () => (t += 1))) calls++;
    expect(calls).toBeGreaterThan(10);
    expect(sliced.grid!.n).toBe(sliced.n);
    const whole = new WalkGridBaker(hf, cg);
    whole.step(1e9, () => 0);
    expect(Array.from(sliced.grid!.walk)).toEqual(Array.from(whole.grid!.walk));
  });
});
