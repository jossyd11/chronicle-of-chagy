import type { BoxDef, Circle } from './map';
import { WORLD_HALF } from './map';

interface Item {
  kind: 0 | 1; // 0 circle, 1 box
  x: number;
  z: number;
  a: number; // radius, or half width
  b: number; // half depth (boxes)
  /** World height of its top: shots above it pass over (Infinity: blocks at any height). */
  top: number;
}

const EPS = 1e-6;

/**
 * Spatial hash of the world's round and box-shaped blockers. Collision and line-of-fire queries
 * only look at the few cells they touch, so a 260 m map with hundreds of props stays cheap.
 * Spires, which shatter and mend, live in the small `dynamic` list instead.
 */
export class ColliderGrid {
  readonly dynamic: Circle[] = [];
  private readonly cells = new Map<number, Item[]>();
  private readonly n: number;
  private readonly seen = new Set<Item>();
  /** Scratch for the ray queries (never nested), so a ray allocates nothing. */
  private readonly raySeen = new Set<Item>();

  constructor(private readonly cell = 16, private readonly half = WORLD_HALF + 24) {
    this.n = Math.ceil((half * 2) / cell) + 1;
  }

  private idx(cx: number, cz: number): number {
    return cx + cz * this.n;
  }

  private cellOf(v: number): number {
    return Math.floor((v + this.half) / this.cell);
  }

