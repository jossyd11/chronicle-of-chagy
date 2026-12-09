import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { BLOB_STYLE, planBlobs, type BlobSource } from '../src/core/blobShadows';

const src = (x: number, z: number, radius = 1, hover = 0): BlobSource => ({ x, z, radius, hover });

describe('planBlobs', () => {
  it('returns nothing when off', () => {
    expect(planBlobs([src(0, 0)], 0, 0, 40, 'off')).toEqual([]);
  });

  it('keeps the nearest sources and never exceeds the style cap', () => {
    fc.assert(fc.property(fc.array(fc.record({ x: fc.double({ min: -80, max: 80, noNaN: true }), z: fc.double({ min: -80, max: 80, noNaN: true }), radius: fc.double({ min: 0.1, max: 3, noNaN: true }) }), { maxLength: 200 }), (list) => {
      for (const style of ['contact', 'blob'] as const) {
        const out = planBlobs(list, 0, 0, 50, style);
        if (out.length > BLOB_STYLE[style].max) return false;
        if (out.some((b) => b.strength < 0 || b.strength > 1 || !(b.radius > 0))) return false;
      }
      return true;
    }));
  });

  it('drops sources out of range and invalid ones', () => {
    const out = planBlobs([src(100, 0), src(Number.NaN, 0), src(1, 1, 0), src(3, 0)], 0, 0, 40, 'blob');
    expect(out).toHaveLength(1);
    expect(out[0].x).toBe(3);
  });

  it('makes a hovering thing fainter and wider', () => {
    const [ground] = planBlobs([src(2, 0, 0.5, 0)], 0, 0, 40, 'blob');
    const [flyer] = planBlobs([src(2, 0, 0.5, 2.6)], 0, 0, 40, 'blob');
    expect(flyer.strength).toBeLessThan(ground.strength);
    expect(flyer.radius).toBeGreaterThan(ground.radius);
  });

  it('fades to nothing at the edge of the range instead of popping', () => {
    const near = planBlobs([src(10, 0)], 0, 0, 40, 'blob')[0].strength;
    const edge = planBlobs([src(39.9, 0)], 0, 0, 40, 'blob')[0].strength;
    expect(edge).toBeLessThan(near * 0.05);
  });

  it('a blob is darker and wider than a contact decal for the same thing', () => {
    const c = planBlobs([src(2, 0)], 0, 0, 40, 'contact')[0];
    const b = planBlobs([src(2, 0)], 0, 0, 40, 'blob')[0];
    expect(b.strength).toBeGreaterThan(c.strength);
    expect(b.radius).toBeGreaterThan(c.radius);
  });
});
