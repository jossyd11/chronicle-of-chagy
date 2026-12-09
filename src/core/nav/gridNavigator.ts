import { WALK } from '../terrain/terrainConfig';
import type { FindPathOptions, NavPath, NavPoint, Navigator } from './navigator';
import { pathLength } from './navigator';
import type { WalkGrid } from './navWorld';

const SQRT2 = Math.SQRT2;
const STEPS: readonly (readonly [number, number])[] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

/**
 * A* over the baked walkability grid (8 neighbours, no corner cutting, the game's own climb
 * rule), then string-pulled so a route is a handful of waypoints rather than a staircase of cells.
 * It allocates its working arrays once and reuses them, so a query costs only the nodes it visits.
 */
export class GridNavigator implements Navigator {
  readonly kind = 'grid' as const;
  private readonly g: Float32Array;
  private readonly came: Int32Array;
  private readonly stamp: Uint32Array;
  private readonly heap: Int32Array;
  private readonly heapPos: Int32Array;
  private readonly f: Float32Array;
  private heapSize = 0;
  private run = 0;

  constructor(readonly grid: WalkGrid, private readonly maxSlope: number = WALK.maxSlope) {
    const n2 = grid.n * grid.n;
    this.g = new Float32Array(n2);
    this.f = new Float32Array(n2);
    this.came = new Int32Array(n2);
    this.stamp = new Uint32Array(n2);
    this.heap = new Int32Array(n2);
    this.heapPos = new Int32Array(n2);
  }

  // ---- cells ----

  private cellOf(v: number): number {
    return Math.round((v - this.grid.origin) / this.grid.cell);
  }

  private inGrid(i: number, j: number): boolean {
    return i >= 0 && j >= 0 && i < this.grid.n && j < this.grid.n;
  }

  private cellWalkable(i: number, j: number): boolean {
    return this.inGrid(i, j) && this.grid.walk[j * this.grid.n + i] === 1;
  }

  isWalkable(x: number, z: number): boolean {
    return this.cellWalkable(this.cellOf(x), this.cellOf(z));
  }

  /** Can a walker step from cell a to the neighbour at (di, dj)? Climb rule and no cutting a corner. */
  private canStep(i: number, j: number, di: number, dj: number): boolean {
    const ni = i + di;
    const nj = j + dj;
    if (!this.cellWalkable(ni, nj)) return false;
    if (di !== 0 && dj !== 0 && (!this.cellWalkable(i + di, j) || !this.cellWalkable(i, j + dj))) return false;
    const n = this.grid.n;
    const rise = this.grid.height[nj * n + ni] - this.grid.height[j * n + i];
    const run = this.grid.cell * (di !== 0 && dj !== 0 ? SQRT2 : 1);
    return rise <= 0 || rise / run <= this.maxSlope;
  }

  nearestWalkable(x: number, z: number, radius = 8): NavPoint | null {
    const ci = this.cellOf(x);
    const cj = this.cellOf(z);
    if (this.cellWalkable(ci, cj)) return { x, z };
    const r = Math.ceil(radius / this.grid.cell);
    let best: NavPoint | null = null;
    let bd = Infinity;
    for (let dj = -r; dj <= r; dj++) {
      for (let di = -r; di <= r; di++) {
        if (!this.cellWalkable(ci + di, cj + dj)) continue;
        const d = di * di + dj * dj;
        if (d < bd) { bd = d; best = { x: this.grid.origin + (ci + di) * this.grid.cell, z: this.grid.origin + (cj + dj) * this.grid.cell }; }
      }
    }
    return best;
  }

