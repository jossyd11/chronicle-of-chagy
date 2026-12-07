import { describe, expect, it } from 'vitest';
import { SCENIC, ScenicFraming, angleTo, type ScenicInput } from '../src/core/camera/scenicFraming';
import { screenToWorld } from '../src/core/camera/cameraRig';

const POOL = { x: SCENIC.pool.x, z: SCENIC.pool.z - 4 };
const FAR = { x: SCENIC.pool.x, z: SCENIC.pool.z - 40 };
const DT = 1 / 60;

/** Runs `n` frames, feeding the camera yaw back each frame like the game does. */
function run(s: ScenicFraming, n: number, at: { x: number; z: number; y?: number }, yaw: { v: number }, extra: Partial<ScenicInput> = {}): number[] {
  const steps: number[] = [];
  for (let i = 0; i < n; i++) {
    const step = s.update({ x: at.x, z: at.z, y: at.y ?? 0, dt: DT, yaw: yaw.v, hold: false, off: false, moving: false, clearAt: () => true, ...extra });
    yaw.v += step;
    steps.push(step);
  }
  return steps;
}

describe('scenic waterfall framing', () => {
  it('swings to face the falls near the pool, never faster than the cap', () => {
    const s = new ScenicFraming();
    const yaw = { v: 0 };
    const steps = run(s, 60 * 8, POOL, yaw);
    expect(s.active).toBe(true);
    expect(Math.abs(angleTo(yaw.v, SCENIC.yaw))).toBeLessThan(1e-3);
    for (const st of steps) expect(Math.abs(st) / DT).toBeLessThanOrEqual(SCENIC.maxRate + 1e-9);
    // it eases in: the first frame is far slower than the cap
    expect(Math.abs(steps[0]) / DT).toBeLessThan(SCENIC.maxRate * 0.1);
    expect(s.settle).toBe(1);
  });

  it('does nothing away from the falls', () => {
    const s = new ScenicFraming();
    const yaw = { v: 0.3 };
    run(s, 120, FAR, yaw);
    expect(yaw.v).toBe(0.3);
    expect(s.active).toBe(false);
  });

  it('hands back exactly what it added when CHAGY leaves', () => {
    const s = new ScenicFraming();
    const yaw = { v: 0.4 };
    run(s, 60 * 8, POOL, yaw);
    run(s, 60 * 8, FAR, yaw);
    expect(yaw.v).toBeCloseTo(0.4, 4);
    expect(s.applied).toBe(0);
  });

  it('has hysteresis at the edge of the zone', () => {
    const s = new ScenicFraming();
    const yaw = { v: 0 };
    const between = { x: SCENIC.pool.x, z: SCENIC.pool.z - (SCENIC.enterR + SCENIC.exitR) / 2 };
    run(s, 10, between, yaw);
    expect(s.active).toBe(false);
    run(s, 10, POOL, yaw);
    expect(s.active).toBe(true);
    run(s, 10, between, yaw);
    expect(s.active).toBe(true);
  });

  it('a hand turn takes over at once and stays off until CHAGY leaves and the cooldown passes', () => {
    const s = new ScenicFraming();
    const yaw = { v: 0 };
    run(s, 60, POOL, yaw);
    const held = yaw.v;
    s.manual();
    const after = run(s, 60 * 10, POOL, yaw);
    expect(after.every((st) => st === 0)).toBe(true);
    expect(yaw.v).toBe(held); // nothing is handed back: the view is the player's
    run(s, 60 * (SCENIC.cooldown + 1), FAR, yaw);
    run(s, 60 * 8, POOL, yaw);
    expect(s.active).toBe(true);
  });

  it('freezes while held (sniping, fast driving, downed, cinematic, rift slow-time)', () => {
    const s = new ScenicFraming();
    const yaw = { v: 0 };
    run(s, 60, POOL, yaw);
    const v = yaw.v;
    const st = run(s, 120, POOL, yaw, { hold: true });
    expect(st.every((x) => x === 0)).toBe(true);
    expect(yaw.v).toBe(v);
  });

  it('is fully off under reduced motion', () => {
    const s = new ScenicFraming();
    const yaw = { v: 0 };
    const st = run(s, 600, POOL, yaw, { off: true });
    expect(st.every((x) => x === 0)).toBe(true);
    expect(s.active).toBe(false);
  });

  it('does not start when the swing path is blocked, and lets go when its target is', () => {
    const s = new ScenicFraming();
    const yaw = { v: 0 };
    run(s, 60, POOL, yaw, { clearAt: (y) => Math.abs(angleTo(y, angleTo(0, SCENIC.yaw) / 2)) > 0.4 });
    expect(s.active).toBe(false);
    expect(yaw.v).toBe(0);
    const t = new ScenicFraming();
    const y2 = { v: 0 };
    run(t, 30, POOL, y2);
    expect(t.active).toBe(true);
    run(t, 60, POOL, y2, { clearAt: (y) => Math.abs(angleTo(y, SCENIC.yaw)) > 0.1 });
    expect(t.active).toBe(false);
  });

  it('on the plateau only near the lip and only when high up', () => {
    const s = new ScenicFraming();
    const yaw = { v: 0 };
    run(s, 10, { ...SCENIC.lip, y: 0 }, yaw);
    expect(s.active).toBe(false);
    run(s, 10, { ...SCENIC.lip, y: SCENIC.lipMinY + 1 }, yaw);
    expect(s.active).toBe(true);
  });

  it('a held key or stick keeps its world direction through the whole swing', () => {
    for (const stick of [{ x: 0, z: -1 }, { x: 0.7, z: -0.7 }, { x: -1, z: 0 }]) {
      const s = new ScenicFraming();
      const yaw = { v: 0 };
      const start = screenToWorld(stick.x, stick.z, s.inputYaw(yaw.v, true));
      for (let i = 0; i < 60 * 8; i++) {
        yaw.v += s.update({ x: POOL.x, z: POOL.z, y: 0, dt: DT, yaw: yaw.v, hold: false, off: false, moving: true, clearAt: () => true });
        const w = screenToWorld(stick.x, stick.z, s.inputYaw(yaw.v, true));
        expect(w.x).toBeCloseTo(start.x, 6);
        expect(w.z).toBeCloseTo(start.z, 6);
      }
      // letting go hands the controls the camera's real yaw
      expect(s.inputYaw(yaw.v, false)).toBe(yaw.v);
    }
  });

  it('hand turns pass straight into the controls even mid-hold', () => {
    const s = new ScenicFraming();
    const yaw = { v: 0 };
    for (let i = 0; i < 60; i++) yaw.v += s.update({ x: POOL.x, z: POOL.z, y: 0, dt: DT, yaw: yaw.v, hold: false, off: false, moving: true, clearAt: () => true });
    const before = s.inputYaw(yaw.v, true);
    s.manual();
    yaw.v += 0.5; // the player drags
    expect(s.inputYaw(yaw.v, true)).toBeCloseTo(before + 0.5, 9);
  });

  it('survives junk time steps', () => {
    const s = new ScenicFraming();
    for (const dt of [NaN, -1, 0, Infinity]) expect(s.update({ x: POOL.x, z: POOL.z, y: 0, dt, yaw: 0, hold: false, off: false, moving: false, clearAt: () => true })).toBe(0);
  });
});
