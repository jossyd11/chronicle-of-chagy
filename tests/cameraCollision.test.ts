import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { CAMERA_COLLISION, CameraBoom, clearDistance, type CameraWorld } from '../src/core/camera/cameraCollision';
import { ColliderGrid } from '../src/core/colliders';
import { screenToWorld } from '../src/core/camera/cameraRig';

/** A world of axis-aligned boxes standing on a ground function, through the real ColliderGrid. */
function world(boxes: { x: number; z: number; hw: number; hd: number; h: number }[], ground: (x: number, z: number) => number = () => 0, circles: { x: number; z: number; r: number; h: number }[] = []): { w: CameraWorld; inside: (x: number, y: number, z: number) => boolean } {
  const grid = new ColliderGrid();
  for (const b of boxes) grid.addBox(b, ground(b.x, b.z));
  for (const c of circles) grid.addCircle(c, ground(c.x, c.z));
  return {
    w: {
      prop: (ox, oy, oz, dx, dz, slope, maxLen) => grid.rayHit3d(ox, oy, oz, dx, dz, slope, maxLen, CAMERA_COLLISION.minBlockerRadius),
      ground,
    },
    inside: (x, y, z) => boxes.some((b) => Math.abs(x - b.x) < b.hw && Math.abs(z - b.z) < b.hd && y < ground(b.x, b.z) + b.h) || y < ground(x, z),
  };
}

/** Lens offset of the play camera at yaw (behind and above CHAGY). */
const lensAt = (fx: number, fz: number, yaw: number, dist = 18.5, up = 11.3) => ({ x: fx + Math.sin(yaw) * dist, y: 1.2 + up, z: fz + Math.cos(yaw) * dist });

const settle = (boom: CameraBoom, w: CameraWorld, f: { x: number; y: number; z: number }, l: { x: number; y: number; z: number }, seconds = 3) => {
  let p = boom.update(w, f.x, f.y, f.z, l.x, l.y, l.z, 1 / 60);
  for (let t = 0; t < seconds; t += 1 / 60) p = boom.update(w, f.x, f.y, f.z, l.x, l.y, l.z, 1 / 60);
  return p;
};