  private insert(item: Item, x0: number, x1: number, z0: number, z1: number): void {
    const cx0 = Math.max(0, this.cellOf(x0));
    const cx1 = Math.min(this.n - 1, this.cellOf(x1));
    const cz0 = Math.max(0, this.cellOf(z0));
    const cz1 = Math.min(this.n - 1, this.cellOf(z1));
    for (let cz = cz0; cz <= cz1; cz++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const k = this.idx(cx, cz);
        const list = this.cells.get(k);
        if (list) list.push(item);
        else this.cells.set(k, [item]);
      }
    }
  }

  /** `base` is the ground height it stands on; its top is `base + c.h` (no `h`: infinitely tall). */
  addCircle(c: Circle, base = 0): void {
    this.insert({ kind: 0, x: c.x, z: c.z, a: c.r, b: c.r, top: c.h !== undefined ? base + c.h : Infinity }, c.x - c.r, c.x + c.r, c.z - c.r, c.z + c.r);
  }

  addBox(b: BoxDef, base = 0): void {
    this.insert({ kind: 1, x: b.x, z: b.z, a: b.hw, b: b.hd, top: base + b.h }, b.x - b.hw, b.x + b.hw, b.z - b.hd, b.z + b.hd);
  }

  clear(): void {
    this.cells.clear();
    this.dynamic.length = 0;
  }

  /** Items whose cells touch the square around (x, z). */
  private near(x: number, z: number, r: number): Item[] {
    this.seen.clear();
    const out: Item[] = [];
    const cx0 = Math.max(0, this.cellOf(x - r));
    const cx1 = Math.min(this.n - 1, this.cellOf(x + r));
    const cz0 = Math.max(0, this.cellOf(z - r));
    const cz1 = Math.min(this.n - 1, this.cellOf(z + r));
    for (let cz = cz0; cz <= cz1; cz++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const list = this.cells.get(this.idx(cx, cz));
        if (!list) continue;
        for (const it of list) {
          if (!this.seen.has(it)) { this.seen.add(it); out.push(it); }
        }
      }
    }
    return out;
  }

  /** Push a moving circle out of everything it overlaps. Returns true if it was pushed. */
  resolve(o: { x: number; z: number }, r: number): boolean {
    let hit = false;
    for (let pass = 0; pass < 3; pass++) {
      let moved = false;
      for (const it of this.near(o.x, o.z, r + 1)) {
        if (it.kind === 0) {
          const dx = o.x - it.x;
          const dz = o.z - it.z;
          const d = Math.hypot(dx, dz);
          const min = it.a + r;
          if (d < min) {
            if (d > EPS) { o.x = it.x + (dx / d) * min; o.z = it.z + (dz / d) * min; }
            else o.x = it.x + min;
            moved = true;
          }
        } else {
          const qx = Math.max(it.x - it.a, Math.min(o.x, it.x + it.a));
          const qz = Math.max(it.z - it.b, Math.min(o.z, it.z + it.b));
          const dx = o.x - qx;
          const dz = o.z - qz;
          const d = Math.hypot(dx, dz);
          if (d < r) {
            if (d > EPS) { o.x = qx + (dx / d) * r; o.z = qz + (dz / d) * r; }
            else {
              // centre inside the box: leave by the nearest face
              const px = it.a - Math.abs(o.x - it.x);
              const pz = it.b - Math.abs(o.z - it.z);
              if (px < pz) o.x = it.x + Math.sign(o.x - it.x || 1) * (it.a + r);
              else o.z = it.z + Math.sign(o.z - it.z || 1) * (it.b + r);
            }
            moved = true;
          }
        }
      }
      for (const c of this.dynamic) {
        const dx = o.x - c.x;
        const dz = o.z - c.z;
        const d = Math.hypot(dx, dz);
        const min = c.r + r;
        if (d < min && d > EPS) { o.x = c.x + (dx / d) * min; o.z = c.z + (dz / d) * min; moved = true; }
      }
      if (!moved) break;
      hit = true;
    }
    return hit;
  }

  /** Is a point (with a radius) inside any blocker? */
  blocked(x: number, z: number, r = 0): boolean {
    for (const it of this.near(x, z, r + 1)) {
      if (it.kind === 0) { if (Math.hypot(x - it.x, z - it.z) < it.a + r) return true; }
      else {
        const qx = Math.max(it.x - it.a, Math.min(x, it.x + it.a));
        const qz = Math.max(it.z - it.b, Math.min(z, it.z + it.b));
        if (Math.hypot(x - qx, z - qz) < r + EPS && (r > 0 || (Math.abs(x - it.x) <= it.a && Math.abs(z - it.z) <= it.b))) return true;
      }
    }
    for (const c of this.dynamic) if (Math.hypot(x - c.x, z - c.z) < c.r + r) return true;
    return false;
  }

  /**
   * Is a point at world height `y` inside a blocker? Like `blocked`, but a shot flying above a
   * rock, a tree or a roof is clear of it. Spires (`dynamic`) count at any height.
   */
  blockedAt(x: number, y: number, z: number, r = 0): boolean {
    for (const it of this.near(x, z, r + 1)) {
      if (y > it.top) continue;
      if (it.kind === 0) { if (Math.hypot(x - it.x, z - it.z) < it.a + r) return true; }
      else {
        const qx = Math.max(it.x - it.a, Math.min(x, it.x + it.a));
        const qz = Math.max(it.z - it.b, Math.min(z, it.z + it.b));
        if (Math.hypot(x - qx, z - qz) < r + EPS && (r > 0 || (Math.abs(x - it.x) <= it.a && Math.abs(z - it.z) <= it.b))) return true;
      }
    }
    for (const c of this.dynamic) if (Math.hypot(x - c.x, z - c.z) < c.r + r) return true;
    return false;
  }

  /**
   * Horizontal distance along a 3D shot to the first static blocker it meets, or null. The shot
   * leaves (ox, oy, oz) along (dx, dz) (unit, horizontal) and rises `slope` metres per metre. A
   * blocker is hit where the shot is inside its footprint and below its top: a shot can clear a
   * rock, pass over a roof, or come down onto one. Spires are tested by the caller. Circles under
   * `minR` are skipped (the camera only steers round big blockers; boxes always count).
   */
  rayHit3d(ox: number, oy: number, oz: number, dx: number, dz: number, slope: number, maxLen: number, minR = 0): number | null {
    let best: number | null = null;
    const step = this.cell * 0.5;
    const seen = this.raySeen;
    seen.clear();
    for (let d = 0; d <= maxLen + step; d += step) {
      const x = ox + dx * Math.min(d, maxLen);
      const z = oz + dz * Math.min(d, maxLen);
      const cx = this.cellOf(x);
      const cz = this.cellOf(z);
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const gx = cx + i;
          const gz = cz + j;
          if (gx < 0 || gz < 0 || gx >= this.n || gz >= this.n) continue;
          const list = this.cells.get(this.idx(gx, gz));
          if (!list) continue;
          for (const it of list) {
            if (seen.has(it)) continue;
            seen.add(it);
            if (it.kind === 0 && it.a < minR) continue;
            const span = it.kind === 0 ? rayCircleSpan(ox, oz, dx, dz, it.x, it.z, it.a) : rayBoxSpan(ox, oz, dx, dz, it);
            if (!span) continue;
            const t0 = Math.max(0, span[0]);
            const t1 = Math.min(maxLen, span[1]);
            if (t0 > t1) continue;
            const y0 = oy + slope * t0;
            let t: number | null = null;
            if (y0 <= it.top) t = t0;
            else if (slope < 0) {
              // above it on entry: does it come down onto it before leaving the footprint?
              const tc = t0 + (y0 - it.top) / -slope;
              if (tc <= t1) t = tc;
            }
            if (t !== null && (best === null || t < best)) best = t;
          }
        }
      }
      if (best !== null && best <= d - step) break;
    }
    return best;
  }

  /** Distance along a ray to the first static blocker, or null. Spires are tested by the caller. */
  rayHit(ox: number, oz: number, dx: number, dz: number, maxLen: number): number | null {
    let best: number | null = null;
    const step = this.cell * 0.5;
    const seen = this.raySeen;
    seen.clear();
    for (let d = 0; d <= maxLen + step; d += step) {
      const x = ox + dx * Math.min(d, maxLen);
      const z = oz + dz * Math.min(d, maxLen);
      const cx = this.cellOf(x);
      const cz = this.cellOf(z);
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const gx = cx + i;
          const gz = cz + j;
          if (gx < 0 || gz < 0 || gx >= this.n || gz >= this.n) continue;
          const list = this.cells.get(this.idx(gx, gz));
          if (!list) continue;
          for (const it of list) {
            if (seen.has(it)) continue;
            seen.add(it);
            const t = it.kind === 0 ? rayCircleT(ox, oz, dx, dz, it.x, it.z, it.a) : rayBoxT(ox, oz, dx, dz, it);
            if (t !== null && t <= maxLen && (best === null || t < best)) best = t;
          }
        }
      }
      if (best !== null && best <= d - step) break;
    }
    return best;
  }
}

