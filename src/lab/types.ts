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
export type LabView = 'rig' | 'horizon' | 'sky' | 'shadow' | 'layer';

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
}
