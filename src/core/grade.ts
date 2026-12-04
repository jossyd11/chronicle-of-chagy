import { clamp } from './math';

export type RGB = [number, number, number];

/** One chapter's look. Every colour here feeds the stage, the grass, the glass and the grade pass. */
export interface Grade {
  name: string;
  horizon: RGB;
  zenith: RGB;
  sun: RGB;
  fog: RGB;
  hemiSky: RGB;
  hemiGround: RGB;
  key: RGB;
  grassBase: RGB;
  grassTip: RGB;
  /** Post-process colour multiplier. */
  tint: RGB;
  sat: number;
}

/** Waves map onto the chapters: 1 First Ripple, 2 The Run, 3 Yawa Zone, 4 The Mend, 5 MARU. */
export const GRADES: Record<number, Grade> = {
  1: { name: 'THE FIRST RIPPLE', horizon: [1.0, 0.58, 0.22], zenith: [0.05, 0.12, 0.2], sun: [1.0, 0.75, 0.35], fog: [0.36, 0.24, 0.14], hemiSky: [1.0, 0.75, 0.45], hemiGround: [0.12, 0.1, 0.1], key: [1.0, 0.8, 0.55], grassBase: [0.28, 0.22, 0.06], grassTip: [0.95, 0.72, 0.22], tint: [1.04, 1.0, 0.94], sat: 1.05 },
  2: { name: 'THE RUN', horizon: [0.95, 0.5, 0.28], zenith: [0.04, 0.08, 0.28], sun: [1.0, 0.6, 0.28], fog: [0.14, 0.16, 0.3], hemiSky: [0.45, 0.6, 1.0], hemiGround: [0.1, 0.09, 0.12], key: [0.8, 0.75, 0.95], grassBase: [0.12, 0.16, 0.1], grassTip: [0.8, 0.62, 0.28], tint: [0.94, 0.98, 1.08], sat: 0.95 },
  3: { name: 'YAWA ZONE', horizon: [0.2, 0.75, 0.68], zenith: [0.02, 0.1, 0.14], sun: [1.0, 0.78, 0.3], fog: [0.08, 0.26, 0.26], hemiSky: [0.4, 0.95, 0.85], hemiGround: [0.14, 0.1, 0.06], key: [1.0, 0.88, 0.6], grassBase: [0.08, 0.2, 0.14], grassTip: [0.95, 0.8, 0.3], tint: [0.98, 1.03, 1.0], sat: 1.1 },
  4: { name: 'THE MEND', horizon: [0.85, 1.0, 0.9], zenith: [0.22, 0.45, 0.42], sun: [0.95, 1.0, 0.85], fog: [0.3, 0.46, 0.4], hemiSky: [0.9, 1.0, 0.95], hemiGround: [0.14, 0.2, 0.16], key: [0.95, 1.0, 0.9], grassBase: [0.18, 0.3, 0.16], grassTip: [0.78, 0.95, 0.6], tint: [1.0, 1.04, 1.0], sat: 0.9 },
  5: { name: 'MARU', horizon: [1.0, 0.08, 0.18], zenith: [0.14, 0.0, 0.05], sun: [1.0, 0.15, 0.2], fog: [0.3, 0.04, 0.08], hemiSky: [1.0, 0.35, 0.4], hemiGround: [0.14, 0.04, 0.05], key: [1.0, 0.5, 0.5], grassBase: [0.18, 0.04, 0.05], grassTip: [0.85, 0.2, 0.2], tint: [1.08, 0.94, 0.94], sat: 1.0 },
};

export function gradeFor(wave: number): Grade {
  const w = Math.min(5, Math.max(1, Math.floor(Number.isFinite(wave) ? wave : 1)));
  return GRADES[w];
}

export function mixRGB(a: RGB, b: RGB, t: number): RGB {
  const k = clamp(t, 0, 1);
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}
