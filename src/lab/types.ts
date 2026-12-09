import type { GameRenderer, Quality } from '../render/GameRenderer';
import type { Stage } from '../render/stage';

/** What the Lighting Lab may touch. Game.labHooks() builds this; the Lab never reaches into Game. */
export interface LabHooks {
  gr: GameRenderer;
  stage: Stage;
  /** Switch tier and stop the automatic frame-rate downgrade for the rest of the session. */
  setQuality(q: Quality): void;
  /** Keep CHAGY alive and the tier fixed while the Lab shoots. */
  hold(): void;
  /** Extra decal sources the Lab places (read by the blob shadows each frame). */
  extraBlobs: { x: number; z: number; radius: number; weight?: number }[];
  /** The existing `?debug` controls (time, weather, storm, teleport, camera). */
  debug: {
    setTime(phase: number): void;
    weather(rain: number, dust: number, wet?: number): void;
    storm(state: 'clear' | 'building' | 'storm' | 'peak' | 'clearing'): void;
    teleport(x: number, z: number): void;
    kill?: () => void;
  };
}

export type LabWeather = 'clear' | 'rain' | 'dust' | 'storm';
export type LabView = 'rig' | 'horizon' | 'sky' | 'shadow' | 'shadowFar' | 'shadowFade' | 'cloud' | 'canopy' | 'terrain' | 'layer';

export interface LabConfig {
  time: number;
  weather: LabWeather;
  tier: Quality;
  view: LabView;
}

export const LAB_TIMES = [0, 0.12, 0.22, 0.5, 0.78, 0.9] as const;
export const LAB_TIME_NAMES = ['golden', 'sunset', 'dusk', 'midnight', 'dawn', 'day'] as const;
export const LAB_WEATHERS: readonly LabWeather[] = ['clear', 'rain', 'dust', 'storm'];

export interface LabMetrics {
  horizonStep?: number;
  bandRun?: number;
  shadow?: { expectedDir: [number, number]; expectedLen: number; /** luma inside the expected shadow over the same spot without the pole (want below 0.96, and clearly below every lit spot) */ ratioAlong: number; /** largest deviation from 1 at points that must be lit: opposite, beside, beyond the tip (want below 0.06) */ ratioOpposite: number; ok: boolean; skipped?: string };
  layerLeak?: number;
  /** Cliff with terrain detail on vs off: colour must hold (ratio near 1) and texture must rise (contrast above 1). */
  terrain?: { ratio: number; contrast: number; ok: boolean };
  /** Ground luma near the nearest tree with its canopy casting over without (high only: under 0.97). */
  canopy?: { ratio: number; ok: boolean; skipped?: string };
  /** Mean luma of the ground with cloud shadows over without them (1 means none are drawn). */
  cloud?: { ratio: number; ok: boolean };
  /** Decal under a bare patch of ground: luma with the decals over luma without. Under 0.9 where a tier has them, 1 where it has none. */
  blob?: { ratio: number; expected: boolean; ok: boolean };
  /** Shadow darkness (with pole over without) at growing distance from the player: it must rise smoothly toward 1. */
  fade?: { distances: number[]; ratios: number[]; ok: boolean };
}
