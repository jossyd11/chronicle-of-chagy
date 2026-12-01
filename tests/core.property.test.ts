import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { ReplayBuffer, type Pose } from '../src/core/replayBuffer';
import { EchoEventLog, type EchoEvent } from '../src/core/echoEvents';
import { BACKLASH_RESET, DEBT_MAX, TimeDebt, stageOf } from '../src/core/timeDebt';
import { FINAL_WAVE, THREAT, waveComposition } from '../src/core/waves';
import { applyDamage, damageDealtMultiplier, damageTakenMultiplier } from '../src/core/combat';

const pose = (x: number, z: number): Pose => ({ x, z, facing: 0, speed: 0, dashing: false });

// Increasing timestamps built from positive gaps.
const gaps = fc.array(fc.double({ min: 0.001, max: 0.1, noNaN: true }), { minLength: 3, maxLength: 120 });

describe('P1 replay: readDelayed(d) equals the pose recorded d seconds ago', () => {
  it('holds for linear motion at any delay inside the retained window', () => {
    fc.assert(
      fc.property(
        gaps,
        fc.double({ min: -20, max: 20, noNaN: true }),
        fc.double({ min: -20, max: 20, noNaN: true }),
        fc.double({ min: 0, max: 0.5, noNaN: true }),
        (dts, vx, vz, delay) => {
          const buf = new ReplayBuffer(2.5, 10_000);
          let t = 0;
          buf.push(t, pose(0, 0));
          for (const dt of dts) {
            t += dt;
            buf.push(t, pose(vx * t, vz * t));
          }
          fc.pre(t - delay >= buf.oldestTime);
          const p = buf.readDelayed(delay)!;
          expect(p.x).toBeCloseTo(vx * (t - delay), 6);
          expect(p.z).toBeCloseTo(vz * (t - delay), 6);
        },
      ),
    );
  });

  it('returns the oldest sample when asked for more history than exists', () => {
    const buf = new ReplayBuffer();
    buf.push(0, pose(3, 4));
    buf.push(0.1, pose(5, 6));
    expect(buf.readDelayed(10)).toMatchObject({ x: 3, z: 4 });
    expect(new ReplayBuffer().readDelayed(0.5)).toBeNull();
  });
});

describe('P2 replay: memory stays bounded', () => {
  it('never holds more than maxSamples or more than capacitySeconds of history', () => {
    fc.assert(
      fc.property(fc.array(fc.double({ min: 0.0005, max: 0.3, noNaN: true }), { maxLength: 1500 }), (dts) => {
        const buf = new ReplayBuffer(2, 200);
        let t = 0;
        for (const dt of dts) {
          t += dt;
          buf.push(t, pose(t, 0));
          expect(buf.size).toBeLessThanOrEqual(200);
          if (buf.size > 1) expect(buf.latestTime - buf.oldestTime).toBeLessThanOrEqual(2 + 1e-9);
        }
      }),
    );
  });
});

describe('P3 echo events: delivered exactly once, in order, never early', () => {
  it('drains each event at t + delay and not before', () => {
    fc.assert(
      fc.property(
        fc.array(fc.double({ min: 0, max: 0.2, noNaN: true }), { minLength: 1, maxLength: 80 }),
        fc.array(fc.double({ min: 0.001, max: 0.3, noNaN: true }), { minLength: 1, maxLength: 80 }),
        (eventGaps, pollGaps) => {
          const log = new EchoEventLog(0.5);
          const events: EchoEvent[] = [];
          let t = 0;
          for (const g of eventGaps) {
            t += g;
            const e: EchoEvent = { t, kind: 'fire', x: 0, z: 0, dir: 0, weapon: 'pistol' };
            events.push(e);
            log.push(e);
          }
          const got: EchoEvent[] = [];
          let now = 0;
          for (const g of pollGaps) {
            now += g;
            for (const e of log.drainDue(now)) {
              expect(e.t + 0.5).toBeLessThanOrEqual(now);
              got.push(e);
            }
          }
          const due = events.filter((e) => e.t + 0.5 <= now);
          expect(got).toEqual(due);
          expect(log.pending).toBe(events.length - due.length);
        },
      ),
    );
  });
});

