import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { FALLS_AUDIO, RIPPLE, RippleField, WAKE, WakeEmitter, fallsMix, ringHeight, rippleStrength, waterAt, waterLayout } from '../src/core/water';
import { getTerrain } from '../src/core/terrain';

const coord = fc.double({ min: -200, max: 200, noNaN: true });

describe('ripples', () => {
  it('an event decays and is exactly calm after its life', () => {
    expect(rippleStrength(0.1, 0)).toBeCloseTo(0.1, 9);
    expect(rippleStrength(0.1, RIPPLE.life)).toBe(0);
    expect(rippleStrength(0.1, RIPPLE.life + 10)).toBe(0);
    expect(rippleStrength(0.1, -1)).toBe(0);
    expect(rippleStrength(Number.NaN, 1)).toBe(0);
    fc.assert(fc.property(fc.double({ min: 0, max: RIPPLE.life - 0.01, noNaN: true }), fc.double({ min: 0.001, max: 1, noNaN: true }), (t, d) => {
      expect(rippleStrength(0.2, t + d)).toBeLessThanOrEqual(rippleStrength(0.2, t));
    }));
  });

  it('the ring crest travels outward at the ripple speed', () => {
    const age = 2;
    const R = age * RIPPLE.speed;
    expect(ringHeight(0.1, age, R)).toBeCloseTo(0.1 / Math.sqrt(1 + R), 9);
    expect(Math.abs(ringHeight(0.1, age, R + 3))).toBeLessThan(1e-6);
    expect(ringHeight(0, age, R)).toBe(0);
  });

  it('the surface stays bounded however many events pile up', () => {
    const f = new RippleField();
    fc.assert(fc.property(fc.array(fc.tuple(coord, coord, fc.double({ min: 0, max: 5, noNaN: true })), { maxLength: 60 }), coord, coord, (evs, x, z) => {
      f.clear();
      for (const [ex, ez, a] of evs) f.add(ex, ez, a, 0);
      expect(Math.abs(f.heightAt(x, z, 0.5))).toBeLessThanOrEqual(RIPPLE.max);
    }));
  });

  it('a new event takes the weakest slot and dead slots pack as strength 0', () => {
    const f = new RippleField();
    f.setSlots(2);
    f.add(0, 0, 0.2, 0);
    f.add(5, 5, 0.01, 0);
    f.add(9, 9, 0.1, 0.1);
    // the weak one (5, 5) was replaced, the strong one kept
    expect([f.events[0], f.events[4]]).toEqual([0, 9]);
    const out = new Float32Array(RIPPLE.max * 4);
    f.pack(out, RIPPLE.life + 1);
    for (let i = 0; i < RIPPLE.max; i++) expect(out[i * 4 + 3]).toBe(0);
    expect(f.slots).toBe(2);
  });

  it('ignores bad input', () => {
    const f = new RippleField();
    f.add(Number.NaN, 0, 0.1, 0);
    f.add(0, 0, RIPPLE.minAmp / 2, 0);
    expect(f.heightAt(0, 0, 0)).toBe(0);
  });
});

describe('wading', () => {
  it('lays a wake by distance, the same at any frame rate', () => {
    const count = (steps: number): number => {
      const w = new WakeEmitter();
      let n = 0;
      for (let i = 0; i <= steps; i++) w.update((i / steps) * 9, 0, 1.5 / steps, true, () => n++);
      return n;
    };
    const expected = Math.floor(9 / WAKE.spacing);
    for (const steps of [20, 90, 360]) expect(Math.abs(count(steps) - expected)).toBeLessThanOrEqual(1);
  });

  it('no wake out of the water, standing still, or across a teleport', () => {
    const w = new WakeEmitter();
    let n = 0;
    const emit = (): void => { n++; };
    w.update(0, 0, 0.016, false, emit);
    w.update(5, 0, 0.016, false, emit);
    w.update(5, 0, 0.016, true, emit);
    w.update(5, 0, 0.016, true, emit);
    w.update(50, 0, 0.016, true, emit);
    expect(n).toBe(0);
  });

  it('finds the pool and the stream, and dry ground is dry', () => {
    const hf = getTerrain();
    const L = waterLayout(hf);
    const pool = waterAt(L, hf, L.impact.x, L.impact.z);
    expect(pool?.inPool).toBe(true);
    expect(pool?.surface).toBeCloseTo(L.pool.y, 9);
    expect(pool!.depth).toBeGreaterThan(0.5);
    const mid = L.streamSurface[Math.floor(L.streamSurface.length / 2)];
    const stream = waterAt(L, hf, mid.x, mid.z);
    expect(stream?.inPool).toBe(false);
    expect(stream!.depth).toBeGreaterThan(0.1);
    expect(waterAt(L, hf, L.pool.x + 40, L.pool.z + 40)).toBeNull();
  });
});

describe('falls audio mix', () => {
  const right = { rightX: 1, rightZ: 0 };
  it('gain in 0..1, pan in -1..1, silent beyond the max distance', () => {
    const src = { x: 0, y: 0, z: 0 };
    fc.assert(fc.property(coord, coord, coord, (x, y, z) => {
      const m = fallsMix({ x, y, z, ...right }, src);
      expect(m.gain).toBeGreaterThanOrEqual(0);
      expect(m.gain).toBeLessThanOrEqual(1);
      expect(Math.abs(m.pan)).toBeLessThanOrEqual(1);
      if (Math.hypot(x, y, z) >= FALLS_AUDIO.maxDist) expect(m.gain).toBe(0);
    }));
  });

  it('louder up close, half at the half distance, and on the correct side', () => {
    const src = { x: 0, y: 0, z: 0 };
    expect(fallsMix({ x: 0, y: 0, z: FALLS_AUDIO.half, ...right }, src).gain).toBeCloseTo(0.5, 6);
    expect(fallsMix({ x: 0, y: 0, z: 5, ...right }, src).gain).toBeGreaterThan(fallsMix({ x: 0, y: 0, z: 30, ...right }, src).gain);
    // the falls lie to the listener's right
    expect(fallsMix({ x: -20, y: 0, z: 0, ...right }, src).pan).toBeGreaterThan(0.5);
  });

  it('reuses the out object', () => {
    const out = { gain: 0, pan: 0, lowpass: 0 };
    expect(fallsMix({ x: 3, y: 0, z: 4, ...right }, { x: 0, y: 0, z: 0 }, out)).toBe(out);
  });
});
