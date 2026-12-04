import { Rng } from './rng';
import { clamp } from './math';

/** The world is a square, 2 * WORLD_HALF metres on a side. */
export const WORLD_HALF = 130;

export type Region = 'campus' | 'savanna' | 'city' | 'coast' | 'dome' | 'desert' | 'industrial' | 'winter';

export const REGION_NAMES: Record<Region, string> = {
  campus: 'BIOCHEMICAL CAMPUS',
  savanna: 'THE GOLDEN SAVANNA',
  city: 'YAWA ZONE',
  coast: 'THE FRACTURED COAST',
  dome: 'MEND DOME DISTRICT',
  desert: 'THE ASHEN DUNES',
  industrial: 'THE RUSTWORKS',
  winter: 'PURE WINTER',
};

export interface Circle { x: number; z: number; r: number }
export interface BoxDef { x: number; z: number; hw: number; hd: number; h: number }

/** The glowing heart of the map. Visible from everywhere, and a safe place to stand. */
export const DOME = { x: 0, z: -22, r: 20 };
export const CAMPUS = { x: 0, z: 100, r: 28 };
export const START = { x: 0, z: 96 };
export const CITY_BOX = { x0: -78, x1: 78, z0: -126, z1: -58 };
export const COAST_X = 96;
/** MARU's lair: a red beam on the coast. */
export const LAIR = { x: 112, z: -62, r: 14 };
/** The ashen dunes: a sea of sand in the far southwest, away from the city and campus. */
export const DESERT = { x: -96, z: 96, r: 46 };
/** The Rustworks: an abandoned refinery district in the northwest. */
/** Pure Winter: a snow and ice region in the south-east, between the campus and the coast. */
export const WINTER = { x: 72, z: 78, r: 28 };
export const INDUSTRIAL_BOX = { x0: -126, x1: -62, z0: -126, z1: -70 };
/**
 * The Mesa: a raised plateau between the dunes and the Rustworks, ringed by sheer cliff walls
 * (solid boxes, same collider as a building) with one open ramp on its southern face. A waterfall
 * pours off its northern edge into a pool below. Elevation here is set dressing, not a true
 * heightfield: everything on top of the mesa still simulates on the flat y=0 plane: the plateau
 * reads as "up" visually (the ground mesh and props sit higher) while collision stays 2D.
 */
export const MESA = { x: -92, z: -4, hw: 22, hd: 20, h: 6.5 };
export const WATERFALL = { x: MESA.x - 4, z: MESA.z - MESA.hd, h: MESA.h };

const sstep = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export interface RegionWeights { campus: number; city: number; coast: number; dome: number; desert: number; industrial: number; winter: number }

/** Smooth 0..1 weight of every region at a point. The GLSL in the ground shader mirrors this. */
export function regionWeights(x: number, z: number): RegionWeights {
  const cx = (CITY_BOX.x0 + CITY_BOX.x1) / 2;
  const cz = (CITY_BOX.z0 + CITY_BOX.z1) / 2;
  const qx = Math.abs(x - cx) - (CITY_BOX.x1 - CITY_BOX.x0) / 2;
  const qz = Math.abs(z - cz) - (CITY_BOX.z1 - CITY_BOX.z0) / 2;
  const icx = (INDUSTRIAL_BOX.x0 + INDUSTRIAL_BOX.x1) / 2;
  const icz = (INDUSTRIAL_BOX.z0 + INDUSTRIAL_BOX.z1) / 2;
  const iqx = Math.abs(x - icx) - (INDUSTRIAL_BOX.x1 - INDUSTRIAL_BOX.x0) / 2;
  const iqz = Math.abs(z - icz) - (INDUSTRIAL_BOX.z1 - INDUSTRIAL_BOX.z0) / 2;
  return {
    city: 1 - sstep(-2, 6, Math.max(qx, qz)),
    campus: 1 - sstep(CAMPUS.r - 3, CAMPUS.r + 5, Math.hypot(x - CAMPUS.x, z - CAMPUS.z)),
    coast: sstep(COAST_X - 4, COAST_X + 4, x),
    dome: 1 - sstep(DOME.r + 2, DOME.r + 12, Math.hypot(x - DOME.x, z - DOME.z)),
    desert: 1 - sstep(DESERT.r - 6, DESERT.r + 14, Math.hypot(x - DESERT.x, z - DESERT.z)),
    industrial: 1 - sstep(-2, 8, Math.max(iqx, iqz)),
    winter: 1 - sstep(WINTER.r - 10, WINTER.r + 10, Math.hypot(x - WINTER.x, z - WINTER.z)),
  };
}