describe('P4 time debt: bounded and monotone', () => {
  const op = fc.oneof(
    fc.record({ k: fc.constant('add' as const), v: fc.double({ min: -50, max: 150, noNaN: true }) }),
    fc.record({ k: fc.constant('reduce' as const), v: fc.double({ min: -50, max: 150, noNaN: true }) }),
    fc.record({ k: fc.constant('tick' as const), v: fc.double({ min: 0, max: 10, noNaN: true }) }),
  );

  it('value stays within [0, DEBT_MAX) after any sequence of operations', () => {
    fc.assert(
      fc.property(fc.array(op, { maxLength: 200 }), (ops) => {
        const d = new TimeDebt();
        for (const o of ops) {
          if (o.k === 'add') d.add(o.v);
          else if (o.k === 'reduce') d.reduce(o.v);
          else d.update(o.v);
          expect(d.value).toBeGreaterThanOrEqual(0);
          expect(d.value).toBeLessThan(DEBT_MAX);
        }
      }),
    );
  });

  it('stage never decreases as the value rises', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 100, noNaN: true }), fc.double({ min: 0, max: 100, noNaN: true }), (a, b) => {
        const [lo, hi] = a <= b ? [a, b] : [b, a];
        expect(stageOf(lo)).toBeLessThanOrEqual(stageOf(hi));
      }),
    );
  });

  it('adding debt below the ceiling never lowers it', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 60, noNaN: true }), fc.double({ min: 0, max: 39, noNaN: true }), (start, inc) => {
        const d = new TimeDebt();
        d.add(start);
        const before = d.value;
        d.add(inc);
        expect(d.value).toBeGreaterThanOrEqual(before);
      }),
    );
  });
});

describe('P5 backlash: fires exactly when the ceiling is reached, then resets', () => {
  it('returns true iff the sum reaches DEBT_MAX, and lands on BACKLASH_RESET', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 99, noNaN: true }), fc.double({ min: 0.001, max: 200, noNaN: true }), (start, inc) => {
        const d = new TimeDebt();
        d.add(start);
        const before = d.value;
        const backlash = d.add(inc);
        expect(backlash).toBe(before + inc >= DEBT_MAX);
        if (backlash) {
          expect(d.value).toBe(BACKLASH_RESET);
          expect(d.backlashes).toBe(1 + (start >= DEBT_MAX ? 1 : 0));
        }
      }),
    );
  });
});

describe('P6 waves: threat never falls and only the last wave has the boss', () => {
  it('holds for every wave number, including out-of-range input', () => {
    for (let n = 1; n < FINAL_WAVE; n++) {
      expect(waveComposition(n + 1).threat).toBeGreaterThanOrEqual(waveComposition(n).threat);
    }
    fc.assert(
      fc.property(fc.integer({ min: -5, max: 50 }), (n) => {
        const w = waveComposition(n);
        expect(w.isBoss).toBe(w.number === FINAL_WAVE);
        expect(w.spawns.some((s) => s.kind === 'maru')).toBe(w.isBoss);
        expect(w.threat).toBe(w.spawns.reduce((s, x) => s + THREAT[x.kind] * x.count, 0));
      }),
    );
  });
});

describe('P7 damage: HP never goes negative and damage never heals', () => {
  it('holds for any hp and damage', () => {
    fc.assert(
      fc.property(fc.double({ min: -10, max: 1000, noNaN: true }), fc.double({ min: -100, max: 1000 }), (hp, dmg) => {
        const r = applyDamage(hp, dmg);
        expect(r.hp).toBeGreaterThanOrEqual(0);
        expect(r.hp).toBeLessThanOrEqual(Math.max(hp, 0));
        expect(r.dealt).toBeGreaterThanOrEqual(0);
        expect(r.hp + r.dealt).toBeCloseTo(Math.max(hp, 0), 6);
      }),
    );
  });

  it('debt multipliers grow with stage', () => {
    for (const s of [0, 1, 2] as const) {
      expect(damageDealtMultiplier((s + 1) as 1 | 2 | 3)).toBeGreaterThanOrEqual(damageDealtMultiplier(s));
      expect(damageTakenMultiplier((s + 1) as 1 | 2 | 3)).toBeGreaterThanOrEqual(damageTakenMultiplier(s));
    }
  });
});
