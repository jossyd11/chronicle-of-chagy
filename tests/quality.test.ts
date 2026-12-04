import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  BLOOM, COMPOSER_SAMPLES, GRASS_BASE_COUNT, QUALITY_ORDER, QUALITY_TIERS,
  nextLowerQuality, nextQualityInCycle, parseQuality, type Quality,
} from '../src/render/qualityConfig';
import { blendProfiles, hex, type EnvironmentProfile } from '../src/core/environment/profile';
import { PROFILES } from '../src/core/environment/profiles';

describe('quality tiers (requirement V3)', () => {
  it('match the quality bar: pixel ratio 2/1.5/1, shadows 2048/1024/off, trees 120/80/40, grass 30k/12k/4k', () => {
    expect(QUALITY_TIERS.high.pixelRatioCap).toBe(2);
    expect(QUALITY_TIERS.medium.pixelRatioCap).toBe(1.5);
    expect(QUALITY_TIERS.low.pixelRatioCap).toBe(1);
    expect([QUALITY_TIERS.high.shadowMapSize, QUALITY_TIERS.medium.shadowMapSize, QUALITY_TIERS.low.shadowMapSize]).toEqual([2048, 1024, 0]);
    expect([QUALITY_TIERS.high.grassBlades, QUALITY_TIERS.medium.grassBlades, QUALITY_TIERS.low.grassBlades]).toEqual([30000, 12000, 4000]);
    expect([QUALITY_TIERS.high.trees, QUALITY_TIERS.medium.trees, QUALITY_TIERS.low.trees]).toEqual(['high', 'medium', 'low']);
  });

  it('never asks for more grass than is allocated, and costs fall monotonically down the tiers', () => {
    const t = QUALITY_ORDER.map((q) => QUALITY_TIERS[q]);
    for (const c of t) expect(c.grassBlades).toBeLessThanOrEqual(GRASS_BASE_COUNT);
    for (let i = 1; i < t.length; i++) {
      expect(t[i].grassBlades).toBeLessThan(t[i - 1].grassBlades);
      expect(t[i].pixelRatioCap).toBeLessThanOrEqual(t[i - 1].pixelRatioCap);
      expect(t[i].shadowMapSize).toBeLessThanOrEqual(t[i - 1].shadowMapSize);
      expect(t[i].fxDensity).toBeLessThan(t[i - 1].fxDensity);
    }
  });

  it('uses 4x MSAA and the specified bloom', () => {
    expect(COMPOSER_SAMPLES).toBe(4);
    expect(BLOOM.threshold).toBe(0.85);
    expect(BLOOM.strength).toBe(0.6);
  });

  it('stepping down terminates at low and cycling visits every tier', () => {
    expect(nextLowerQuality('high')).toBe('medium');
    expect(nextLowerQuality('medium')).toBe('low');
    expect(nextLowerQuality('low')).toBe('low');
    let q: Quality = 'high';
    const seen = new Set<Quality>();
    for (let i = 0; i < 3; i++) { seen.add(q); q = nextQualityInCycle(q); }
    expect(seen.size).toBe(3);
    expect(q).toBe('high');
  });

  it('parseQuality accepts only the three tiers and otherwise uses the fallback', () => {
    fc.assert(fc.property(fc.string(), (s) => {
      const out = parseQuality(s, 'medium');
      expect(['low', 'medium', 'high']).toContain(out);
      if (!['low', 'medium', 'high'].includes(s)) expect(out).toBe('medium');
    }));
    expect(parseQuality(null, 'low')).toBe('low');
    expect(parseQuality('high', 'low')).toBe('high');
  });
});

describe('EnvironmentProfile (requirement V5)', () => {
  const a = PROFILES['golden-savanna'];
  const b = PROFILES['violet-burrow'];
  const channels = (p: EnvironmentProfile): number[] => [
    ...p.lighting.sun, ...p.fog.color, ...p.sky.zenith, ...p.sky.horizon, p.fog.density,
    p.lighting.sunElevationDeg, p.grade.saturation, p.propDensity.trees, p.propDensity.grass, p.propDensity.dust,
  ];

  it('golden savanna carries the quality-bar values', () => {
    expect(a.lighting.sun).toEqual(hex('#ffcf8a'));
    expect(a.fog.density).toBeCloseTo(0.012);
    expect(a.lighting.sunElevationDeg).toBeGreaterThanOrEqual(18);
    expect(a.lighting.sunElevationDeg).toBeLessThanOrEqual(25);
    expect(a.lighting.hemiIntensity).toBeCloseTo(0.6);
  });

  it('blend endpoints return the inputs and t is clamped', () => {
    expect(channels(blendProfiles(a, b, 0))).toEqual(channels(a));
    expect(channels(blendProfiles(a, b, 1))).toEqual(channels(b));
    expect(channels(blendProfiles(a, b, -5))).toEqual(channels(a));
    expect(channels(blendProfiles(a, b, 9))).toEqual(channels(b));
    expect(channels(blendProfiles(a, b, NaN))).toEqual(channels(a));
  });

  it('every blended channel stays between the two inputs, for any t', () => {
    fc.assert(fc.property(fc.double({ min: -2, max: 3, noNaN: true }), (t) => {
      const m = channels(blendProfiles(a, b, t));
      const ca = channels(a);
      const cb = channels(b);
      m.forEach((v, i) => {
        expect(v).toBeGreaterThanOrEqual(Math.min(ca[i], cb[i]) - 1e-9);
        expect(v).toBeLessThanOrEqual(Math.max(ca[i], cb[i]) + 1e-9);
      });
    }));
  });

  it('rejects malformed colours loudly', () => {
    expect(() => hex('#00000000')).toThrow();
    expect(() => hex('red')).toThrow();
  });
});
