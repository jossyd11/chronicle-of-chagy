import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { AIR, AirState } from '../src/core/movement/airMovement';

type Op = { k: 'jump' } | { k: 'step'; dt: number; held: boolean };
const opArb: fc.Arbitrary<Op> = fc.oneof(
  fc.constant<Op>({ k: 'jump' }),
  fc.record({ k: fc.constant('step' as const), dt: fc.oneof(fc.double({ min: 0, max: 0.2 }), fc.constant(NaN), fc.constant(-1), fc.constant(Infinity)), held: fc.boolean() }),
);

describe('air movement (jump and levitate)', () => {
  it('never goes below the ground or absurdly high, and the meter stays within 0..1, for any inputs', () => {
    fc.assert(fc.property(fc.array(opArb, { maxLength: 300 }), (ops) => {
      const a = new AirState();
      for (const op of ops) {
        if (op.k === 'jump') a.jump();
        else a.step(op.dt, op.held);
        expect(a.y).toBeGreaterThanOrEqual(0);
        expect(a.y).toBeLessThan(AIR.levitateHeight + 1);
        expect(Number.isFinite(a.y) && Number.isFinite(a.vy)).toBe(true);
        expect(a.energy).toBeGreaterThanOrEqual(0);
        expect(a.energy).toBeLessThanOrEqual(1);
      }
    }));
  });

  it('can only jump from the ground', () => {
    const a = new AirState();
    expect(a.jump()).toBe(true);
    a.step(0.05, false);
    expect(a.jump()).toBe(false); // already airborne: no double jump
  });

  it('a plain jump lands by itself after the expected airtime, at the expected height', () => {
    const a = new AirState();
    a.jump();
    let t = 0;
    let apex = 0;
    let landed = false;
    while (t < 3 && !landed) {
      landed = a.step(1 / 60, false) !== null;
      apex = Math.max(apex, a.y);
      t += 1 / 60;
    }
    expect(landed).toBe(true);
    expect(apex).toBeCloseTo((AIR.jumpSpeed ** 2) / (2 * AIR.gravity), 1);
    expect(t).toBeCloseTo((2 * AIR.jumpSpeed) / AIR.gravity, 1);
    expect(a.grounded).toBe(true);
  });

  it('jump height and airtime do not depend on the frame rate', () => {
    const heights: number[] = [];
    for (const fps of [20, 30, 60, 144, 240]) {
      const a = new AirState();
      a.jump();
      let apex = 0;
      let landed = false;
      for (let i = 0; i < fps * 3 && !landed; i++) { landed = a.step(1 / fps, false) !== null; apex = Math.max(apex, a.y); }
      expect(landed).toBe(true);
      heights.push(apex);
    }
    const truth = (AIR.jumpSpeed ** 2) / (2 * AIR.gravity);
    // the sampled apex can only miss the true peak by the last partial frame; it must be close at every rate
    for (const h of heights) expect(Math.abs(h - truth)).toBeLessThan(0.05);
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(0.05);
  });

  it('a quick tap is a plain jump: holding the key for a few frames does not cut it short', () => {
    const apexFor = (tapFrames: number): number => {
      const a = new AirState();
      a.jump();
      let apex = 0;
      for (let i = 0; i < 200; i++) { a.step(1 / 60, i < tapFrames); apex = Math.max(apex, a.y); }
      return apex;
    };
    const plain = apexFor(0);
    for (const frames of [1, 4, 8, 11]) expect(apexFor(frames)).toBeCloseTo(plain, 6); // under 0.2 s
    expect(apexFor(40)).toBeGreaterThan(plain + 0.5); // a real hold does lift higher
  });

  it('levitation only begins after the hold delay', () => {
    const a = new AirState();
    a.jump();
    const frames = Math.floor(AIR.levitateHoldDelay * 60) - 2;
    for (let i = 0; i < frames; i++) a.step(1 / 60, true);
    expect(a.levitating).toBe(false);
    for (let i = 0; i < 6; i++) a.step(1 / 60, true);
    expect(a.levitating).toBe(true);
  });

  it('reports a landing exactly once per airtime', () => {
    fc.assert(fc.property(fc.array(fc.boolean(), { minLength: 1, maxLength: 400 }), (holds) => {
      const a = new AirState();
      let airtimes = 0;
      let landings = 0;
      for (const h of holds) {
        if (a.grounded && h) { if (a.jump()) airtimes += 1; }
        if (a.step(1 / 60, h) !== null) landings += 1;
      }
      expect(landings).toBeLessThanOrEqual(airtimes);
      expect(landings).toBeGreaterThanOrEqual(airtimes - 1); // at most the final airtime is still in flight
    }));
  });

  it('holding rises to the hover height, then holds it while the meter drains', () => {
    const a = new AirState();
    a.jump();
    for (let i = 0; i < 90; i++) a.step(1 / 60, true);
    expect(a.levitating).toBe(true);
    expect(a.y).toBeGreaterThan(AIR.levitateHeight - 0.4);
    expect(a.y).toBeLessThan(AIR.levitateHeight + 0.4);
    const e1 = a.energy;
    for (let i = 0; i < 30; i++) a.step(1 / 60, true);
    expect(a.energy).toBeLessThan(e1);
  });

  it('drains to empty and then falls; it cannot levitate again until it has touched down and recharged', () => {
    const a = new AirState();
    a.jump();
    let t = 0;
    while (a.energy > 0 && t < 10) { a.step(1 / 60, true); t += 1 / 60; }
    expect(a.energy).toBe(0);
    expect(t).toBeCloseTo(1 / AIR.levitateDrain, 0); // roughly the full-meter duration
    // out of energy: holding no longer helps and it comes down
    let landed = false;
    for (let i = 0; i < 240 && !landed; i++) landed = a.step(1 / 60, true) !== null;
    expect(landed).toBe(true);
    expect(a.levitating).toBe(false);
    // recharges only on the ground
    const before = a.energy;
    for (let i = 0; i < 60; i++) a.step(1 / 60, false);
    expect(a.energy).toBeGreaterThan(before);
  });

  it('does not recharge in the air', () => {
    const a = new AirState();
    a.jump();
    for (let i = 0; i < 30; i++) a.step(1 / 60, true); // spend some
    const e = a.energy;
    for (let i = 0; i < 20; i++) a.step(1 / 60, false); // still airborne, not holding
    expect(a.energy).toBe(e);
  });

  it('will not start levitating from a sliver of meter', () => {
    const a = new AirState();
    a.energy = AIR.levitateMinEnergy - 0.01;
    a.jump();
    for (let i = 0; i < 30; i++) a.step(1 / 60, true);
    expect(a.levitating).toBe(false);
  });

  it('a fall from levitation height is a ground-pound; a plain jump is not', () => {
    const plain = new AirState();
    plain.jump();
    let ev = null;
    for (let i = 0; i < 200 && !ev; i++) ev = plain.step(1 / 60, false);
    expect(ev?.pound).toBe(false);

    const high = new AirState();
    high.jump();
    for (let i = 0; i < 60; i++) high.step(1 / 60, true);
    let landing = null;
    for (let i = 0; i < 300 && !landing; i++) landing = high.step(1 / 60, false);
    expect(landing?.pound).toBe(true);
    expect(landing!.apex).toBeGreaterThanOrEqual(AIR.poundHeight);
  });

  it('ground attacks pass underneath only while clearly off the ground', () => {
    const a = new AirState();
    expect(a.clearsGround).toBe(false);
    a.jump();
    for (let i = 0; i < 90; i++) a.step(1 / 60, true);
    expect(a.clearsGround).toBe(true);
    a.reset();
    expect(a.clearsGround).toBe(false);
    expect(a.energy).toBe(1);
  });

  it('ignores bad frame times without corrupting state', () => {
    const a = new AirState();
    a.jump();
    for (const dt of [NaN, -3, 0, Infinity]) expect(a.step(dt, true)).toBeNull();
    expect(a.y).toBeGreaterThanOrEqual(0);
    expect(Number.isFinite(a.vy)).toBe(true);
  });
});
