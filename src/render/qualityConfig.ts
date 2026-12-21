import type { TreeQuality } from './trees';
import type { BlobStyle } from '../core/blobShadows';
import type { QualityTier } from '../core/squad/squadManager';

/**
 * The three graphics tiers as data. `GameRenderer` and `Game.applyQuality` read this table;
 * nothing else decides what a tier means. Tiers are ordered best to worst in `QUALITY_ORDER`.
 */
export type Quality = 'low' | 'medium' | 'high';
export const QUALITY_ORDER: readonly Quality[] = ['high', 'medium', 'low'];

/** Blades at density 1 (what `Grass` allocates); per-tier counts below are fractions of this. */
export const GRASS_BASE_COUNT = 52000;

export interface QualityTierConfig {
  /** Upper bound on `devicePixelRatio`. */
  pixelRatioCap: number;
  /** Sun shadow map edge in pixels; 0 turns shadows off. */
  shadowMapSize: number;
  trees: TreeQuality;
  grassBlades: number;
  /** Particle and ring density multiplier for `Fx`. */
  fxDensity: number;
  bloom: boolean;
  /** Soft decals under characters: a blob where there is no shadow map (low), a contact shadow under the real one (medium). */
  blobs: BlobStyle;
  /** Dynamic point lights the light pool may use at once (core/lights). */
  lights: number;
  /** Squad follower cap tier (see `MAX_ACTIVE_FOLLOWERS`). */
  squad: QualityTier;
  /** Detail of the GLB enemy and building meshes: 0 = full (about 10k triangles), 1 = reduced (about 4-6k). */
  modelLod: 0 | 1;
  /** GLB buildings: the full mesh is used inside `near`, nothing is drawn past `far`. */
  landmarkNear: number;
  landmarkFar: number;
  /** The Mesa's water: falls shells and mesh detail, and particle caps (see `render/water`). */
  water: WaterTier;
  /** Grass-fire particle caps. Low draws only the burn map (char, fire line, embers). */
  fire: { flames: number; sparks: number; smoke: number };
  /** Time rifts: depth-softened edges (needs the scene's depth), real lensing of the scene
   *  behind them, one shared point light, a screen ripple on open, and debris and arcs. */
  rift: { soft: boolean; lens: boolean; light: boolean; ripple: boolean; debris: boolean };
}

export interface WaterTier {
  shells: 1 | 3;
  fallsRows: number;
  fallsCols: number;
  falls: number;
  player: number;
  foam: number;
  mist: number;
  /** Average falls spray per second. */
  fallsRate: number;
  /** Pool grid cells per side, and whether ripples move the surface itself. */
  poolSegments: number;
  displace: boolean;
  /** What the water shows under it: the real scene (screen-space), a drawn bed, or depth colour. */
  refraction: 'screen' | 'bed' | 'none';
  /** Ripple events alive at once (wakes, dives, droplets). */
  ripples: number;
}

/** Largest water caps of any tier: `MesaWater` allocates these once. */
export const WATER_MAX = { falls: 260, player: 96, foam: 96, mist: 36, fallsRate: 95 } as const;

export const QUALITY_TIERS: Record<Quality, QualityTierConfig> = {
  high: { pixelRatioCap: 2, shadowMapSize: 2048, trees: 'high', grassBlades: 30000, fxDensity: 1, bloom: true, blobs: 'off', lights: 4, squad: 'high', modelLod: 0, landmarkNear: 70, landmarkFar: 200,
    water: { shells: 3, fallsRows: 48, fallsCols: 18, falls: 260, player: 96, foam: 96, mist: 36, fallsRate: 95, poolSegments: 72, displace: true, refraction: 'screen', ripples: 16 },
    fire: { flames: 160, sparks: 192, smoke: 48 },
    rift: { soft: true, lens: true, light: true, ripple: true, debris: true } },
  medium: { pixelRatioCap: 1.5, shadowMapSize: 1024, trees: 'medium', grassBlades: 12000, fxDensity: 0.75, bloom: true, blobs: 'contact', lights: 2, squad: 'medium', modelLod: 1, landmarkNear: 36, landmarkFar: 135,
    water: { shells: 3, fallsRows: 40, fallsCols: 14, falls: 140, player: 64, foam: 56, mist: 20, fallsRate: 55, poolSegments: 40, displace: true, refraction: 'bed', ripples: 12 },
    fire: { flames: 96, sparks: 96, smoke: 0 },
    rift: { soft: true, lens: false, light: false, ripple: false, debris: true } },
  low: { pixelRatioCap: 1, shadowMapSize: 0, trees: 'low', grassBlades: 4000, fxDensity: 0.5, bloom: false, blobs: 'blob', lights: 0, squad: 'low', modelLod: 1, landmarkNear: 0, landmarkFar: 90,
    water: { shells: 1, fallsRows: 30, fallsCols: 10, falls: 48, player: 24, foam: 20, mist: 0, fallsRate: 22, poolSegments: 20, displace: false, refraction: 'none', ripples: 6 },
    fire: { flames: 0, sparks: 0, smoke: 0 },
    rift: { soft: false, lens: false, light: false, ripple: false, debris: false } },
};

/** Bloom settings from the quality bar: threshold 0.78, strength 0.72 for richer cinematic glow. */
export const BLOOM = { strength: 0.72, radius: 0.55, threshold: 0.78 } as const;

/** Composer render target MSAA samples. 4x on every tier: leaf edges rely on alpha-to-coverage. */
export const COMPOSER_SAMPLES = 4;

/** Next tier down from `q`, or `q` itself at the bottom. Used by the frame-rate watcher. */
export function nextLowerQuality(q: Quality): Quality {
  const i = QUALITY_ORDER.indexOf(q);
  return QUALITY_ORDER[Math.min(i + 1, QUALITY_ORDER.length - 1)];
}

/** Cycle used by the settings buttons: high, medium, low, high, ... */
export function nextQualityInCycle(q: Quality): Quality {
  return QUALITY_ORDER[(QUALITY_ORDER.indexOf(q) + 1) % QUALITY_ORDER.length];
}

/** Parses a stored value, defaulting safely for anything unexpected. */
export function parseQuality(raw: string | null | undefined, fallback: Quality): Quality {
  return raw === 'low' || raw === 'medium' || raw === 'high' ? raw : fallback;
}
