import { clamp, smoothstep } from './math';
import type { RegionWeights } from './map';

export const STORM_PERIOD = 210;

/** 0..1 global storm strength over time. Quiet most of the time, then a front rolls through. */
export function stormAt(seconds: number): number {
  const p = (((seconds % STORM_PERIOD) + STORM_PERIOD) % STORM_PERIOD) / STORM_PERIOD;
  return smoothstep(0.58, 0.66, p) * (1 - smoothstep(0.84, 0.92, p));
}

/**
 * Weather follows the player's district. The same front is a dust storm over the savanna and rain
 * in the glass city and on the coast. Streets stay wet for a while after the rain passes.
 */
export class Weather {
  rain = 0;
  dust = 0;
  wet = 0;
  /** Falling snow, 0..1. A light fall always drifts over Pure Winter; storms make it a blizzard. */
  snow = 0;
  /** Snow settled on the ground, 0..1. Builds while it snows, melts slowly in the warm. */
  settled = 0;

  /** `stormOverride` lets the storm controller drive the front; without it the old fixed cycle is used. */
  update(dt: number, seconds: number, w: RegionWeights, stormOverride?: number): void {
    const storm = stormOverride ?? stormAt(seconds);
    const cold = clamp(w.winter, 0, 1);
    const wetZone = clamp(w.city + w.coast * 0.9 + w.industrial * 0.2, 0, 1);
    const rainT = storm * wetZone * (1 - cold);
    const dustT = storm * (1 - wetZone) * (1 - w.dome * 0.7) * (1 - w.campus * 0.5) * (1 + w.desert * 1.4) * (1 - cold);
    const snowT = cold * (0.3 + 0.7 * storm);
    this.rain += (rainT - this.rain) * clamp(dt * 0.8, 0, 1);
    this.dust += (dustT - this.dust) * clamp(dt * 0.8, 0, 1);
    this.snow += (snowT - this.snow) * clamp(dt * 0.8, 0, 1);
    this.settled = clamp(this.settled + (this.snow > 0.2 ? dt * this.snow / 40 : -dt / 120), 0, 1);
    this.wet = clamp(this.wet + (this.rain > 0.25 ? dt / 20 : -dt / 90), 0, 1);
  }

  reset(): void {
    this.rain = this.dust = this.wet = this.snow = this.settled = 0;
  }
}
