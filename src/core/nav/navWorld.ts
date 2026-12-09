import { ColliderGrid } from '../colliders';
import { inWorld, WORLD_HALF, type Layout } from '../map';
import type { Heightfield } from '../terrain';
import { standable, WALK } from '../terrain';

/**
 * Fills a collider grid the way the game does: every circle, building and landmark in the
 * layout, each with the ground height it stands on. `Game` and the navigation bake both call
 * this, so what blocks a walker is the same everywhere.
 */
export function populateColliders(grid: ColliderGrid, layout: Layout, groundY: (x: number, z: number) => number): ColliderGrid {
  for (const c of layout.circles) grid.addCircle(c, groundY(c.x, c.z));
  for (const b of layout.buildings) grid.addBox(b, groundY(b.x, b.z));
  for (const l of layout.landmarks) grid.addCircle({ x: l.x, z: l.z, r: l.r, h: l.height }, groundY(l.x, l.z));
  return grid;
}

export interface WalkGrid {
  /** Cells per side. */
  n: number;
  /** Metres per cell. */
  cell: number;
  /** World coordinate of cell (0, 0)'s centre on both axes. */
  origin: number;
  /** 1 = a walker of the baked radius can stand at the cell centre. */
  walk: Uint8Array;
  /** Ground height at each cell centre (for the climb test between cells). */
  height: Float32Array;
  /** Agent radius baked in, metres. */
  radius: number;
}

/**
 * The same bake as `bakeWalkGrid`, spread over frames: `step(ms)` does as much as fits in the
 * time given and says whether the grid is done. A phone starts the run without a stall, and the
 * game uses straight-line steering until `grid` is ready.
 */
export class WalkGridBaker {
  private j = 0;
  readonly n: number;
  private readonly walk: Uint8Array;
  private readonly height: Float32Array;
  grid: WalkGrid | null = null;

  constructor(private readonly hf: Heightfield, private readonly colliders: ColliderGrid, private readonly cell: number = NAV.cell, private readonly radius: number = NAV.radius) {
    this.n = Math.ceil((WORLD_HALF * 2) / cell) + 1;
    this.walk = new Uint8Array(this.n * this.n);
    this.height = new Float32Array(this.n * this.n);
  }

  get done(): boolean {
    return this.grid !== null;
  }

  /** Bake rows until `budgetMs` has passed (at least one row). Returns true once the grid is ready. */
  step(budgetMs: number, now: () => number = () => performance.now()): boolean {
    if (this.grid) return true;
    const t0 = now();
    const origin = -WORLD_HALF;
    do {
      const z = origin + this.j * this.cell;
      for (let i = 0; i < this.n; i++) {
        const x = origin + i * this.cell;
        const k = this.j * this.n + i;
        this.height[k] = this.hf.heightAt(x, z);
        this.walk[k] = inWorld(x, z, 1) && standable(this.hf, x, z, WALK.maxSlope) && !this.colliders.blocked(x, z, this.radius) ? 1 : 0;
      }
      this.j++;
    } while (this.j < this.n && now() - t0 < budgetMs);
    if (this.j >= this.n) this.grid = { n: this.n, cell: this.cell, origin, walk: this.walk, height: this.height, radius: this.radius };
    return this.grid !== null;
  }
}

export const NAV = {
  /** Metres per cell. Fine enough to pass between two rocks, coarse enough to bake in a blink. */
  cell: 1,
  /** Radius of the walker the grid is baked for (enemies run about 0.6 to 1.0; the tracker 1.0). */
  radius: 0.7,
} as const;

/**
 * Bakes the walkability grid: a cell is walkable when its centre is inside the world, on ground
 * a walker can stand on, and clear of every blocker by the agent radius. The step between two
 * neighbouring cells is checked later, by the navigator, against the same climb rule the game
 * uses (`WALK.maxSlope`).
 */
export function bakeWalkGrid(hf: Heightfield, colliders: ColliderGrid, cell: number = NAV.cell, radius: number = NAV.radius): WalkGrid {
  const n = Math.ceil((WORLD_HALF * 2) / cell) + 1;
  const origin = -WORLD_HALF;
  const walk = new Uint8Array(n * n);
  const height = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    const z = origin + j * cell;
    for (let i = 0; i < n; i++) {
      const x = origin + i * cell;
      const k = j * n + i;
      height[k] = hf.heightAt(x, z);
      walk[k] = inWorld(x, z, 1) && standable(hf, x, z, WALK.maxSlope) && !colliders.blocked(x, z, radius) ? 1 : 0;
    }
  }
  return { n, cell, origin, walk, height, radius };
}

export interface Soup {
  /** x, y, z per vertex. */
  positions: Float32Array;
  /** Counter-clockwise triangles seen from above. */
  indices: Uint32Array;
}

/**
 * The walkable surface as triangles, for a navmesh generator: the heightfield sampled every
 * `step` metres, with every triangle left out whose centre is inside a blocker or outside the
 * world. A hole in the surface is what tells the generator "nobody walks here".
 */
export function terrainSoup(hf: Heightfield, colliders: ColliderGrid, step = 1): Soup {
  const n = Math.floor((WORLD_HALF * 2) / step) + 1;
  const positions = new Float32Array(n * n * 3);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = -WORLD_HALF + i * step;
      const z = -WORLD_HALF + j * step;
      const k = (j * n + i) * 3;
      positions[k] = x; positions[k + 1] = hf.heightAt(x, z); positions[k + 2] = z;
    }
  }
  const idx: number[] = [];
  const open = (x: number, z: number): boolean => inWorld(x, z, 0.5) && !colliders.blocked(x, z, 0);
  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      const a = j * n + i;
      const b = a + 1;
      const c = a + n;
      const d = c + 1;
      const x = -WORLD_HALF + i * step;
      const z = -WORLD_HALF + j * step;
      // counter-clockwise seen from above (+y): a, c, b and b, c, d
      if (open(x + step * 0.33, z + step * 0.66)) idx.push(a, c, b);
      if (open(x + step * 0.66, z + step * 0.33)) idx.push(b, c, d);
    }
  }
  return { positions, indices: new Uint32Array(idx) };
}
