import { clamp } from '../math';
import { mixRGB, type RGB } from '../grade';

/**
 * The Atmosphere: the one place that decides what the air looks like. For a grade, a Time Debt
 * level and the weather it gives the horizon glow, the zenith, the fog colour and density, and
 * how fast distance turns into fog (aerial perspective). The sky shader, the scene fog, the
 * ground, trees, grass, glass and water all read this result, so the far ground and the sky can
 * never disagree about the colour of the horizon (MP-R1, MP-R2).
 *
 * Pure TypeScript: no Three.js, no DOM.
 */
export const ATMOSPHERE = {
  /** How much of the fog colour is the horizon colour: 1 = the distance fades exactly into the horizon glow. */
  hazeFromHorizon: 0.85,
  /** Height of the haze band at the foot of the sky, as sine of elevation (0.1 is about 6 degrees). */
  hazeBand: 0.1,
  /** FogExp2 density in clear air. */
  baseDensity: 0.0105,
} as const;

const RED: RGB = [1.0, 0.16, 0.28];
const FOG_RED: RGB = [0.35, 0.05, 0.1];
const DUST: RGB = [0.55, 0.38, 0.22];
const RAIN: RGB = [0.18, 0.22, 0.3];
const COLD: RGB = [0.62, 0.74, 0.88];
const FLASH: RGB = [0.85, 0.92, 1.0];

export interface AtmosphereInput {
  /** The blended grade for this moment (time of day and district). */
  grade: { horizon: RGB; zenith: RGB; fog: RGB };
  debt01: number;
  /** MARU alarm, 0..1, and the strobe multiplier it drives (1 = steady). */
  alarm: number;
  strobe: number;
  /** Instability from Time Debt, 0..1. */
  inst: number;
  dust: number;
  rain: number;
  winter: number;
  snow: number;
  storm: number;
  flash: number;
}

export interface AtmosphereState {
  /** The sky's glow just above the haze band. */
  horizon: RGB;
  zenith: RGB;
  /** What distant things fade into. The sky at elevation 0 is exactly this colour. */
  fog: RGB;
  fogDensity: number;
}

const scale = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

export function computeAtmosphere(i: AtmosphereInput): AtmosphereState {
  const g = i.grade;
  let horizon = mixRGB(g.horizon, RED, Math.min(1, i.debt01 * 0.65 + i.alarm * 0.45));
  horizon = scale(horizon, i.strobe);
  let fog = mixRGB(g.fog, FOG_RED, i.debt01 * 0.6);
  fog = mixRGB(fog, DUST, i.dust * 0.7);
  fog = mixRGB(fog, RAIN, i.rain * 0.5);
  // cold air: a pale blue haze over Pure Winter, thick and white in a blizzard
  fog = mixRGB(fog, COLD, Math.min(1, i.winter * 0.55 + i.snow * 0.35));
  fog = mixRGB(fog, FLASH, i.flash * 0.5);
  horizon = mixRGB(horizon, COLD, i.winter * 0.4);
  horizon = mixRGB(horizon, FLASH, i.flash * 0.6);
  // the haze is the horizon seen through air: the two colours are tied together on purpose
  fog = mixRGB(fog, horizon, ATMOSPHERE.hazeFromHorizon);
  const fogDensity = ATMOSPHERE.baseDensity + 0.006 * i.debt01 + 0.004 * i.inst + i.dust * 0.016 + i.rain * 0.006 + i.winter * 0.004 + i.snow * 0.014 * (0.4 + i.storm);
  return { horizon, zenith: g.zenith, fog, fogDensity };
}

/** Fraction of a thing's own colour lost to the haze at `distance` metres: matches Three's FogExp2. */
export function aerialAmount(density: number, distance: number): number {
  const x = Math.max(0, density) * Math.max(0, distance);
  return 1 - Math.exp(-x * x);
}

/** `color` seen from `distance` metres away. */
export function applyAerial(color: RGB, atm: AtmosphereState, distance: number): RGB {
  return mixRGB(color, atm.fog, aerialAmount(atm.fogDensity, distance));
}

const smooth = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/**
 * The sky's colour at a height (sine of elevation, -1..1), without the sun's glow and stars.
 * The sky shader runs this same curve. At and below the horizon it is the fog colour, and it
 * rises through the haze band into the horizon glow, then to the zenith.
 */
export function skyColorAt(atm: AtmosphereState, y: number): RGB {
  const up = Math.pow(smooth(0, 0.75, y), 0.55);
  const glow = mixRGB(atm.horizon, atm.zenith, up);
  return mixRGB(atm.fog, glow, smooth(0, ATMOSPHERE.hazeBand, y));
}
