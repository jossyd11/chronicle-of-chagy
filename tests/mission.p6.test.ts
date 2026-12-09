import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { Rng } from '../src/core/rng';
import { CHARGE_RADIUS, RIFT_DRAIN_RADIUS, RiftDefense } from '../src/core/mission/riftDefense';
import { PICKUP_RADIUS, Salvage } from '../src/core/mission/salvage';
import { Demolition } from '../src/core/mission/demolition';
import { BossHunt, SLAM_MIN_WINDUP, WindupEdge } from '../src/core/mission/bossHunt';
import { ringPoints } from '../src/core/mission/place';
import { pickTemplate } from '../src/core/mission/pick';
import { EXTENDED_MISSION_ORDER, MISSION_DEFS, MissionDirector, missionLine } from '../src/core/missions';
import { ECONOMY } from '../src/core/economy/config';
import { TEMPLATES } from '../src/core/mission/templates';

const NONE = { navmesh: false, vfx: false, cosmeticPhysics: false };
const VFX = { navmesh: true, vfx: true, cosmeticPhysics: false };

describe('ringPoints', () => {
  it('is deterministic, in range, and spread round the circle', () => {
    fc.assert(fc.property(fc.integer(), fc.integer({ min: 2, max: 8 }), (seed, n) => {
      const a = ringPoints(new Rng(seed), { x: 3, z: -4 }, n, 10, 20);
      const b = ringPoints(new Rng(seed), { x: 3, z: -4 }, n, 10, 20);
      expect(a).toEqual(b);
      for (const p of a) { const d = Math.hypot(p.x - 3, p.z + 4); expect(d).toBeGreaterThanOrEqual(10 - 1e-9); expect(d).toBeLessThanOrEqual(20 + 1e-9); }
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) expect(Math.hypot(a[i].x - a[j].x, a[i].z - a[j].z)).toBeGreaterThan(0.5);
    }));
  });
});

describe('RiftDefense', () => {
  const mk = (): RiftDefense => new RiftDefense({ x: 0, z: 0 }, 40, 3, new Rng(3));

  it('charges while CHAGY stands close, sends pulses at the stabilizer, and wins at full charge', () => {
    const r = mk();
    let spawned = 0;
    for (let t = 0; t < 200 && r.state !== 'won'; t += 0.25) {
      for (const q of r.update(0.25, CHARGE_RADIUS - 1, 0)) { spawned += q.count; expect(q.target).toEqual({ x: 0, z: 0 }); expect(q.tag).toBe('riftDefense'); }
    }
    expect(r.state).toBe('won');
    expect(r.charge).toBe(100);
    expect(r.pulses).toBeGreaterThanOrEqual(3);
    expect(spawned).toBeGreaterThan(0);
  });

  it('does not charge while CHAGY is away, and leaks the charge it had', () => {
    const r = mk();
    for (let t = 0; t < 20; t += 0.25) r.update(0.25, 3, 0);
    const had = r.charge;
    expect(had).toBeGreaterThan(0);
    for (let t = 0; t < 10; t += 0.25) r.update(0.25, CHARGE_RADIUS + 5, 0);
    expect(r.charge).toBeLessThan(had);
    expect(r.charge).toBeGreaterThanOrEqual(0);
  });

  it('loses when enemies stand at the stabilizer long enough; integrity never goes below zero', () => {
    const r = mk();
    for (let i = 0; i < 600 && r.state !== 'lost'; i++) r.update(0.1, 3, 5);
    expect(r.state).toBe('lost');
    expect(r.integrity).toBe(0);
    expect(r.update(1, 3, 5)).toEqual([]);
    expect(RIFT_DRAIN_RADIUS).toBeGreaterThan(0);
  });

  it('never changes state once won or lost (property)', () => {
    fc.assert(fc.property(fc.array(fc.tuple(fc.double({ min: 0, max: 0.5, noNaN: true }), fc.double({ min: 0, max: 30, noNaN: true }), fc.integer({ min: 0, max: 8 })), { maxLength: 300 }), (steps) => {
      const r = mk();
      let ended: string | null = null;
      for (const [dt, d, n] of steps) {
        r.update(dt, d, n);
        expect(r.charge).toBeGreaterThanOrEqual(0);
        expect(r.charge).toBeLessThanOrEqual(100);
        expect(r.integrity).toBeGreaterThanOrEqual(0);
        if (ended) expect(r.state).toBe(ended);
        else if (r.state === 'won' || r.state === 'lost') ended = r.state;
      }
    }));
  });
});

