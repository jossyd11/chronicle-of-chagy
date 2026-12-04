import { clamp, lerp, smoothstep, type Vec2 } from '../math';
import { Heightfield, type Summit, type TerrainPatch, type TrailPath } from './heightfield';
import { fbm, ridged, valueNoise } from './noise';
import { MESA_TERRAIN, MOUNTAINS, TERRAIN_CELL, TERRAIN_HALF, WATER, type MountainDef } from './terrainConfig';
import { stampPath } from './stamp';

/**
 * Bakes the heightfield from `terrainConfig.ts` (design.md section 1). Deterministic: no
 * randomness except seeded noise (G5). Runs once at load (P2).
 */
export function buildTerrain(): Heightfield {
  const cell = TERRAIN_CELL;
  const half = TERRAIN_HALF;
  const n = Math.round((half * 2) / cell) + 1;
  const data = new Float32Array(n * n);
  const patches: TerrainPatch[] = [];
  const summits: Summit[] = [];
  const trails: TrailPath[] = [];
  const grid = { data, n, cell, half };
  const trailMask = new Float32Array(n * n);

  for (const m of MOUNTAINS) {
    const patch = mountainPatch(m);
    patches.push(patch);
    bakeMountain(grid, m, patch);
    const summitY = m.height * 0.97;
    const trail = traceTrail(grid, m, summitY);
    stampPath(grid, trail.points, m.trail.halfWidth, 2.6, 'set', patch, 0, trailMask);
    trails.push({ id: m.id, points: trail.points });
    flattenDisc(grid, m.x, m.z, m.summitR, summitY, 2.4, patch);
    summits.push({ id: m.id, name: m.name, x: m.x, z: m.z, y: summitY, r: m.summitR, snowLine: m.snowLine });
  }

  const mesaPatch = bakeMesa(grid);
  patches.push(mesaPatch);

  return new Heightfield(data, n, cell, half, patches, summits, trails, trailMask);
}

export interface Grid {
  data: Float32Array;
  n: number;
  cell: number;
  half: number;
}

/** Calls `fn(i, j, x, z)` for every grid cell inside the patch. */
export function eachCell(g: Grid, p: TerrainPatch, fn: (i: number, j: number, x: number, z: number) => void): void {
  const i0 = Math.max(0, Math.floor((p.x0 + g.half) / g.cell));
  const i1 = Math.min(g.n - 1, Math.ceil((p.x1 + g.half) / g.cell));
  const j0 = Math.max(0, Math.floor((p.z0 + g.half) / g.cell));
  const j1 = Math.min(g.n - 1, Math.ceil((p.z1 + g.half) / g.cell));
  for (let j = j0; j <= j1; j++) {
    const z = -g.half + j * g.cell;
    for (let i = i0; i <= i1; i++) fn(i, j, -g.half + i * g.cell, z);
  }
}

function mountainPatch(m: MountainDef): TerrainPatch {
  const r = m.radius * (1 + m.wobble) + 2;
  return { id: m.id, x0: m.x - r, z0: m.z - r, x1: m.x + r, z1: m.z + r };
}

/** Natural mountain height (before trails and the summit platform). */
export function mountainHeight(m: MountainDef, x: number, z: number): number {
  const dx = x - m.x;
  const dz = z - m.z;
  const theta = Math.atan2(dx, dz);
  // irregular footprint: the radius wobbles with angle (smooth around the full circle)
  const wob = (valueNoise(Math.cos(theta) * 2.2 + 7, Math.sin(theta) * 2.2 + 7, m.seed) * 2 - 1) * m.wobble;
  const t = Math.hypot(dx, dz) / (m.radius * (1 + wob));
  if (t >= 1) return 0;
  let base = Math.pow(1 - smoothstep(0, 1, t), m.sharpness);
  // spurs: lesser peaks on the flanks break up the cone into a real skyline
  for (const sp of m.spurs) {
    const sx = m.x + Math.sin(sp.angle) * sp.at * m.radius;
    const sz = m.z + Math.cos(sp.angle) * sp.at * m.radius;
    const ds = Math.hypot(x - sx, z - sz) / (sp.r * m.radius);
    if (ds < 1) base = Math.max(base, sp.height * Math.pow(1 - smoothstep(0, 1, ds), 1.4) * (1 - smoothstep(0.92, 1, t)));
  }
  // gullies: water-cut channels running straight down the flanks, sharpest mid-slope
  // (noise sampled around a circle, so there is no seam where the angle wraps)
  const gk = m.gullies * 0.32;
  const rr = Math.hypot(dx, dz) * 0.03;
  const gully = ridged(Math.cos(theta) * gk + rr, Math.sin(theta) * gk - rr * 0.5, 3, m.seed + 21);
  const flank = smoothstep(0.08, 0.4, base) * (1 - smoothstep(0.75, 0.95, base));
  // craggy relief grows with height, so the skirts stay smooth and the peak gets rocky
  const relief = (ridged(x * 0.07, z * 0.07, 4, m.seed) - 0.45) * m.relief * m.height * Math.pow(base, 0.6);
  const lumps = (fbm(x * 0.025, z * 0.025, 3, m.seed + 5) - 0.5) * 0.12 * m.height * base;
  let h = Math.max(0, base * m.height + relief + lumps - (1 - gully) * flank * m.height * 0.09);
  // cliff bands: flat shelves with steep risers between them (T3)
  const q = h / m.terraceStep;
  const f = Math.floor(q);
  const terraced = (f + smoothstep(0.5, 0.92, q - f)) * m.terraceStep;
  h = lerp(h, terraced, m.terraceMix * smoothstep(0.05, 0.3, base));
  // ease the very edge to 0 so the mountain meets the flat ground cleanly
  return h * smoothstep(1, 0.86, t);
}