  lineClear(fx: number, fz: number, tx: number, tz: number): boolean {
    const dx = tx - fx;
    const dz = tz - fz;
    const d = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.ceil(d / (this.grid.cell * 0.25)));
    let pi = this.cellOf(fx);
    let pj = this.cellOf(fz);
    if (!this.cellWalkable(pi, pj)) return false;
    for (let s = 1; s <= steps; s++) {
      const i = this.cellOf(fx + (dx * s) / steps);
      const j = this.cellOf(fz + (dz * s) / steps);
      if (i === pi && j === pj) continue;
      if (!this.cellWalkable(i, j)) return false;
      // a diagonal hop must not clip a blocked corner
      if (i !== pi && j !== pj && (!this.cellWalkable(i, pj) || !this.cellWalkable(pi, j))) return false;
      const n = this.grid.n;
      const rise = this.grid.height[j * n + i] - this.grid.height[pj * n + pi];
      const run = this.grid.cell * Math.hypot(i - pi, j - pj);
      if (rise > 0 && rise / run > this.maxSlope) return false;
      pi = i;
      pj = j;
    }
    return true;
  }

  // ---- A* ----

  findPath(fx: number, fz: number, tx: number, tz: number, opts: FindPathOptions = {}): NavPath | null {
    const start = this.nearestWalkable(fx, fz);
    const goal = this.nearestWalkable(tx, tz);
    if (!start || !goal) return null;
    const n = this.grid.n;
    const si = this.cellOf(start.x);
    const sj = this.cellOf(start.z);
    const gi = this.cellOf(goal.x);
    const gj = this.cellOf(goal.z);
    const s = sj * n + si;
    const gk = gj * n + gi;
    if (this.lineClear(start.x, start.z, goal.x, goal.z)) {
      const pts = [{ x: tx, z: tz }];
      if (!this.isWalkable(tx, tz)) pts[0] = { x: goal.x, z: goal.z };
      return { points: pts, length: pathLength(fx, fz, pts), partial: false };
    }
    this.run++;
    const budget = opts.maxNodes ?? 6000;
    this.heapSize = 0;
    this.g[s] = 0;
    this.f[s] = this.h(si, sj, gi, gj);
    this.stamp[s] = this.run;
    this.came[s] = -1;
    this.push(s);
    let expanded = 0;
    let bestK = s;
    let bestH = this.f[s];
    let found = false;
    while (this.heapSize > 0 && expanded < budget) {
      const k = this.pop();
      if (k === gk) { found = true; break; }
      expanded++;
      const i = k % n;
      const j = (k - i) / n;
      const hk = this.h(i, j, gi, gj);
      if (hk < bestH) { bestH = hk; bestK = k; }
      for (const [di, dj] of STEPS) {
        if (!this.canStep(i, j, di, dj)) continue;
        const nk = (j + dj) * n + (i + di);
        const step = di !== 0 && dj !== 0 ? SQRT2 : 1;
        const ng = this.g[k] + step;
        if (this.stamp[nk] === this.run && ng >= this.g[nk]) continue;
        const known = this.stamp[nk] === this.run && this.heapPos[nk] >= 0;
        this.stamp[nk] = this.run;
        this.g[nk] = ng;
        this.came[nk] = k;
        this.f[nk] = ng + this.h(i + di, j + dj, gi, gj);
        if (known) this.decrease(nk);
        else this.push(nk);
      }
    }
    const endK = found ? gk : bestK;
    if (!found && endK === s) return null;
    const cells: NavPoint[] = [];
    for (let k = endK; k !== -1 && k !== s; k = this.came[k]) {
      cells.push({ x: this.grid.origin + (k % n) * this.grid.cell, z: this.grid.origin + Math.floor(k / n) * this.grid.cell });
    }
    cells.reverse();
    const smooth = this.pull(start, cells);
    if (found && this.isWalkable(tx, tz)) smooth[smooth.length - 1] = { x: tx, z: tz };
    return { points: smooth, length: pathLength(fx, fz, smooth), partial: !found };
  }

  /** String pulling: from each anchor, jump to the farthest waypoint still in a clear straight line. */
  private pull(start: NavPoint, cells: NavPoint[]): NavPoint[] {
    if (cells.length <= 1) return cells;
    const out: NavPoint[] = [];
    let anchor = start;
    let i = 0;
    while (i < cells.length) {
      let far = i;
      for (let k = cells.length - 1; k > i; k--) {
        if (this.lineClear(anchor.x, anchor.z, cells[k].x, cells[k].z)) { far = k; break; }
      }
      out.push(cells[far]);
      anchor = cells[far];
      i = far + 1;
    }
    return out;
  }

  private h(i: number, j: number, gi: number, gj: number): number {
    const dx = Math.abs(i - gi);
    const dj = Math.abs(j - gj);
    return (dx + dj + (SQRT2 - 2) * Math.min(dx, dj)) * this.grid.cell;
  }

  // ---- binary heap keyed by f, ties by index (so equal routes always resolve the same way) ----

  private less(a: number, b: number): boolean {
    const d = this.f[a] - this.f[b];
    return d < 0 || (d === 0 && a < b);
  }

  private push(k: number): void {
    let p = this.heapSize++;
    this.heap[p] = k;
    this.heapPos[k] = p;
    this.up(p);
  }

  private decrease(k: number): void {
    this.up(this.heapPos[k]);
  }

  private pop(): number {
    const top = this.heap[0];
    this.heapPos[top] = -1;
    const last = this.heap[--this.heapSize];
    if (this.heapSize > 0) { this.heap[0] = last; this.heapPos[last] = 0; this.down(0); }
    return top;
  }

  private up(p: number): void {
    const k = this.heap[p];
    while (p > 0) {
      const q = (p - 1) >> 1;
      const qk = this.heap[q];
      if (!this.less(k, qk)) break;
      this.heap[p] = qk; this.heapPos[qk] = p;
      p = q;
    }
    this.heap[p] = k; this.heapPos[k] = p;
  }

  private down(p: number): void {
    const k = this.heap[p];
    const size = this.heapSize;
    for (;;) {
      let c = 2 * p + 1;
      if (c >= size) break;
      if (c + 1 < size && this.less(this.heap[c + 1], this.heap[c])) c++;
      if (!this.less(this.heap[c], k)) break;
      this.heap[p] = this.heap[c]; this.heapPos[this.heap[p]] = p;
      p = c;
    }
    this.heap[p] = k; this.heapPos[k] = p;
  }
}
