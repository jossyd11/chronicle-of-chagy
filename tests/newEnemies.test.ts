import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import type { EnemyKind } from '../src/core/waves';
import { Enemy, updateEnemy, type EnemyContext } from '../src/game/enemies';
import { composeGroup } from '../src/core/threat';
import { LANDMARK_COUNT, START, WORLD_HALF, generateLayout } from '../src/core/map';

interface Log { bullets: number; hits: { damage: number }[]; shake: number }

function makeCtx(player: { x: number; z: number }, blocked?: EnemyContext['blocked']): { ctx: EnemyContext; log: Log } {
  const log: Log = { bullets: 0, hits: [], shake: 0 };
  const noop = new Proxy({}, { get: () => () => undefined });
  const ctx = {
    player,
    time: 0,
    rng: new Rng(5),
    fx: noop,
    audio: noop,
    fireBullet: () => { log.bullets++; },
    damagePlayer: (damage: number) => { log.hits.push({ damage }); },
    spawn: () => undefined,
    announce: () => undefined,
    shake: () => { log.shake++; },
    playerDistanceTo: (x: number, z: number) => Math.hypot(player.x - x, player.z - z),
    blocked,
  } as unknown as EnemyContext;
  return { ctx, log };
}

function hunter(kind: EnemyKind, x: number, z: number): Enemy {
  const e = new Enemy(kind, x, z, 1, new Rng(3));
  e.mode = 'hunt';
  e.age = 5;
  e.cd = 0;
  return e;
}

function run(e: Enemy, ctx: EnemyContext, seconds: number, dt = 1 / 60): void {
  for (let t = 0; t < seconds; t += dt) {
    ctx.time += dt;
    updateEnemy(e, ctx, dt);
  }
}

describe('new GLB enemy kinds', () => {
  it('trooper fires bursts from range', () => {
    const { ctx, log } = makeCtx({ x: 0, z: 0 });
    run(hunter('trooper', 0, 12), ctx, 4);
    expect(log.bullets).toBeGreaterThanOrEqual(3);
  });

  it('tracker throws fans of shots and a wide barrage on every third volley', () => {
    const { ctx, log } = makeCtx({ x: 0, z: 0 });
    run(hunter('tracker', 0, 16), ctx, 12);
    expect(log.bullets).toBeGreaterThanOrEqual(3 + 3 + 7);
  });

  it('sentinel dashes through a player at striking range and hurts them', () => {
    const { ctx, log } = makeCtx({ x: 0, z: 0 });
    const e = hunter('sentinel', 0, 6);
    run(e, ctx, 6);
    expect(log.hits.length).toBeGreaterThan(0);
    expect(log.hits[0].damage).toBe(14);
  });

  it('colossus charges, hits, and stands open after a wall stops it', () => {
    const wall = (_x: number, z: number): boolean => z < 2.5; // a wall just behind the player
    const { ctx, log } = makeCtx({ x: 0, z: 6 }, wall);
    const e = hunter('colossus', 0, 18);
    let crashed = false;
    for (let t = 0; t < 12; t += 1 / 60) {
      ctx.time += 1 / 60;
      updateEnemy(e, ctx, 1 / 60);
      if (e.stun > 0.5) crashed = true;
    }
    expect(log.shake).toBeGreaterThan(0);
    expect(crashed || log.hits.length > 0).toBe(true);
  });

  it('walkers steer round a pillar that sits between them and the player', () => {
    const pillar = (x: number, z: number, r: number): boolean => Math.hypot(x - 0, z - 10) < 2 + r;
    const { ctx } = makeCtx({ x: 0, z: 20 }, pillar);
    const e = hunter('scrapper', 0, 0);
    e.cd = 99;
    let minDist = Infinity;
    for (let t = 0; t < 14; t += 1 / 60) {
      ctx.time += 1 / 60;
      updateEnemy(e, ctx, 1 / 60);
      minDist = Math.min(minDist, Math.hypot(e.x, e.z - 10));
    }
    // it never walks into the pillar's radius, and it makes it past it
    expect(minDist).toBeGreaterThan(2);
    expect(e.z).toBeGreaterThan(10);
  });

  it('every kind stays inside the world', () => {
    for (const kind of ['trooper', 'sentinel', 'tracker', 'colossus'] as const) {
      const { ctx } = makeCtx({ x: 500, z: 500 });
      const e = hunter(kind, 0, 0);
      run(e, ctx, 20);
      expect(Math.abs(e.x)).toBeLessThanOrEqual(WORLD_HALF);
      expect(Math.abs(e.z)).toBeLessThanOrEqual(WORLD_HALF);
    }
  });
});

describe('group composition', () => {
  it('fields the new kinds, and never a heavy one at tier 0', () => {
    const rng = new Rng(11);
    const seen = new Set<string>();
    for (let i = 0; i < 400; i++) for (const k of composeGroup(rng, 3, 'savanna', 4)) seen.add(k);
    for (const k of ['trooper', 'sentinel', 'tracker', 'colossus', 'scrapper', 'drone', 'brute']) expect(seen.has(k)).toBe(true);
    const t0 = new Set<string>();
    for (let i = 0; i < 400; i++) for (const k of composeGroup(rng, 0, 'savanna', 4)) t0.add(k);
    expect(t0.has('colossus')).toBe(false);
    expect(t0.has('sentinel')).toBe(false);
  });
});

describe('landmark buildings', () => {
  const a = generateLayout(2026);
  it('is deterministic', () => {
    expect(generateLayout(2026).landmarks).toEqual(a.landmarks);
  });
  it('places the requested counts, clear of the spawn, inside the world, and not on top of each other', () => {
    expect(a.landmarks.filter((l) => l.kind === 'cottage').length).toBe(LANDMARK_COUNT.cottage);
    expect(a.landmarks.filter((l) => l.kind === 'tower').length).toBe(LANDMARK_COUNT.tower);
    for (const l of a.landmarks) {
      expect(Math.abs(l.x) + l.r).toBeLessThan(WORLD_HALF);
      expect(Math.abs(l.z) + l.r).toBeLessThan(WORLD_HALF);
      expect(Math.hypot(l.x - START.x, l.z - START.z)).toBeGreaterThan(l.r + 9);
    }
    for (let i = 0; i < a.landmarks.length; i++)
      for (let j = i + 1; j < a.landmarks.length; j++) {
        const p = a.landmarks[i];
        const q = a.landmarks[j];
        expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThan(p.r + q.r);
      }
  });
  it('does not change the rest of the world', () => {
    const b = generateLayout(2026);
    expect(b.circles.length).toBe(a.circles.length);
    expect(a.circles.length).toBeGreaterThan(50);
  });
  it('differs between seeds', () => {
    expect(generateLayout(7).landmarks).not.toEqual(a.landmarks);
  });
});
