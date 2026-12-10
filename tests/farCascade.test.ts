import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { FAR_BAND_START, FAR_MIN_INSTANCE_RADIUS, FAR_MIN_RADIUS, FAR_BAND_END, castsInFarCascade, type CasterInfo } from '../src/core/shadow/farCascade';

const mesh = (o: Partial<CasterInfo>): CasterInfo => ({ skinned: false, instanced: false, radius: 1, distance: 60, ...o });

describe('far cascade casters', () => {
  it('keeps terrain, buildings and large casters at any distance', () => {
    expect(castsInFarCascade(mesh({ radius: FAR_MIN_RADIUS, distance: 70 }))).toBe(true);
    expect(castsInFarCascade(mesh({ radius: 50, distance: 5 }))).toBe(true);
  });

  it('keeps characters and small props only in the band where the far cascade is the one sampled', () => {
    expect(castsInFarCascade(mesh({ skinned: true, radius: 0.1, distance: FAR_BAND_START - 1 }))).toBe(false); // the near cascade has it
    expect(castsInFarCascade(mesh({ skinned: true, radius: 0.1, distance: FAR_BAND_START }))).toBe(true);
    expect(castsInFarCascade(mesh({ skinned: true, radius: 0.1, distance: FAR_BAND_END }))).toBe(true);
    expect(castsInFarCascade(mesh({ skinned: true, radius: 0.1, distance: FAR_BAND_END + 1 }))).toBe(false); // too small to see
    expect(castsInFarCascade(mesh({ radius: 1.2, distance: 5 }))).toBe(false);
    expect(castsInFarCascade(mesh({ radius: 1.2, distance: 30 }))).toBe(true);
    expect(castsInFarCascade(mesh({ radius: 1.2, distance: 80 }))).toBe(false);
  });

  it('instanced sets are judged by one instance: trees stay, rocks go', () => {
    expect(castsInFarCascade(mesh({ instanced: true, radius: FAR_MIN_INSTANCE_RADIUS }))).toBe(true);
    expect(castsInFarCascade(mesh({ instanced: true, radius: 1, distance: 10 }))).toBe(false);
  });

  it('an unknown size is kept, and an explicit opt-out always wins', () => {
    expect(castsInFarCascade(mesh({ radius: -1 }))).toBe(true);
    expect(castsInFarCascade(mesh({ instanced: true, radius: -1 }))).toBe(true);
    expect(castsInFarCascade(mesh({ instanced: true, radius: 100, optOut: true }))).toBe(false);
  });

  it('a bigger mesh is kept wherever a smaller one is (property)', () => {
    fc.assert(fc.property(
      fc.double({ min: 0, max: 200, noNaN: true }), fc.double({ min: 0, max: 200, noNaN: true }),
      fc.double({ min: 0, max: 150, noNaN: true }), fc.boolean(), fc.boolean(),
      (r1, r2, d, inst, skin) => {
        const [lo, hi] = r1 <= r2 ? [r1, r2] : [r2, r1];
        if (skin && !inst) return; // a character is judged by distance, never by size
        if (castsInFarCascade({ skinned: skin, instanced: inst, radius: lo, distance: d })) {
          expect(castsInFarCascade({ skinned: skin, instanced: inst, radius: hi, distance: d })).toBe(true);
        }
      },
    ));
  });
});
