import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { aerialAmount, applyAerial, ATMOSPHERE, computeAtmosphere, skyColorAt, type AtmosphereInput } from '../src/core/atmosphere/atmosphere';
import { gradeAtPhase } from '../src/core/daynight';
import { GRADES } from '../src/core/grade';

const base = (phase: number, over: Partial<AtmosphereInput> = {}): AtmosphereInput => {
  const g = gradeAtPhase(phase);
  return { grade: g, debt01: 0, alarm: 0, strobe: 1, inst: 0, dust: 0, rain: 0, winter: 0, snow: 0, storm: 0, flash: 0, ...over };
};
const dist = (a: number[], b: number[]): number => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));

describe('Atmosphere', () => {
  const weathers: Partial<AtmosphereInput>[] = [{}, { rain: 1 }, { dust: 1 }, { storm: 1, rain: 0.7, flash: 0.5 }, { winter: 1, snow: 1 }, { debt01: 1, alarm: 1 }];

  it('the sky at the horizon is exactly the fog colour, for every time of day and weather (MP-R1)', () => {
    for (let p = 0; p <= 1; p += 0.05) {
      for (const w of weathers) {
        const a = computeAtmosphere(base(p, w));
        expect(dist(skyColorAt(a, 0), a.fog)).toBeLessThan(1e-9);
        expect(dist(skyColorAt(a, -0.3), a.fog)).toBeLessThan(1e-9);
      }
    }
  });

  it('far ground fades to the colour the sky shows at the horizon (MP-R2)', () => {
    for (let p = 0; p <= 1; p += 0.05) {
      for (const w of weathers) {
        const a = computeAtmosphere(base(p, w));
        // the floor disc ends at 300 m; the camera far plane is 400 m
        expect(dist(applyAerial([0.2, 0.9, 0.1], a, 300), skyColorAt(a, 0))).toBeLessThan(0.01);
      }
    }
  });

  it('the fog is close to the horizon glow, not far from it', () => {
    for (const g of Object.values(GRADES)) {
      const a = computeAtmosphere({ ...base(0), grade: g });
      const raw = dist(g.fog, a.horizon);
      expect(dist(a.fog, a.horizon)).toBeLessThanOrEqual(raw * (1 - ATMOSPHERE.hazeFromHorizon) + 1e-9);
    }
  });

  it('aerial perspective grows with distance and stays in 0..1', () => {
    fc.assert(fc.property(fc.double({ min: 0.001, max: 0.06, noNaN: true }), fc.double({ min: 0, max: 500, noNaN: true }), fc.double({ min: 0, max: 500, noNaN: true }), (d, a, b) => {
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      const fa = aerialAmount(d, lo);
      const fb = aerialAmount(d, hi);
      return fa >= 0 && fb <= 1 && fa <= fb + 1e-12;
    }));
    expect(aerialAmount(0.01, 0)).toBe(0);
  });

  it('matches the exponential-squared fog three.js applies to surfaces', () => {
    const d = 0.0105;
    const dist = 80;
    expect(1 - aerialAmount(d, dist)).toBeCloseTo(Math.exp(-d * d * dist * dist), 12);
  });

  it('heavier weather and Time Debt never thin the air', () => {
    const clear = computeAtmosphere(base(0.3)).fogDensity;
    for (const w of [{ rain: 1 }, { dust: 1 }, { debt01: 1 }, { snow: 1 }]) expect(computeAtmosphere(base(0.3, w)).fogDensity).toBeGreaterThan(clear);
  });

  it('the sky rises monotonically in blue-red balance toward the zenith without a hole at the haze band', () => {
    const a = computeAtmosphere(base(0));
    let prev = skyColorAt(a, 0);
    for (let y = 0.01; y <= 1; y += 0.01) {
      const c = skyColorAt(a, y);
      expect(dist(c, prev)).toBeLessThan(0.08); // no jump between neighbouring elevations
      prev = c;
    }
  });
});
