import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { LIGHT_FADE, LightPool, type LightRequest } from '../src/core/lights/lightPool';

const req = (id: string, priority = 1, intensity = 10): LightRequest => ({ id, priority, intensity, x: 0, y: 1, z: 0, r: 1, g: 1, b: 1, distance: 10, decay: 2 });

describe('LightPool', () => {
  it('never lights more than its cap, for any sequence of requests', () => {
    fc.assert(fc.property(
      fc.integer({ min: 0, max: 4 }),
      fc.array(fc.array(fc.record({ id: fc.constantFrom('a', 'b', 'c', 'd', 'e', 'f'), p: fc.integer({ min: 0, max: 5 }), i: fc.double({ min: 0, max: 30, noNaN: true }) }), { maxLength: 8 }), { minLength: 1, maxLength: 30 }),
      (cap, frames) => {
        const pool = new LightPool(cap);
        for (const f of frames) {
          for (const r of f) pool.request(req(r.id, r.p, r.i));
          const slots = pool.resolve(1 / 60);
          if (slots.length !== cap) return false;
          if (slots.filter((s) => s.held).length > cap) return false;
          const ids = slots.filter((s) => s.held).map((s) => s.id);
          if (new Set(ids).size !== ids.length) return false; // one slot per id
          if (slots.some((s) => s.gain < 0 || s.gain > 1)) return false;
        }
        return true;
      },
    ));
  });

  it('a cap of zero hands out nothing', () => {
    const pool = new LightPool(0);
    pool.request(req('a'));
    expect(pool.resolve(0.016)).toHaveLength(0);
  });

  it('higher priority wins, brightness breaks ties', () => {
    const pool = new LightPool(1);
    pool.request(req('lamp', 1, 14));
    pool.request(req('muzzle', 3, 5));
    expect(pool.resolve(0.016).find((s) => s.held)?.id).toBe('muzzle');
    const p2 = new LightPool(1);
    p2.request(req('dim', 1, 5));
    p2.request(req('bright', 1, 9));
    expect(p2.resolve(0.016).find((s) => s.held)?.id).toBe('bright');
  });

  it('keeps a light in its slot while it still wins, and does not trade near-equal lights', () => {
    const pool = new LightPool(1);
    pool.request(req('a', 1, 10));
    pool.resolve(0.016);
    for (let i = 0; i < 20; i++) {
      pool.request(req('a', 1, 10));
      pool.request(req('b', 1, 10.5)); // slightly brighter, not by enough to take over
      expect(pool.resolve(0.016).find((s) => s.held)?.id).toBe('a');
    }
  });

  it('fades in and out over LIGHT_FADE seconds instead of popping', () => {
    const pool = new LightPool(1);
    const dt = 1 / 60;
    let gain = 0;
    for (let t = 0; t < LIGHT_FADE + 0.05; t += dt) { pool.request(req('a')); gain = pool.resolve(dt)[0].gain; }
    expect(gain).toBe(1);
    const first = pool.resolve(dt)[0];
    expect(first.held).toBe(false);
    expect(first.gain).toBeLessThan(1);
    expect(first.gain).toBeGreaterThan(0);
    for (let t = 0; t < LIGHT_FADE + 0.05; t += dt) pool.resolve(dt);
    expect(pool.resolve(dt)[0].gain).toBe(0);
  });

  it('ignores requests with no intensity and replaces a repeated id', () => {
    const pool = new LightPool(2);
    pool.request(req('a', 1, 0));
    pool.request(req('b', 1, 4));
    pool.request(req('b', 1, 8));
    const held = pool.resolve(0.016).filter((s) => s.held);
    expect(held).toHaveLength(1);
    expect(held[0].intensity).toBe(8);
  });
});
