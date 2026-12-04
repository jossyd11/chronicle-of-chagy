import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { Rng } from '../src/core/rng';
import { Arsenal, WEAPONS } from '../src/core/weapons';
import { TimeDebt } from '../src/core/timeDebt';
import { Flow, FLOW_AWARD_EVERY, FLOW_WINDOW } from '../src/core/flow';
import {
  DropDirector, FIRST_ECHO_KILLS, MAX_ORBS, PITY_SECONDS, POWERUPS, POWERUP_IDS, PowerUps, STACK_CAP, rollPowerUp,
  type PowerUpId,
} from '../src/core/powerups';

const id = fc.constantFrom(...POWERUP_IDS);

describe('P8 power-up timers: bounded, decreasing, and they report expiry exactly once', () => {
  const op = fc.oneof(
    fc.record({ k: fc.constant('act' as const), id }),
    fc.record({ k: fc.constant('tick' as const), dt: fc.double({ min: 0, max: 8, noNaN: true }) }),
  );
  it('holds for any sequence of activations and ticks', () => {
    fc.assert(
      fc.property(fc.array(op, { maxLength: 120 }), (ops) => {
        const p = new PowerUps();
        for (const o of ops) {
          if (o.k === 'act') {
            const r = p.activate(o.id);
            if (POWERUPS[o.id].duration <= 0) {
              expect(r).toBe('instant');
              expect(p.isActive(o.id)).toBe(false);
            } else expect(p.isActive(o.id)).toBe(true);
          } else {
            const before = Object.fromEntries(POWERUP_IDS.map((i) => [i, p.remaining(i)])) as Record<PowerUpId, number>;
            const expired = p.update(o.dt);
            for (const i of POWERUP_IDS) {
              expect(p.remaining(i)).toBeLessThanOrEqual(before[i]);
              expect(p.remaining(i)).toBeGreaterThanOrEqual(0);
              expect(expired.includes(i)).toBe(before[i] > 0 && p.remaining(i) === 0);
            }
          }
          for (const i of POWERUP_IDS) expect(p.remaining(i)).toBeLessThanOrEqual(POWERUPS[i].duration * STACK_CAP + 1e-9);
        }
      }),
    );
  });
});

describe('P9 flow: counts consecutive hits, awards every Nth, breaks on damage or a gap', () => {
  it('awards exactly on multiples of FLOW_AWARD_EVERY while hits stay inside the window', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 60 }), (n) => {
        const f = new Flow();
        let awards = 0;
        for (let i = 1; i <= n; i++) {
          const r = f.hit();
          expect(r.count).toBe(i);
          expect(r.award).toBe(i % FLOW_AWARD_EVERY === 0);
          if (r.award) awards++;
          f.update(FLOW_WINDOW * 0.5);
        }
        expect(awards).toBe(Math.floor(n / FLOW_AWARD_EVERY));
        expect(f.best).toBe(n);
      }),
    );
  });

  it('restarts after a gap or a break, and the score multiplier is capped', () => {
    const f = new Flow();
    f.hit(); f.hit(); f.hit();
    expect(f.update(FLOW_WINDOW + 0.1)).toBe(true);
    expect(f.hit().count).toBe(1);
    f.breakStreak();
    expect(f.hit().count).toBe(1);
    for (let i = 0; i < 100; i++) f.hit();
    expect(f.multiplier()).toBeLessThanOrEqual(1.8 + 1e-9);
    expect(f.multiplier()).toBeGreaterThanOrEqual(1);
  });
});

describe('P10 drops: valid, paced, and the first Echo Shadow always shows up', () => {
  it('rollPowerUp only returns real power-ups and honours exclusions', () => {
    fc.assert(
      fc.property(fc.integer(), fc.array(id, { maxLength: 4 }), (seed, exclude) => {
        const rng = new Rng(seed);
        const got = rollPowerUp(rng, exclude);
        expect(POWERUP_IDS).toContain(got);
        if (exclude.length < POWERUP_IDS.length) expect(exclude).not.toContain(got);
      }),
    );
  });

  it('hands out the first Echo Shadow by kill FIRST_ECHO_KILLS of wave 1', () => {
    fc.assert(
      fc.property(fc.integer(), (seed) => {
        const d = new DropDirector(new Rng(seed));
        d.reset(0);
        let echoAt = -1;
        for (let k = 1; k <= FIRST_ECHO_KILLS; k++) {
          const r = d.onKill('scrapper', k * 0.5, 1, 0);
          if (r === 'echo' && echoAt < 0) echoAt = k;
        }
        expect(echoAt).toBeGreaterThan(0);
        expect(echoAt).toBeLessThanOrEqual(FIRST_ECHO_KILLS);
      }),
    );
  });

  it('a kill after the pity timer always drops, unless the field is full', () => {
    fc.assert(
      fc.property(fc.integer(), fc.constantFrom('scrapper', 'drone', 'brute'), (seed, kind) => {
        const d = new DropDirector(new Rng(seed));
        d.reset(0);
        expect(d.onKill(kind, PITY_SECONDS + 1, 3, 0)).not.toBeNull();
        expect(d.onKill(kind, PITY_SECONDS * 3, 3, MAX_ORBS)).toBeNull();
      }),
    );
  });

  it('brutes always drop when there is room', () => {
    const d = new DropDirector(new Rng(1));
    d.reset(0);
    for (let i = 0; i < 20; i++) expect(d.onKill('brute', i, 3, 0)).not.toBeNull();
  });
});

