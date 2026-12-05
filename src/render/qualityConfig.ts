import type { TreeQuality } from './trees';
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
  /** Squad follower cap tier (see `MAX_ACTIVE_FOLLOWERS`). */
  squad: QualityTier;
  /** Detail of the GLB enemy and building meshes: 0 = full (about 10k triangles), 1 = reduced (about 4-6k). */
  modelLod: 0 | 1;
  /** GLB buildings: the full mesh is used inside `near`, nothing is drawn past `far`. */
  landmarkNear: number;
  landmarkFar: number;
  /** Grass-fire particle caps. Low draws only the burn map (char, fire line, embers). */
  fire: { flames: number; sparks: number; smoke: number };
}

export const QUALITY_TIERS: Record<Quality, QualityTierConfig> = {
  high: { pixelRatioCap: 2, shadowMapSize: 2048, trees: 'high', grassBlades: 30000, fxDensity: 1, bloom: true, squad: 'high', modelLod: 0, landmarkNear: 70, landmarkFar: 200, fire: { flames: 160, sparks: 192, smoke: 48 } },
  medium: { pixelRatioCap: 1.5, shadowMapSize: 1024, trees: 'medium', grassBlades: 12000, fxDensity: 0.75, bloom: true, squad: 'medium', modelLod: 1, landmarkNear: 36, landmarkFar: 135, fire: { flames: 96, sparks: 96, smoke: 0 } },
  low: { pixelRatioCap: 1, shadowMapSize: 0, trees: 'low', grassBlades: 4000, fxDensity: 0.5, bloom: false, squad: 'low', modelLod: 1, landmarkNear: 0, landmarkFar: 90, fire: { flames: 0, sparks: 0, smoke: 0 } },
};

/** Bloom settings from the quality bar: threshold 0.85, strength 0.6. */
export const BLOOM = { strength: 0.6, radius: 0.5, threshold: 0.85 } as const;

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