describe('camera boom', () => {
  it('leaves an open view alone', () => {
    const { w } = world([]);
    const l = lensAt(0, 0, 0.3);
    const p = new CameraBoom().update(w, 0, 1.2, 0, l.x, l.y, l.z, 1 / 60);
    expect(p.blocked).toBe(false);
    expect(Math.hypot(p.x - l.x, p.y - l.y, p.z - l.z)).toBeLessThan(1e-6);
  });

  it('cranes over a low building behind CHAGY instead of entering it', () => {
    // a 14 m block from 4 m to 24 m behind CHAGY (south), around where the lens hangs
    const { w, inside } = world([{ x: 0, z: 14, hw: 10, hd: 10, h: 14 }]);
    const l = lensAt(0, 0, 0);
    expect(inside(l.x, l.y, l.z)).toBe(true); // where the lens would be is inside the block
    const p = settle(new CameraBoom(), w, { x: 0, y: 1.2, z: 0 }, l);
    expect(inside(p.x, p.y, p.z)).toBe(false);
    expect(p.crane).toBeGreaterThan(0);
    // most of the boom kept: a crane, not a squash against CHAGY
    expect(p.dist).toBeGreaterThan(0.8 * Math.hypot(l.x, l.y - 1.2, l.z));
  });

  it('a tower too tall to clear: the boom shortens to just short of the wall', () => {
    const { w, inside } = world([{ x: 0, z: 10, hw: 7, hd: 7, h: 96 }]);
    const l = lensAt(0, 0, 0);
    const p = settle(new CameraBoom(), w, { x: 0, y: 1.2, z: 0 }, l);
    expect(inside(p.x, p.y, p.z)).toBe(false);
    expect(p.z).toBeLessThan(3); // in front of the wall at z = 3
  });

  it('a cliff (terrain) behind CHAGY: the lens rises over it, never into the slope', () => {
    // ground rises to 9 m behind CHAGY (z > 4), like the Mesa's south wall
    const ground = (_x: number, z: number) => (z > 4 ? 9 : z > 2 ? (z - 2) * 4.5 : 0);
    const { w, inside } = world([], ground);
    const l = lensAt(0, 0, 0);
    const p = settle(new CameraBoom(), w, { x: 0, y: 1.2, z: 0 }, { ...l, y: Math.max(l.y, ground(l.x, l.z) + 1.5) });
    expect(inside(p.x, p.y, p.z)).toBe(false);
    expect(p.y).toBeGreaterThan(ground(p.x, p.z) + CAMERA_COLLISION.groundClear - 1e-6);
    // no 30 m top-down jump: the old terrain lift went as high as 32 m above CHAGY here
    expect(p.y - 1.2).toBeLessThan(26);
  });

  it('trees and props are not avoided (they are faded by the renderer)', () => {
    const { w } = world([], () => 0, [{ x: 0, z: 9, r: 2.4, h: 20 }]);
    const l = lensAt(0, 0, 0);
    const p = new CameraBoom().update(w, 0, 1.2, 0, l.x, l.y, l.z, 1 / 60);
    expect(p.blocked).toBe(false);
  });

  it('pull-in is immediate, the way back out eases', () => {
    const { w } = world([{ x: 0, z: 10, hw: 7, hd: 7, h: 96 }]);
    const boom = new CameraBoom();
    const f = { x: 0, y: 1.2, z: 0 };
    const blocked = lensAt(0, 0, 0);
    const open = lensAt(0, 0, Math.PI); // turned round: nothing behind
    settle(boom, w, f, open);
    const inNow = boom.update(w, f.x, f.y, f.z, blocked.x, blocked.y, blocked.z, 1 / 60);
    expect(inNow.z).toBeLessThan(3); // same frame
    settle(boom, w, f, blocked);
    const first = boom.update(w, f.x, f.y, f.z, open.x, open.y, open.z, 1 / 60);
    const full = Math.hypot(open.x, open.y - 1.2, open.z);
    expect(first.dist).toBeLessThan(full * 0.9); // not snapped back out
    const later = settle(boom, w, f, open, 4);
    expect(later.dist).toBeGreaterThan(full * 0.97);
  });

  it('property: the lens is never inside a building or under the ground, whatever the yaw and spot', () => {
    const boxes = [{ x: 0, z: 0, hw: 7, hd: 7, h: 96 }, { x: 20, z: 6, hw: 5, hd: 4, h: 14 }, { x: -16, z: -12, hw: 6, hd: 6, h: 30 }];
    const ground = (x: number, z: number) => Math.max(0, Math.sin(x * 0.08) * 6 + Math.cos(z * 0.06) * 3);
    const { w, inside } = world(boxes, ground);
    fc.assert(fc.property(
      fc.double({ min: -40, max: 40, noNaN: true }), fc.double({ min: -40, max: 40, noNaN: true }), fc.double({ min: -Math.PI, max: Math.PI, noNaN: true }),
      (x, z, yaw) => {
        if (inside(x, ground(x, z) + 1.2, z) || boxes.some((b) => Math.abs(x - b.x) < b.hw + 0.6 && Math.abs(z - b.z) < b.hd + 0.6)) return true;
        const fy = ground(x, z) + 1.2;
        const l = lensAt(x, z, yaw);
        const boom = new CameraBoom();
        for (let i = 0; i < 30; i++) {
          const p = boom.update(w, x, fy, z, l.x, Math.max(l.y + fy - 1.2, ground(l.x, l.z) + 1.5), l.z, 1 / 60);
          if (inside(p.x, p.y, p.z) || !Number.isFinite(p.x + p.y + p.z)) return false;
        }
        return true;
      },
    ), { numRuns: 200 });
  });

  it('never touches the yaw, so camera-relative controls do not turn', () => {
    // the boom moves the lens along the vertical plane of the asked-for offset only
    const { w } = world([{ x: 0, z: 9, hw: 10, hd: 5, h: 9 }]);
    for (const yaw of [0, 0.6, -0.6, 2.4]) {
      const l = lensAt(0, 0, yaw);
      const p = settle(new CameraBoom(), w, { x: 0, y: 1.2, z: 0 }, l);
      const got = Math.atan2(p.x, p.z);
      expect(Math.abs(Math.atan2(Math.sin(got - yaw), Math.cos(got - yaw)))).toBeLessThan(1e-6);
      // the input mapping depends only on yaw, which is unchanged
      const up = screenToWorld(0, -1, yaw);
      expect(Math.hypot(up.x + Math.sin(yaw), up.z + Math.cos(yaw))).toBeLessThan(1e-9);
    }
  });

  it('same inputs give the same result, and junk input stays finite', () => {
    const { w } = world([{ x: 0, z: 9, hw: 10, hd: 5, h: 9 }]);
    const l = lensAt(0, 0, 0);
    const a = settle(new CameraBoom(), w, { x: 0, y: 1.2, z: 0 }, l);
    const b = settle(new CameraBoom(), w, { x: 0, y: 1.2, z: 0 }, l);
    expect([a.x, a.y, a.z]).toEqual([b.x, b.y, b.z]);
    const j = new CameraBoom().update(w, 0, 1.2, 0, 0, 1.2, 0, NaN);
    expect(Number.isFinite(j.x + j.y + j.z)).toBe(true);
    expect(clearDistance(w, 0, 1.2, 0, 0, 1, 0, -1)).toBe(0);
  });
});
