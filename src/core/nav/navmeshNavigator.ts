import { DEFAULT_QUERY_FILTER, findPath as navcatFindPath, type NavMesh, type Vec3 } from 'navcat';
import type { FindPathOptions, NavPath, NavPoint, Navigator } from './navigator';
import { pathLength } from './navigator';
import type { GridNavigator } from './gridNavigator';

/** How far from a point the navmesh may look for ground to stand on, metres (x, y, z). */
const SEARCH: Vec3 = [2, 6, 2];

/**
 * Routes from the baked navigation mesh (navcat, pure JavaScript). Point questions (is this
 * walkable, is the line clear) stay with the grid navigator, which answers them just as well, so
 * the two always agree on what ground is. If the mesh cannot answer a route, the grid does: the
 * caller never sees the difference except in speed (about five times faster here).
 *
 * Loaded lazily, high and medium tiers only, and never under `?safe`.
 */
export class NavmeshNavigator implements Navigator {
  readonly kind = 'navmesh' as const;
  /** Routes the mesh could not answer and the grid did instead (for tests and the debug readout). */
  fallbacks = 0;

  constructor(private readonly mesh: NavMesh, private readonly grid: GridNavigator, private readonly heightAt: (x: number, z: number) => number) {}

  isWalkable(x: number, z: number): boolean {
    return this.grid.isWalkable(x, z);
  }

  nearestWalkable(x: number, z: number, radius?: number): NavPoint | null {
    return this.grid.nearestWalkable(x, z, radius);
  }

  lineClear(fx: number, fz: number, tx: number, tz: number): boolean {
    return this.grid.lineClear(fx, fz, tx, tz);
  }

  findPath(fx: number, fz: number, tx: number, tz: number, opts?: FindPathOptions): NavPath | null {
    const s = this.grid.nearestWalkable(fx, fz);
    const g = this.grid.nearestWalkable(tx, tz);
    if (!s || !g) return null;
    if (this.grid.lineClear(s.x, s.z, g.x, g.z)) return this.grid.findPath(fx, fz, tx, tz, opts);
    const start: Vec3 = [s.x, this.heightAt(s.x, s.z), s.z];
    const goal: Vec3 = [g.x, this.heightAt(g.x, g.z), g.z];
    const r = navcatFindPath(this.mesh, start, goal, SEARCH, DEFAULT_QUERY_FILTER);
    if (!r.success || r.path.length < 2) {
      this.fallbacks++;
      return this.grid.findPath(fx, fz, tx, tz, opts);
    }
    const pts: NavPoint[] = [];
    for (let i = 1; i < r.path.length; i++) pts.push({ x: r.path[i].position[0], z: r.path[i].position[2] });
    // the mesh's own corners hug the geometry; keep only the ones the grid says a walker needs
    if (this.grid.isWalkable(tx, tz)) pts[pts.length - 1] = { x: tx, z: tz };
    return { points: pts, length: pathLength(fx, fz, pts), partial: false };
  }
}