function bakeMountain(g: Grid, m: MountainDef, p: TerrainPatch): void {
  eachCell(g, p, (i, j, x, z) => {
    const k = j * g.n + i;
    g.data[k] = Math.max(g.data[k], mountainHeight(m, x, z));
  });
  for (const s of m.shelves) {
    const r = m.radius * s.at;
    const sx = m.x + Math.sin(s.angle) * r;
    const sz = m.z + Math.cos(s.angle) * r;
    const y = sampleGrid(g, sx, sz);
    flattenDisc(g, sx, sz, s.r, y, 2.2, p);
  }
}

/** Bilinear sample of the grid being built. */
export function sampleGrid(g: Grid, x: number, z: number): number {
  const gx = clamp((x + g.half) / g.cell, 0, g.n - 1.0001);
  const gz = clamp((z + g.half) / g.cell, 0, g.n - 1.0001);
  const i = Math.floor(gx);
  const j = Math.floor(gz);
  const fx = gx - i;
  const fz = gz - j;
  const d = g.data;
  const a = d[j * g.n + i];
  const b = d[j * g.n + i + 1];
  const c = d[(j + 1) * g.n + i];
  const e = d[(j + 1) * g.n + i + 1];
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + e) * fx * fz;
}

/** Flattens a disc to height `y`, blending back to the surrounding ground over `soft` metres. */
function flattenDisc(g: Grid, cx: number, cz: number, r: number, y: number, soft: number, p: TerrainPatch): void {
  eachCell(g, p, (i, j, x, z) => {
    const d = Math.hypot(x - cx, z - cz);
    if (d > r + soft) return;
    const w = 1 - smoothstep(r, r + soft, d);
    const k = j * g.n + i;
    g.data[k] = lerp(g.data[k], y, w);
  });
}

/**
 * A spiral trail from the mountain's foot to its summit platform. The radius shrinks steadily
 * while the angle advances; the height profile follows the natural slope but is slope-limited
 * in both directions, so the bench cuts into the mountain where it is steep and stays on the
 * surface where it is gentle. Enough turns are added until the grade limit can reach the summit.
 */
function traceTrail(g: Grid, m: MountainDef, summitY: number): { points: (Vec2 & { y: number })[] } {
  const rStart = m.radius * (1 + m.wobble) + 1;
  const rEnd = m.summitR * 0.85;
  const step = 0.75;
  for (let turns = 0.75; turns <= 3.5; turns += 0.25) {
    const pts: Vec2[] = [];
    let len = 0;
    const samples = 600;
    for (let s = 0; s <= samples; s++) {
      const u = s / samples;
      const a = m.trail.startAngle + m.trail.direction * u * turns * Math.PI * 2;
      // radius shrinks fast at first (gentle skirts) and slowly near the top (steep cone)
      const r = lerp(rStart, rEnd, 1 - Math.pow(1 - u, 1.35));
      pts.push({ x: m.x + Math.sin(a) * r, z: m.z + Math.cos(a) * r });
      if (s > 0) len += Math.hypot(pts[s].x - pts[s - 1].x, pts[s].z - pts[s - 1].z);
    }
    // generous slack, so the trail can follow the gentle skirts instead of riding a causeway
    if (len * m.trail.grade < summitY * 1.7) continue;
    const res = resample(pts, step);
    // allowed rise into each point, from the real segment length (the last one can be short)
    const grade = res.map((q, i) => (i === 0 ? 0 : m.trail.grade * Math.hypot(q.x - res[i - 1].x, q.z - res[i - 1].z)));
    const y = res.map((q) => sampleGrid(g, q.x, q.z));
    y[0] = 0;
    // forward: never climb faster than the grade (cut into steep ground)
    for (let i = 1; i < y.length; i++) y[i] = Math.min(y[i], y[i - 1] + grade[i]);
    // backward: must arrive at the summit; never drop faster than the grade
    y[y.length - 1] = summitY;
    for (let i = y.length - 2; i >= 0; i--) y[i] = clamp(y[i], y[i + 1] - grade[i + 1], y[i + 1] + grade[i + 1]);
    for (let i = 1; i < y.length; i++) y[i] = clamp(y[i], y[i - 1] - grade[i], y[i - 1] + grade[i]);
    y[0] = 0;
    return { points: res.map((q, i) => ({ x: q.x, z: q.z, y: y[i] })) };
  }
  throw new Error(`terrain: no walkable trail fits ${m.id} under grade ${m.trail.grade}`);
}

