import { describe, expect, it } from 'vitest';
import { RIFT_PLACE, pickRiftSpot, riftSite, type RiftWorld } from '../src/core/rift/placement';
import { MESA } from '../src/core/worldConsts';

const R = RIFT_PLACE.radius;

function world(ground: (x: number, z: number) => number, extra: Partial<RiftWorld> = {}): RiftWorld {
  return { ground, blocked: () => false, water: () => false, dome: () => false, inWorld: () => true, ...extra };
}

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

describe('rift placement', () => {
  it('accepts flat open ground, level and at the ground height', () => {
    const s = riftSite(world(() => 1.5), 10, 10, R, 1.5)!;
    expect(s).not.toBeNull();
    expect(s.y).toBeCloseTo(1.5, 6);
    expect(s.ny).toBeCloseTo(1, 6);
  });

  it('tilts to a gentle slope and refuses a steep one', () => {
    const gentle = riftSite(world((x) => x * 0.05), 0, 0, R, 0)!;
    expect(gentle).not.toBeNull();
    expect(gentle.nx).toBeLessThan(0);
    expect(Math.hypot(gentle.nx, gentle.ny, gentle.nz)).toBeCloseTo(1, 9);
    expect(riftSite(world((x) => x * 0.35), 0, 0, R, 0)).toBeNull();
  });

  it('refuses a rim that varies more than half a metre', () => {
    // a bump on one side only: flat slope overall, but the rim is uneven
    const bumpy = world((x, z) => (Math.hypot(x - R * 1.1, z) < 1 ? 0.8 : 0));
    expect(riftSite(bumpy, 0, 0, R, 0)).toBeNull();
  });

  it('refuses water, colliders, the Dome and the world edge', () => {
    const flat = () => 0;
    expect(riftSite(world(flat, { water: (x) => x > 2 }), 0, 0, R, 0)).toBeNull();
    expect(riftSite(world(flat, { blocked: () => true }), 0, 0, R, 0)).toBeNull();
    expect(riftSite(world(flat, { dome: () => true }), 0, 0, R, 0)).toBeNull();
    expect(riftSite(world(flat, { inWorld: () => false }), 0, 0, R, 0)).toBeNull();
  });

  it('refuses ledges CHAGY cannot walk to', () => {
    expect(riftSite(world(() => 6), 0, 0, R, 0)).toBeNull();
    expect(riftSite(world(() => 2.5), 0, 0, R, 0)).not.toBeNull();
  });

  it('allows the flat plateau but never near its lip', () => {
    const plateau = world(() => MESA.h);
    expect(riftSite(plateau, MESA.x, MESA.z, R, MESA.h)).not.toBeNull();
    const nearLip = MESA.z - MESA.hd + R + RIFT_PLACE.lipClear - 0.5;
    expect(riftSite(plateau, MESA.x, nearLip, R, MESA.h)).toBeNull();
    const clearOfLip = MESA.z - MESA.hd + R + RIFT_PLACE.lipClear + 0.5;
    expect(riftSite(plateau, MESA.x, clearOfLip, R, MESA.h)).not.toBeNull();
  });

  it('picks the same spot for the same seed, inside the ring and away from other rifts', () => {
    const w = world(() => 0);
    const a = pickRiftSpot(w, seeded(7), 0, 0, []);
    const b = pickRiftSpot(w, seeded(7), 0, 0, []);
    expect(a).toEqual(b);
    const d = Math.hypot(a!.x, a!.z);
    expect(d).toBeGreaterThanOrEqual(RIFT_PLACE.near);
    expect(d).toBeLessThanOrEqual(RIFT_PLACE.far);
    for (let i = 0; i < 20; i++) {
      const o = pickRiftSpot(w, seeded(i + 1), 0, 0, [a!]);
      if (o) expect(Math.hypot(o.x - a!.x, o.z - a!.z)).toBeGreaterThanOrEqual(RIFT_PLACE.spacing);
    }
  });

  it('gives up when nothing in the ring works', () => {
    expect(pickRiftSpot(world(() => 0, { water: () => true }), seeded(3), 0, 0, [])).toBeNull();
  });
});