export function regionAt(x: number, z: number): Region {
  const w = regionWeights(x, z);
  if (w.dome > 0.5) return 'dome';
  if (w.campus > 0.5) return 'campus';
  if (w.winter > 0.5) return 'winter';
  if (w.city > 0.5) return 'city';
  if (w.coast > 0.5) return 'coast';
  if (w.industrial > 0.5) return 'industrial';
  if (w.desert > 0.5) return 'desert';
  return 'savanna';
}

/** Is this point on top of the Mesa plateau? Used for prop placement and the raised ground visual. */
export function onMesa(x: number, z: number): boolean {
  return Math.abs(x - MESA.x) < MESA.hw && Math.abs(z - MESA.z) < MESA.hd;
}

/** A dry riverbed that meanders across the savanna. */
export function riverZ(x: number): number {
  return 38 + 11 * Math.sin(x * 0.045) + 4 * Math.sin(x * 0.11 + 1.3);
}
export const RIVER_HALF_WIDTH = 4.5;
export function inRiver(x: number, z: number): boolean {
  return Math.abs(z - riverZ(x)) < RIVER_HALF_WIDTH && Math.abs(x) < WORLD_HALF;
}

export function inWorld(x: number, z: number, margin = 0): boolean {
  return Math.abs(x) <= WORLD_HALF - margin && Math.abs(z) <= WORLD_HALF - margin;
}

export interface Prop { x: number; z: number; s: number; rot: number }
export type BlossomColor = 'pink' | 'yellow' | 'purple';
export interface FlowerTree extends Prop { color: BlossomColor }
export interface Building extends BoxDef { rot: number; tower: boolean }
export interface Cache { x: number; z: number; rarity: 0 | 1 | 2 }
export interface Camp { x: number; z: number; region: Region }
export interface VehicleSpawn { x: number; z: number; heading: number; kind: 'buggy' | 'hoverbike' | 'crab' }
/** A dune ridge in the desert: a long, low, wind-carved mound. */
export interface Dune extends Prop { len: number }
/** A refinery pipe run or storage tank in the Rustworks. */
export interface IndustrialProp extends Prop { kind: 'tank' | 'pipe' | 'girder' }
/** One sheer wall segment of the Mesa's cliff ring, with a gap left open for the ramp. */
export interface CliffWall extends BoxDef { rot: number }

/**
 * A scattered, collidable GLB building: a cosy pumpkin cottage or a walking steampunk tower.
 * `rank` is its order within its kind. Lower quality tiers draw only the first few, so the same
 * seed always gives the same world and the nearest-to-everything ones stay on every device.
 */
export interface Landmark {
  kind: 'cottage' | 'tower';
  x: number;
  z: number;
  rot: number;
  /** Real height in world units. */
  height: number;
  /** Footprint radius for collision. */
  r: number;
  rank: number;
}

/** Footprint width as a fraction of height, measured from the models. */
export const LANDMARK_ASPECT: Record<Landmark['kind'], number> = { cottage: 1.0, tower: 0.58 };
export const LANDMARK_COUNT: Record<Landmark['kind'], number> = { cottage: 12, tower: 3 };

export interface Layout {
  pillars: Circle[];
  spires: { x: number; z: number }[];
  baobabs: Prop[];
  flowerTrees: FlowerTree[];
  rocks: Prop[];
  buildings: Building[];
  lamps: { x: number; z: number }[];
  pizzas: { x: number; z: number }[];
  caches: Cache[];
  camps: Camp[];
  vehicles: VehicleSpawn[];
  pedSpawns: { x: number; z: number }[];
  dunes: Dune[];
  industrialProps: IndustrialProp[];
  cliffs: CliffWall[];
  landmarks: Landmark[];
  /** Pillars, trunks, rocks: round blockers. Buildings are boxes. */
  circles: Circle[];
}

function clearOf(x: number, z: number, avoid: Circle[], pad: number): boolean {
  for (const a of avoid) if (Math.hypot(x - a.x, z - a.z) < a.r + pad) return false;
  return true;
}