/** Resamples a polyline to points `step` metres apart. */
export function resample(pts: readonly Vec2[], step: number): Vec2[] {
  const out: Vec2[] = [{ ...pts[0] }];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const seg = Math.hypot(b.x - a.x, b.z - a.z);
    let t = step - carry;
    while (t <= seg) {
      out.push({ x: a.x + ((b.x - a.x) * t) / seg, z: a.z + ((b.z - a.z) * t) / seg });
      t += step;
    }
    carry = seg - (t - step);
  }
  const last = pts[pts.length - 1];
  if (Math.hypot(out[out.length - 1].x - last.x, out[out.length - 1].z - last.z) > step * 0.25) out.push({ ...last });
  return out;
}

/** Signed distance to a rounded rectangle centred at the origin. */
function sdRoundRect(x: number, z: number, hw: number, hd: number, r: number): number {
  const qx = Math.abs(x) - (hw - r);
  const qz = Math.abs(z) - (hd - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - r;
}

/** The Mesa: flat top, sheer walls, a ramp on the south face, the stream and the plunge pool. */
function bakeMesa(g: Grid): TerrainPatch {
  const M = MESA_TERRAIN;
  const pool = WATER.pool;
  const p: TerrainPatch = {
    id: 'mesa',
    x0: M.x - M.hw - 4,
    z0: Math.min(M.z - M.hd - 4, pool.z - pool.r - 3),
    x1: M.x + M.hw + 4,
    z1: M.z + M.hd + M.ramp.length + 4,
  };
  const southEdge = M.z + M.hd;
  eachCell(g, p, (i, j, x, z) => {
    const k = j * g.n + i;
    const wob = (fbm(x * 0.09, z * 0.09, 3, M.seed) - 0.5) * 2 * M.wobble;
    const d = sdRoundRect(x - M.x, z - M.z, M.hw, M.hd, M.cornerR) + wob;
    // sheer wall: full height inside, 0 a cliff-width outside, with a slight overhang-free lip
    let h = M.height * (1 - smoothstep(-M.cliffWidth * 0.5, M.cliffWidth * 0.5, d));
    // gentle undulation on the top, and rubble on the face
    h += (fbm(x * 0.06, z * 0.06, 3, M.seed + 3) - 0.5) * 0.7 * (h / M.height);
    h += (ridged(x * 0.4, z * 0.4, 2, M.seed + 9) - 0.5) * 0.8 * smoothstep(0.15, 0.5, h / M.height) * (1 - smoothstep(0.85, 1, h / M.height));
    // talus apron at the foot of the walls
    h = Math.max(h, 1.1 * (1 - smoothstep(0, 5, d)) * (fbm(x * 0.2, z * 0.2, 2, M.seed + 7) * 0.8 + 0.4));
    // ramp: a straight incline down the south face, walkable all the way
    const rx = Math.abs(x - M.ramp.x);
    if (rx < M.ramp.halfWidth + 3 && z > southEdge - 4) {
      const u = clamp((z - (southEdge - 3)) / M.ramp.length, 0, 1);
      const rampY = M.height * (1 - u);
      const w = 1 - smoothstep(M.ramp.halfWidth, M.ramp.halfWidth + 3, rx);
      h = Math.max(h, lerp(h, rampY, w));
    }
    // plunge pool basin below the falls
    // (outside the wall only, so the basin never eats into the cliff above it)
    const pd = Math.hypot(x - pool.x, z - pool.z);
    if (pd < pool.r + 3 && d > M.cliffWidth * 0.5) {
      const basin = -pool.depth * (1 - smoothstep(pool.r * 0.45, pool.r + 1.5, pd));
      h = lerp(Math.min(h, basin), h, smoothstep(pool.r + 1.5, pool.r + 3, pd));
    }
    g.data[k] = h;
  });
  // the plateau stream: a shallow channel carved to the lip of the falls
  stampPath(g, WATER.stream.map((q) => ({ ...q, y: NaN })), WATER.streamHalfWidth, 1.4, 'carve', p, WATER.streamDepth);
  return p;
}

