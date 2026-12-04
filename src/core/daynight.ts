import { GRADES, mixRGB, type Grade, type RGB } from './grade';
import { clamp } from './math';

/** One full day lasts this many seconds. A run starts at golden hour. */
export const DAY_LENGTH = 420;

const NEON = {
  name: 'NEON MIDNIGHT', horizon: [0.1, 0.045, 0.24], zenith: [0.004, 0.006, 0.035], sun: [0.42, 0.58, 0.9], fog: [0.025, 0.025, 0.08],
  hemiSky: [0.2, 0.26, 0.7], hemiGround: [0.04, 0.03, 0.08], key: [0.42, 0.52, 0.95], grassBase: [0.04, 0.08, 0.1], grassTip: [0.2, 0.75, 0.7],
  tint: [0.9, 0.95, 1.12], sat: 1.15,
} as unknown as Grade;

const DUSK = {
  name: 'BLUE DUSK', horizon: [0.9, 0.38, 0.4], zenith: [0.04, 0.07, 0.3], sun: [1.0, 0.45, 0.35], fog: [0.14, 0.14, 0.3],
  hemiSky: [0.5, 0.55, 1.0], hemiGround: [0.1, 0.07, 0.12], key: [0.85, 0.65, 0.8], grassBase: [0.1, 0.13, 0.1], grassTip: [0.75, 0.55, 0.35],
  tint: [0.96, 0.98, 1.08], sat: 1.0,
} as unknown as Grade;

const DAWN = {
  name: 'ROSE DAWN', horizon: [1.0, 0.55, 0.5], zenith: [0.12, 0.18, 0.4], sun: [1.0, 0.7, 0.55], fog: [0.34, 0.24, 0.26],
  hemiSky: [0.9, 0.7, 0.8], hemiGround: [0.12, 0.1, 0.1], key: [1.0, 0.8, 0.7], grassBase: [0.2, 0.2, 0.08], grassTip: [0.95, 0.75, 0.4],
  tint: [1.03, 0.99, 0.97], sat: 1.0,
} as unknown as Grade;

const GOLD = GRADES[1];

/** Keyframes around the clock: golden hour, dusk, midnight, dawn, golden hour again. */
const FRAMES: { at: number; g: Grade }[] = [
  { at: 0, g: GOLD },
  { at: 0.22, g: DUSK },
  { at: 0.5, g: NEON },
  { at: 0.78, g: DAWN },
  { at: 1, g: GOLD },
];

export function mixGrade(a: Grade, b: Grade, t: number): Grade {
  const k = clamp(t, 0, 1);
  const m = (x: RGB, y: RGB): RGB => mixRGB(x, y, k);
  return {
    name: k < 0.5 ? a.name : b.name, horizon: m(a.horizon, b.horizon), zenith: m(a.zenith, b.zenith), sun: m(a.sun, b.sun), fog: m(a.fog, b.fog),
    hemiSky: m(a.hemiSky, b.hemiSky), hemiGround: m(a.hemiGround, b.hemiGround), key: m(a.key, b.key), grassBase: m(a.grassBase, b.grassBase),
    grassTip: m(a.grassTip, b.grassTip), tint: m(a.tint, b.tint), sat: a.sat + (b.sat - a.sat) * k,
  };
}

/** Day phase in 0..1 for a clock in seconds. */
export function phaseAt(seconds: number): number {
  const p = (seconds / DAY_LENGTH) % 1;
  return p < 0 ? p + 1 : p;
}

export function gradeAtPhase(phase: number): Grade {
  const p = clamp(phase, 0, 1);
  for (let i = 0; i < FRAMES.length - 1; i++) {
    const a = FRAMES[i];
    const b = FRAMES[i + 1];
    if (p <= b.at) {
      const t = (p - a.at) / (b.at - a.at);
      return mixGrade(a.g, b.g, t * t * (3 - 2 * t));
    }
  }
  return GOLD;
}

/** 0 in full day, 1 at deep night. Neon signs, window lights and stars follow it. */
export function nightness(phase: number): number {
  const p = clamp(phase, 0, 1);
  if (p < 0.18) return 0;
  if (p < 0.4) return (p - 0.18) / 0.22;
  if (p < 0.6) return 1;
  if (p < 0.82) return 1 - (p - 0.6) / 0.22;
  return 0;
}

export function clockLabel(phase: number): string {
  // golden hour reads as 17:30, midnight at phase 0.5 reads as 00:00-ish
  const mins = Math.floor(((17.5 + phase * 24) % 24) * 60);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