describe('Overclock options on the Arsenal', () => {
  it('fires faster and spends no ammo when free', () => {
    const debt = new TimeDebt();
    const a = new Arsenal();
    a.materialize('pistol', debt, 0);
    a.cooldown = 0;
    const ammo = a.ammo;
    expect(a.consumeShot({ rate: 0.5, free: true })).toBe('pistol');
    expect(a.ammo).toBe(ammo);
    expect(a.cooldown).toBeCloseTo(WEAPONS.pistol.fireInterval * 0.5, 9);
  });
});

import { Shatterable, SHATTER_TIME, SCATTER_TIME, REASSEMBLE_TIME } from '../src/core/shatter';
import { instability, riftCount, insideAny, MAX_RIFTS } from '../src/core/world';
import { GRADES, gradeFor, mixRGB } from '../src/core/grade';

describe('P11 shatter: only intact glass is solid, and broken glass always repairs itself', () => {
  it('walks through every phase exactly once and ends solid', () => {
    const s = new Shatterable();
    expect(s.solid).toBe(true);
    expect(s.shatter()).toBe(true);
    expect(s.shatter()).toBe(false);
    const seen: string[] = [];
    let t = 0;
    while (!s.solid && t < 60) {
      expect(s.solid).toBe(false);
      const ev = s.update(0.05);
      if (ev) seen.push(ev);
      t += 0.05;
    }
    expect(seen).toEqual(['scattered', 'reassembling', 'restored']);
    expect(t).toBeGreaterThanOrEqual(SHATTER_TIME + SCATTER_TIME + REASSEMBLE_TIME - 0.1);
  });

  it('is never solid unless intact, for any sequence of operations', () => {
    fc.assert(
      fc.property(fc.array(fc.oneof(fc.constant('break' as const), fc.double({ min: 0, max: 3, noNaN: true })), { maxLength: 80 }), (ops) => {
        const s = new Shatterable();
        for (const o of ops) {
          if (o === 'break') s.shatter();
          else s.update(o, 1 + (o % 3));
          expect(s.solid).toBe(s.phase === 'intact');
          expect(s.progress()).toBeGreaterThanOrEqual(0);
          expect(s.progress()).toBeLessThanOrEqual(1);
        }
      }),
    );
  });
});

describe('P12 world: instability is bounded and monotone, rifts grow with wave and instability', () => {
  it('holds over the full input range', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true }),
        fc.integer({ min: 0, max: 40 }), fc.integer({ min: 0, max: 40 }),
        fc.integer({ min: 0, max: 9 }), fc.integer({ min: 0, max: 9 }),
        (d1, d2, p1, p2, m1, m2) => {
          const [dl, dh] = d1 <= d2 ? [d1, d2] : [d2, d1];
          const [pl, ph] = p1 <= p2 ? [p1, p2] : [p2, p1];
          const [ml, mh] = m1 <= m2 ? [m1, m2] : [m2, m1];
          const lo = instability(dl, pl, ml);
          const hi = instability(dh, ph, mh);
          expect(lo).toBeGreaterThanOrEqual(0);
          expect(hi).toBeLessThanOrEqual(1);
          expect(hi).toBeGreaterThanOrEqual(lo - 1e-12);
        },
      ),
    );
  });

  it('opens no rifts in wave 1 and never more than the maximum', () => {
    for (let w = -2; w <= 9; w++) {
      for (const i of [0, 0.3, 0.7, 1]) {
        const n = riftCount(w, i);
        expect(n).toBeGreaterThanOrEqual(0);
        expect(n).toBeLessThanOrEqual(MAX_RIFTS);
        if (w < 2) expect(n).toBe(0);
        expect(riftCount(w + 1, i)).toBeGreaterThanOrEqual(n);
        expect(riftCount(w, Math.min(1, i + 0.2))).toBeGreaterThanOrEqual(n);
      }
    }
    expect(insideAny(0, 0, [{ x: 1, z: 0, r: 2 }])).toBe(true);
    expect(insideAny(5, 0, [{ x: 1, z: 0, r: 2 }])).toBe(false);
  });

  it('every chapter has a grade and mixing stays between its ends', () => {
    for (let w = 1; w <= 5; w++) expect(GRADES[w].name.length).toBeGreaterThan(0);
    expect(gradeFor(99)).toBe(GRADES[5]);
    expect(gradeFor(-3)).toBe(GRADES[1]);
    fc.assert(
      fc.property(fc.double({ min: -1, max: 2, noNaN: true }), (t) => {
        const m = mixRGB(GRADES[1].horizon, GRADES[5].horizon, t);
        for (let c = 0; c < 3; c++) {
          const lo = Math.min(GRADES[1].horizon[c], GRADES[5].horizon[c]);
          const hi = Math.max(GRADES[1].horizon[c], GRADES[5].horizon[c]);
          expect(m[c]).toBeGreaterThanOrEqual(lo - 1e-9);
          expect(m[c]).toBeLessThanOrEqual(hi + 1e-9);
        }
      }),
    );
  });
});