/** Build the whole map from a seed. Pure and deterministic, so the same seed gives the same world. */
export function generateLayout(seed = 2026): Layout {
  const rng = new Rng(seed);
  const out: Layout = {
    pillars: [], spires: [], baobabs: [], flowerTrees: [], rocks: [], buildings: [], lamps: [], pizzas: [], caches: [], camps: [],
    vehicles: [], pedSpawns: [], circles: [], dunes: [], industrialProps: [], cliffs: [], landmarks: [],
  };
  const keepClear: Circle[] = [
    { x: START.x, z: START.z, r: 9 },
    { x: DOME.x, z: DOME.z, r: DOME.r + 3 },
    { x: LAIR.x, z: LAIR.z, r: 8 },
  ];
  const pick = (): { x: number; z: number } => ({ x: rng.range(-WORLD_HALF + 6, WORLD_HALF - 6), z: rng.range(-WORLD_HALF + 6, WORLD_HALF - 6) });

  // ---- the city: a street grid of glass blocks ----
  const cell = 26;
  for (let gx = CITY_BOX.x0 + 15; gx < CITY_BOX.x1; gx += cell) {
    for (let gz = CITY_BOX.z0 + 15; gz < CITY_BOX.z1; gz += cell) {
      const n = rng.chance(0.12) ? 0 : rng.chance(0.4) ? 1 : 2;
      for (let i = 0; i < n; i++) {
        const hw = rng.range(4, 7.5);
        const hd = rng.range(4, 7.5);
        const x = gx + (n === 2 ? (i === 0 ? -7 : 7) : 0) + rng.range(-1.5, 1.5);
        const z = gz + rng.range(-2, 2);
        const tower = rng.chance(0.28);
        out.buildings.push({ x, z, hw: n === 2 ? Math.min(hw, 5.5) : hw, hd, h: tower ? rng.range(34, 58) : rng.range(12, 26), rot: 0, tower });
      }
      out.lamps.push({ x: gx - 12, z: gz - 12 });
    }
  }
  // the tallest tower, the skyline's landmark
  out.buildings.push({ x: 0, z: -92, hw: 7, hd: 7, h: 96, rot: 0, tower: true });

  // ---- campus: low lab blocks around the pad, start zone stays open ----
  const labs: [number, number, number, number][] = [[-20, 84, 6, 5], [20, 86, 5, 6], [-22, 112, 6, 5], [22, 114, 6, 5], [0, 122, 9, 4]];
  for (const [x, z, hw, hd] of labs) out.buildings.push({ x, z, hw, hd, h: rng.range(7, 11), rot: 0, tower: false });
  for (const [x, z] of [[-10, 90], [10, 90], [-10, 106], [10, 106]]) out.lamps.push({ x, z });

  // ---- savanna ruins, spires, baobabs, rocks ----
  const solid = (): Circle[] => [...keepClear, ...out.circles];
  const inOpen = (x: number, z: number): boolean => {
    const w = regionWeights(x, z);
    return w.city < 0.2 && w.campus < 0.2 && w.dome < 0.2 && w.desert < 0.2 && w.industrial < 0.2 && w.winter < 0.2 && !inRiver(x, z) && !onMesa(x, z);
  };
  /** Open ground for the GLB buildings: savanna or snow, so some cottages stand in Pure Winter. */
  const inOpenOrSnow = (x: number, z: number): boolean => {
    const w = regionWeights(x, z);
    return w.city < 0.2 && w.campus < 0.2 && w.dome < 0.2 && w.desert < 0.2 && w.industrial < 0.2 && w.coast < 0.5 && !inRiver(x, z) && !onMesa(x, z);
  };
  let guard = 0;
  while (out.pillars.length < 44 && guard++ < 2000) {
    const p = pick();
    if (!inOpen(p.x, p.z) || !clearOf(p.x, p.z, solid(), 4)) continue;
    const c = { x: p.x, z: p.z, r: rng.range(0.9, 1.4) };
    out.pillars.push(c);
    out.circles.push(c);
  }
  guard = 0;
  while (out.baobabs.length < 38 && guard++ < 3000) {
    const p = pick();
    if (!inOpen(p.x, p.z) || regionWeights(p.x, p.z).coast > 0.3 || !clearOf(p.x, p.z, solid(), 6)) continue;
    const s = rng.range(0.9, 1.7);
    out.baobabs.push({ x: p.x, z: p.z, s, rot: rng.next() * 6.28 });
    out.circles.push({ x: p.x, z: p.z, r: 1.5 * s });
  }
  // ---- flowering trees: green canopies in bloom, scattered through the open savanna
  //      and clustered a little thicker at the campus fringe, where the labs still water them ----
  const bloomRng = new Rng(seed + 991);
  const colors: BlossomColor[] = ['pink', 'yellow', 'purple'];
  guard = 0;
  while (out.flowerTrees.length < 46 && guard++ < 3000) {
    const p = pick();
    if (!inOpen(p.x, p.z) || regionWeights(p.x, p.z).coast > 0.3 || !clearOf(p.x, p.z, solid(), 5)) continue;
    const s = bloomRng.range(0.85, 1.4);
    out.flowerTrees.push({ x: p.x, z: p.z, s, rot: bloomRng.next() * 6.28, color: bloomRng.pick(colors) });
    out.circles.push({ x: p.x, z: p.z, r: 1.1 * s });
  }
  // ---- the Mesa: a sheer cliff ring (solid boxes, same collider as a building) around the
  //      plateau between the dunes and the Rustworks, with one gap left open on the south face
  //      for a ramp up. The waterfall pours off the opposite (north) face. ----
  {
    const t = 2.2; // wall thickness
    const gapHalf = 6; // ramp opening, centred on the south wall
    // north wall is solid (the waterfall falls over it); south wall has the ramp gap either side
    out.cliffs.push({ x: MESA.x, z: MESA.z - MESA.hd, hw: MESA.hw, hd: t, h: MESA.h, rot: 0 });
    out.cliffs.push({ x: MESA.x - (MESA.hw + gapHalf) / 2, z: MESA.z + MESA.hd, hw: (MESA.hw - gapHalf) / 2, hd: t, h: MESA.h, rot: 0 });
    out.cliffs.push({ x: MESA.x + (MESA.hw + gapHalf) / 2, z: MESA.z + MESA.hd, hw: (MESA.hw - gapHalf) / 2, hd: t, h: MESA.h, rot: 0 });
    out.cliffs.push({ x: MESA.x - MESA.hw, z: MESA.z, hw: t, hd: MESA.hd, h: MESA.h, rot: 0 });
    out.cliffs.push({ x: MESA.x + MESA.hw, z: MESA.z, hw: t, hd: MESA.hd, h: MESA.h, rot: 0 });
    for (const c of out.cliffs) out.buildings.push({ ...c, tower: false });
  }

  // ---- desert dunes: long low ridges, mostly perpendicular to the prevailing wind ----
  const duneRng = new Rng(seed + 2210);
  guard = 0;
  while (out.dunes.length < 30 && guard++ < 2000) {
    const a = duneRng.next() * Math.PI * 2;
    const r = Math.sqrt(duneRng.next()) * (DESERT.r + 10);
    const x = DESERT.x + Math.cos(a) * r;
    const z = DESERT.z + Math.sin(a) * r;
    if (!inWorld(x, z, 6) || !clearOf(x, z, solid(), 3)) continue;
    const s = duneRng.range(0.7, 1.6);
    out.dunes.push({ x, z, s, rot: duneRng.next() * 6.28, len: duneRng.range(5, 11) });
  }

  // ---- the Rustworks: storage tanks, pipe runs and bare girders among the rubble ----
  const indRng = new Rng(seed + 3310);
  guard = 0;
  while (out.industrialProps.length < 44 && guard++ < 2000) {
    const x = indRng.range(INDUSTRIAL_BOX.x0 + 6, INDUSTRIAL_BOX.x1 - 6);
    const z = indRng.range(INDUSTRIAL_BOX.z0 + 6, INDUSTRIAL_BOX.z1 - 6);
    if (!clearOf(x, z, solid(), 3) || onMesa(x, z)) continue;
    const r = indRng.next();
    const kind: IndustrialProp['kind'] = r < 0.35 ? 'tank' : r < 0.7 ? 'pipe' : 'girder';
    const s = indRng.range(0.8, 1.5);
    const c = { x, z, s, rot: indRng.next() * 6.28, kind };
    out.industrialProps.push(c);
    if (kind === 'tank') out.circles.push({ x, z, r: 1.6 * s });
  }

  guard = 0;
  while (out.rocks.length < 110 && guard++ < 3000) {
    const p = pick();
    const rw = regionWeights(p.x, p.z);
    if (rw.city > 0.2 || rw.campus > 0.2 || rw.desert > 0.2 || rw.industrial > 0.2 || onMesa(p.x, p.z) || !clearOf(p.x, p.z, solid(), 1.5)) continue;
    const s = rng.range(0.6, 2.1);
    out.rocks.push({ x: p.x, z: p.z, s, rot: rng.next() * 6.28 });
    if (s > 1.1) out.circles.push({ x: p.x, z: p.z, r: 0.85 * s });
  }
  guard = 0;
  while (out.spires.length < 26 && guard++ < 3000) {
    const p = pick();
    const w = regionWeights(p.x, p.z);
    if (w.dome > 0.2 || w.desert > 0.2 || w.industrial > 0.2 || onMesa(p.x, p.z) || inRiver(p.x, p.z) || !clearOf(p.x, p.z, solid(), 3)) continue;
    // spires gather toward the city and coast, where time is thinner
    if (w.city < 0.2 && w.coast < 0.2 && w.campus < 0.2 && rng.chance(0.55)) continue;
    out.spires.push({ x: p.x, z: p.z });
  }

  // ---- encounter camps, caches, pizzas, vehicles, pedestrians ----
  guard = 0;
  while (out.camps.length < 16 && guard++ < 2000) {
    const p = pick();
    if (!clearOf(p.x, p.z, solid(), 3) || Math.hypot(p.x - START.x, p.z - START.z) < 42 || Math.hypot(p.x - DOME.x, p.z - DOME.z) < DOME.r + 8) continue;
    if (out.camps.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < 38)) continue;
    out.camps.push({ x: p.x, z: p.z, region: regionAt(p.x, p.z) });
  }
  guard = 0;
  while (out.caches.length < 28 && guard++ < 3000) {
    const p = pick();
    if (!clearOf(p.x, p.z, solid(), 2)) continue;
    const w = regionWeights(p.x, p.z);
    const r = rng.next();
    const rarity: 0 | 1 | 2 = r < 0.12 + w.coast * 0.25 ? 2 : r < 0.45 ? 1 : 0;
    out.caches.push({ x: p.x, z: p.z, rarity });
  }
  guard = 0;
  while (out.pizzas.length < 14 && guard++ < 3000) {
    const p = pick();
    if (!clearOf(p.x, p.z, solid(), 2.5)) continue;
    out.pizzas.push(p);
  }
  // a mix of four-pad buggies and lean hoverbikes, spread across the start bays
  const bays: [number, number, 'buggy' | 'hoverbike'][] = [
    [-8, 92, 'buggy'], [8, 94, 'hoverbike'], [60, 70, 'buggy'],
    [-62, 56, 'hoverbike'], [30, 20, 'buggy'], [-34, -6, 'hoverbike'],
  ];
  for (const [x, z, kind] of bays) out.vehicles.push({ x, z, heading: rng.range(-0.6, 0.6), kind });
  for (let i = 0; i < 54; i++) {
    const city = i < 34;
    const x = city ? rng.range(CITY_BOX.x0 + 6, CITY_BOX.x1 - 6) : CAMPUS.x + rng.range(-22, 22);
    const z = city ? rng.range(CITY_BOX.z0 + 6, CITY_BOX.z1 - 6) : CAMPUS.z + rng.range(-22, 22);
    out.pedSpawns.push({ x, z });
  }

  // ---- landmark buildings: their own random stream, so the rest of the world is unchanged ----
  const lrng = new Rng(seed + 4410);
  const lmSpacing: Record<Landmark['kind'], number> = { tower: 62, cottage: 24 };
  const awayFromPoints = (x: number, z: number, r: number): boolean =>
    out.camps.every((c) => Math.hypot(c.x - x, c.z - z) > r + 10) &&
    out.caches.every((c) => Math.hypot(c.x - x, c.z - z) > r + 2) &&
    out.pizzas.every((c) => Math.hypot(c.x - x, c.z - z) > r + 2) &&
    out.vehicles.every((v) => Math.hypot(v.x - x, v.z - z) > r + 6);
  const placeLandmarks = (kind: Landmark['kind'], hLo: number, hHi: number): void => {
    let tries = 0;
    let rank = 0;
    while (rank < LANDMARK_COUNT[kind] && tries++ < 4000) {
      const x = lrng.range(-(WORLD_HALF - 16), WORLD_HALF - 16);
      const z = lrng.range(-(WORLD_HALF - 16), WORLD_HALF - 16);
      const height = lrng.range(hLo, hHi);
      const r = height * LANDMARK_ASPECT[kind] * 0.5 * 0.92;
      if (!inOpenOrSnow(x, z) || !clearOf(x, z, solid(), r + 3) || !awayFromPoints(x, z, r)) continue;
      if (out.landmarks.some((l) => Math.hypot(l.x - x, l.z - z) < (l.kind === kind ? lmSpacing[kind] : 20) + r)) continue;
      out.landmarks.push({ kind, x, z, rot: lrng.next() * Math.PI * 2, height, r, rank: rank++ });
    }
  };
  placeLandmarks('tower', 16, 21);
  placeLandmarks('cottage', 6.2, 8.4);
  // the Robotic Crab waits near the start, in the grass west of the campus labs
  out.vehicles.push({ x: -34, z: 72, heading: 0.4, kind: 'crab' });
  return out;
}