function rayCircleT(ox: number, oz: number, dx: number, dz: number, cx: number, cz: number, r: number): number | null {
  const fx = ox - cx;
  const fz = oz - cz;
  const b = fx * dx + fz * dz;
  const c = fx * fx + fz * fz - r * r;
  const disc = b * b - c;
  if (disc < 0) return null;
  const s = Math.sqrt(disc);
  const t = -b - s;
  if (t >= 0) return t;
  return c < 0 ? 0 : null;
}

function rayBoxT(ox: number, oz: number, dx: number, dz: number, it: Item): number | null {
  let tmin = 0;
  let tmax = Infinity;
  for (const [o, d, c, h] of [[ox, dx, it.x, it.a], [oz, dz, it.z, it.b]] as const) {
    if (Math.abs(d) < EPS) {
      if (o < c - h || o > c + h) return null;
    } else {
      let t1 = (c - h - o) / d;
      let t2 = (c + h - o) / d;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return null;
    }
  }
  return tmin;
}

/** Entry and exit distance of a 2D ray through a circle, or null if it misses. */
function rayCircleSpan(ox: number, oz: number, dx: number, dz: number, cx: number, cz: number, r: number): [number, number] | null {
  const fx = ox - cx;
  const fz = oz - cz;
  const b = fx * dx + fz * dz;
  const c = fx * fx + fz * fz - r * r;
  const disc = b * b - c;
  if (disc < 0) return null;
  const sq = Math.sqrt(disc);
  const t1 = -b + sq;
  if (t1 < 0) return null;
  return [-b - sq, t1];
}

/** Entry and exit distance of a 2D ray through a box (slab method), or null if it misses. */
function rayBoxSpan(ox: number, oz: number, dx: number, dz: number, it: Item): [number, number] | null {
  let tmin = -Infinity;
  let tmax = Infinity;
  for (const [o, d, c, h] of [[ox, dx, it.x, it.a], [oz, dz, it.z, it.b]] as const) {
    if (Math.abs(d) < EPS) {
      if (o < c - h || o > c + h) return null;
    } else {
      let t1 = (c - h - o) / d;
      let t2 = (c + h - o) / d;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return null;
    }
  }
  if (tmax < 0) return null;
  return [tmin, tmax];
}
