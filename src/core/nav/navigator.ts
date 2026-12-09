/**
 * Navigation: how a walker finds its way around cliffs, buildings and rocks.
 *
 * `Navigator` is the one interface the game talks to. Two implementations sit behind it:
 * `GridNavigator` (A* over a baked walkability grid, always available, no downloads) and a
 * navmesh navigator (loaded lazily, see `navmeshNavigator.ts`). If the navmesh is not there, is
 * too slow to load or fails, the game keeps the grid navigator and nothing else changes.
 *
 * Pure TypeScript. Paths are deterministic for the same world, start and goal.
 */
export interface NavPoint {
  x: number;
  z: number;
}

export interface NavPath {
  /** Waypoints from just after the start to the goal (the start itself is not repeated). */
  points: NavPoint[];
  /** Length of the whole route in metres. */
  length: number;
  /** True when the goal could not be reached and the path ends at the nearest reachable point. */
  partial: boolean;
}

export interface FindPathOptions {
  /** Give up after expanding this many nodes (keeps a frame cheap). Default 6000. */
  maxNodes?: number;
}

export interface Navigator {
  readonly kind: 'grid' | 'navmesh';
  /** A route from (fx, fz) to (tx, tz), or null if there is none. Start and goal are snapped to walkable ground. */
  findPath(fx: number, fz: number, tx: number, tz: number, opts?: FindPathOptions): NavPath | null;
  /** Can a walker stand here? */
  isWalkable(x: number, z: number): boolean;
  /** The nearest walkable point within `radius` metres, or null. */
  nearestWalkable(x: number, z: number, radius?: number): NavPoint | null;
  /** Can a walker go in a straight line between two points without leaving walkable ground? */
  lineClear(fx: number, fz: number, tx: number, tz: number): boolean;
}

/** Total length of a polyline that starts at (fx, fz). */
export function pathLength(fx: number, fz: number, pts: readonly NavPoint[]): number {
  let len = 0;
  let px = fx;
  let pz = fz;
  for (const p of pts) { len += Math.hypot(p.x - px, p.z - pz); px = p.x; pz = p.z; }
  return len;
}
