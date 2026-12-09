import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { GridNavigator } from '../src/core/nav/gridNavigator';
import type { WalkGrid } from '../src/core/nav/navWorld';

/** A grid from ASCII rows: '#' blocked, '.' walkable, a digit sets the ground height (metres). Cell 1 m, origin 0. */
function grid(rows: string[]): WalkGrid {
  const n = rows.length;
  const walk = new Uint8Array(n * n);
  const height = new Float32Array(n * n);
  rows.forEach((row, j) => [...row].forEach((c, i) => {
    walk[j * n + i] = c === '#' ? 0 : 1;
    height[j * n + i] = /\d/.test(c) ? Number(c) : 0;
  }));
  return { n, cell: 1, origin: 0, walk, height, radius: 0.5 };
}

const WALLED = [
  '..........',
  '..........',
  '..........',
  '#######...',
  '..........',
  '..........',
  '..........',
  '...#######',
  '..........',
  '..........',
];

describe('GridNavigator', () => {
  const nav = new GridNavigator(grid(WALLED), 0.9);

  it('goes round a wall through its gap', () => {
    const p = nav.findPath(1, 1, 1, 5)!;
    expect(p).not.toBeNull();
    expect(p.partial).toBe(false);
    // the straight line is blocked, so the route must pass the gap at x >= 7
    expect(Math.max(...p.points.map((q) => q.x))).toBeGreaterThanOrEqual(7);
    expect(p.length).toBeGreaterThan(Math.hypot(0, 4));
  });

  it('takes the straight line when nothing is in the way', () => {
    const p = nav.findPath(1, 1, 8, 1)!;
    expect(p.points).toHaveLength(1);
    expect(p.length).toBeCloseTo(7, 6);
  });

  it('string-pulls: a long way round is a few waypoints, not a staircase of cells', () => {
    const p = nav.findPath(0, 4, 9, 8)!;
    expect(p.points.length).toBeLessThanOrEqual(5);
  });

  it('every waypoint is walkable and each leg is clear', () => {
    const p = nav.findPath(0, 0, 9, 9)!;
    let px = 0;
    let pz = 0;
    for (const q of p.points) {
      expect(nav.isWalkable(q.x, q.z)).toBe(true);
      expect(nav.lineClear(px, pz, q.x, q.z)).toBe(true);
      px = q.x; pz = q.z;
    }
  });

  it('is deterministic', () => {
    const a = nav.findPath(0, 0, 9, 9)!;
    const b = new GridNavigator(grid(WALLED), 0.9).findPath(0, 0, 9, 9)!;
    expect(b.points).toEqual(a.points);
    expect(b.length).toBe(a.length);
  });

  it('snaps a start or goal inside a wall to the nearest open ground', () => {
    const p = nav.findPath(2, 3, 2, 6)!;
    expect(p).not.toBeNull();
    expect(nav.nearestWalkable(2, 3)).not.toBeNull();
    expect(nav.isWalkable(2, 3)).toBe(false);
  });

  it('refuses to climb a cliff and says the route is partial when the goal is cut off', () => {
    const cliff = new GridNavigator(grid([
      '.....',
      '.....',
      '55555',
      '.....',
      '.....',
    ]), 0.9);
    // a 5 m wall of height steps: the rise per metre is far over 0.9 on the way up
    const p = cliff.findPath(2, 0, 2, 4);
    expect(p === null || p.partial).toBe(true);
    expect(cliff.lineClear(2, 1, 2, 4)).toBe(false);
  });

  it('walks up a gentle ramp', () => {
    const ramp = new GridNavigator(grid(['0123456', '0123456', '0123456']), 1.2);
    const p = ramp.findPath(0, 1, 6, 1)!;
    expect(p.partial).toBe(false);
  });

  it('does not cut a blocked corner on a diagonal', () => {
    const g = new GridNavigator(grid([
      '..#',
      '...',
      '#..',
    ]), 0.9);
    expect(g.lineClear(1, 0, 0, 1)).toBe(true);
    expect(g.lineClear(0, 0, 1, 1)).toBe(true);
    expect(g.lineClear(1, 1, 2, 0)).toBe(false); // into the blocked cell
  });

  it('any route it returns is made only of walkable waypoints', () => {
    const rows = WALLED;
    const g = new GridNavigator(grid(rows), 0.9);
    fc.assert(fc.property(fc.integer({ min: 0, max: 9 }), fc.integer({ min: 0, max: 9 }), fc.integer({ min: 0, max: 9 }), fc.integer({ min: 0, max: 9 }), (a, b, c, d) => {
      const p = g.findPath(a, b, c, d);
      if (!p) return true;
      let px = a;
      let pz = b;
      for (const q of p.points) {
        if (!g.isWalkable(q.x, q.z)) return false;
        if (!g.lineClear(g.nearestWalkable(px, pz)!.x, g.nearestWalkable(px, pz)!.z, q.x, q.z)) return false;
        px = q.x; pz = q.z;
      }
      return true;
    }));
  });
});
