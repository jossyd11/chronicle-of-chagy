import { MESA, WATERFALL, WORLD_HALF } from '../worldConsts';
import type { Vec2 } from '../math';

/**
 * Every terrain feature and limit, as data (requirement G4). Shapes are baked into the
 * heightfield by `buildTerrain.ts`; nothing here is logic.
 */

/** Grid resolution of the baked heightfield, in metres per cell. */
export const TERRAIN_CELL = 1;
/** The grid covers the whole world square. */
export const TERRAIN_HALF = WORLD_HALF;

/** Movement limits on terrain (requirements M2 to M5). Slopes are rise over run. */
export const WALK = {
  /** Steepest slope a walker can climb: about 42 degrees. */
  maxSlope: 0.9,
  /** Ground steeper than this is a cliff face: nothing stands on it, everything slides off. */
  cliffSlope: 2.2,
  /** A grounded walker whose ground drops by more than this in one step starts to fall. */
  stepDown: 0.65,
  /** Height above the ground from which a held levitate turns a fall into a glide. */
  glideHeight: 2.6,
  /** Sink rate while gliding, metres per second. */
  glideSink: 2.4,
  /** Horizontal speed multiplier while gliding. */
  glideSpeedMul: 1.4,
  /** Vehicles are heavier: they cannot drive up anything steeper than this. */
  vehicleMaxSlope: 0.6,
} as const;

export interface TrailDef {
  /** Angle (radians, atan2(dx, dz) around the centre) where the trail leaves flat ground. */
  startAngle: number;
  /** +1 winds anticlockwise seen from above, -1 clockwise. */
  direction: 1 | -1;
  /** Steepest grade along the trail, rise over run. Kept under `WALK.maxSlope`. */
  grade: number;
  /** Half-width of the walkable bench. */
  halfWidth: number;
}

export interface ShelfDef {
  /** Angle around the centre and fraction of the radius where the shelf sits. */
  angle: number;
  at: number;
  /** Radius of the flat shelf. */
  r: number;
}

export interface MountainDef {
  id: string;
  name: string;
  x: number;
  z: number;
  /** Base radius before the irregular footprint wobble. */
  radius: number;
  height: number;
  /** Profile exponent: higher is a sharper peak with broader skirts. */
  sharpness: number;
  /** Ridged-noise relief as a fraction of the height. */
  relief: number;
  /** Footprint wobble as a fraction of the radius. */
  wobble: number;
  /** Cliff bands: terrace step height (m) and how strongly the terraces apply (0 to 1). */
  terraceStep: number;
  terraceMix: number;
  /** Flat summit platform radius (m). */
  summitR: number;
  /** Height (m) above which rock gives way to snow, or null for no snow. */
  snowLine: number | null;
  seed: number;
  /** Number of gully channels around the flanks. */
  gullies: number;
  /** Lesser peaks: angle, distance (fraction of radius), size (fraction of radius), height (fraction). */
  spurs: { angle: number; at: number; r: number; height: number }[];
  trail: TrailDef;
  /** Flat shelves part-way up: sniping perches and rest stops (requirement T3). */
  shelves: ShelfDef[];
}

/** The three mountains (requirement T1). Placed in the open savanna between regions (T6). */
export const MOUNTAINS: readonly MountainDef[] = [
  {
    id: 'ember-peak', name: 'EMBER PEAK', x: 62, z: -12, radius: 28, height: 34, sharpness: 1.35,
    relief: 0.26, wobble: 0.16, terraceStep: 6.5, terraceMix: 0.6, summitR: 4.6, snowLine: 19, seed: 11, gullies: 9,
    spurs: [{ angle: 1.1, at: 0.5, r: 0.42, height: 0.62 }, { angle: 3.6, at: 0.55, r: 0.38, height: 0.5 }],
    trail: { startAngle: -Math.PI / 2, direction: 1, grade: 0.42, halfWidth: 2.1 },
    shelves: [{ angle: 0.6, at: 0.55, r: 4.2 }, { angle: 2.6, at: 0.42, r: 4.6 }],
  },
  {
    id: 'dome-watch', name: 'DOME WATCH', x: -52, z: -28, radius: 18, height: 24, sharpness: 1.15,
    relief: 0.24, wobble: 0.15, terraceStep: 5.5, terraceMix: 0.65, summitR: 4.2, snowLine: null, seed: 23, gullies: 7,
    spurs: [{ angle: -2.2, at: 0.5, r: 0.45, height: 0.55 }],
    trail: { startAngle: Math.PI / 2, direction: -1, grade: 0.44, halfWidth: 2 },
    shelves: [{ angle: 1.1, at: 0.5, r: 3.6 }],
  },
  {
    id: 'ashen-butte', name: 'ASHEN BUTTE', x: -60, z: 66, radius: 20, height: 21, sharpness: 0.95,
    relief: 0.2, wobble: 0.17, terraceStep: 4.5, terraceMix: 0.8, summitR: 5.2, snowLine: null, seed: 37, gullies: 8,
    spurs: [{ angle: 0.4, at: 0.55, r: 0.4, height: 0.48 }, { angle: 2.9, at: 0.5, r: 0.36, height: 0.4 }],
    trail: { startAngle: Math.PI * 0.85, direction: 1, grade: 0.44, halfWidth: 2 },
    shelves: [{ angle: -0.8, at: 0.48, r: 4 }],
  },
];

/** The Mesa as a real plateau (requirement T4). Shares its footprint with `MESA` in map.ts. */
export const MESA_TERRAIN = {
  x: MESA.x,
  z: MESA.z,
  hw: MESA.hw,
  hd: MESA.hd,
  height: MESA.h,
  cornerR: 6,
  /** Horizontal width of the cliff face. Small: the walls are sheer. */
  cliffWidth: 1.4,
  /** Irregularity of the cliff line, metres. */
  wobble: 1.6,
  seed: 53,
  /** Walkable ramp down the south face. */
  ramp: { x: MESA.x + 4, halfWidth: 3.2, length: 22 },
} as const;

/** Water on and below the Mesa (requirement T5). */
export const WATER = {
  /** Plateau stream, from its spring to the lip of the falls. */
  stream: [
    { x: MESA.x + 13, z: MESA.z + 9 },
    { x: MESA.x + 8, z: MESA.z + 2 },
    { x: MESA.x + 2, z: MESA.z - 5 },
    { x: WATERFALL.x + 1, z: MESA.z - 12 },
    { x: WATERFALL.x, z: WATERFALL.z + 1.5 },
    { x: WATERFALL.x, z: WATERFALL.z - 1 },
  ] as Vec2[],
  streamHalfWidth: 1.7,
  streamDepth: 0.7,
  /** Width of the falls where the stream spills over the lip. */
  fallsWidth: 5,
  pool: { x: WATERFALL.x, z: WATERFALL.z - 8, r: 7, depth: 1.4 },
  /** Water surface height of the pool, just below flat ground. */
  poolLevel: -0.25,
} as const;