describe('Salvage', () => {
  it('collects crates by walking onto them, adds time, and wins when all are in', () => {
    const s = new Salvage({ x: 0, z: 0 }, 4, new Rng(7));
    const start = s.timeLeft;
    let ambush = 0;
    for (const c of [...s.crates]) {
      const out = s.update(0.1, { x: c.x, z: c.z });
      ambush += out.length;
      expect(s.lastPicked.length).toBe(1);
    }
    expect(s.state).toBe('won');
    expect(s.collected).toBe(4);
    expect(s.timeLeft).toBeGreaterThan(start);
    expect(ambush).toBe(1); // the third crate wakes one ambush
  });

  it('a crate is picked up once, and only from close by', () => {
    const s = new Salvage({ x: 0, z: 0 }, 4, new Rng(7));
    const c = s.crates[0];
    s.update(0.1, { x: c.x + PICKUP_RADIUS + 0.5, z: c.z });
    expect(s.collected).toBe(0);
    s.update(0.1, { x: c.x, z: c.z });
    s.update(0.1, { x: c.x, z: c.z });
    expect(s.collected).toBe(1);
    expect(s.isTaken(0)).toBe(true);
  });

  it('runs out of time', () => {
    const s = new Salvage({ x: 0, z: 0 }, 4, new Rng(7));
    for (let i = 0; i < 2000 && s.state === 'running'; i++) s.update(0.1, { x: 999, z: 999 });
    expect(s.state).toBe('lost');
    expect(s.timeLeft).toBe(0);
  });
});

describe('Demolition', () => {
  it('wins when every rig is down, loses on the clock, and the count never exceeds the rigs', () => {
    const d = new Demolition({ x: 0, z: 0 }, 3, new Rng(2));
    expect(d.rigs.length).toBe(3);
    d.onRigDown(); d.onRigDown();
    expect(d.state).toBe('running');
    d.onRigDown(); d.onRigDown();
    expect(d.state).toBe('won');
    expect(d.down).toBe(3);
    const l = new Demolition({ x: 0, z: 0 }, 3, new Rng(2));
    for (let i = 0; i < 4000 && l.state === 'running'; i++) l.update(0.1);
    expect(l.state).toBe('lost');
    l.onRigDown();
    expect(l.state).toBe('lost');
  });
});

describe('BossHunt and WindupEdge', () => {
  it('wins when the boss goes down and loses on the clock', () => {
    const b = new BossHunt();
    b.update(10);
    b.onBossDown();
    expect(b.state).toBe('won');
    expect(b.progress).toBe(1);
    const l = new BossHunt();
    for (let i = 0; i < 4000 && l.state === 'running'; i++) l.update(0.1);
    expect(l.state).toBe('lost');
  });

  it('flags the start of each long wind-up exactly once, and ignores short ones', () => {
    const e = new WindupEdge();
    const hits: boolean[] = [];
    for (const w of [0, 0.9, 0.7, 0.4, 0, 0, 0.9, 0.5, 0]) hits.push(e.step(w, 0.9));
    expect(hits.filter(Boolean).length).toBe(2);
    expect(hits[1]).toBe(true);
    const s = new WindupEdge();
    expect(s.step(0.5, 0.5)).toBe(false);
    expect(SLAM_MIN_WINDUP).toBeGreaterThan(0.5);
  });
});

describe('the effect contracts in the director', () => {
  it('need the effects capability, and become a simpler contract without it', () => {
    for (const [kind, fb] of [['riftDefense', 'defend'], ['salvage', 'hunt'], ['demolition', 'hunt'], ['bossHunt', 'hunt']] as const) {
      expect(pickTemplate(kind, 'industrial', 4, NONE)).toMatchObject({ kind: fb, degraded: true });
      expect(pickTemplate(kind, 'industrial', 4, { navmesh: true, vfx: false, cosmeticPhysics: false })).toMatchObject({ kind: fb, degraded: true });
      expect(pickTemplate(kind, 'industrial', 4, VFX)).toMatchObject({ kind, degraded: false });
    }
  });

  it('never relieve Time Debt, and have a reward rule in the economy', () => {
    for (const k of ['riftDefense', 'salvage', 'demolition', 'bossHunt'] as const) {
      expect(MISSION_DEFS[k].debtRelief).toBe(0);
      const t = TEMPLATES.find((x) => x.kind === k)!;
      expect(ECONOMY.mission.rules[t.rewardRuleId]).toBeDefined();
    }
  });

  it('roll with a seeded spec, the same for the same run seed, and a line the HUD can show', () => {
    const roll = (seed: number): { kind: string; spec: unknown; line: string }[] => {
      const d = new MissionDirector(new Rng(4));
      d.setOrder(EXTENDED_MISSION_ORDER);
      d.setSeed(seed);
      d.setCapabilities(VFX);
      const out: { kind: string; spec: unknown; line: string }[] = [];
      for (let i = 0; i < EXTENDED_MISSION_ORDER.length; i++) {
        d.update(20, 4, 'industrial', 0, 0, 2);
        out.push({ kind: d.current!.def.kind, spec: d.current!.spec, line: missionLine(d.current!) });
        d.current!.complete = true;
        d.claim();
      }
      return out;
    };
    const a = roll(11);
    expect(a).toEqual(roll(11));
    expect(a.map((x) => x.kind)).toEqual(expect.arrayContaining(['riftDefense', 'salvage', 'demolition', 'bossHunt']));
    const rift = a.find((x) => x.kind === 'riftDefense')!;
    expect((rift.spec as { duration: number }).duration).toBeGreaterThan(0);
    expect(rift.line).toContain('CHARGE');
    expect(a.find((x) => x.kind === 'salvage')!.line).toContain('CRATES');
    expect(a.find((x) => x.kind === 'demolition')!.line).toContain('RIGS');
  });
});
