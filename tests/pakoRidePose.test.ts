import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { twoBone } from '../src/render/ally/pakoRidePose';

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

describe('twoBone IK', () => {
  it('reaches a target in range: the chain ends on it, the joint bends toward the pole', () => {
    const s = v(0, 0, 0), t = v(0, -0.3, 0.3), d1 = v(0, 0, 0), d2 = v(0, 0, 0);
    twoBone(s, t, 0.26, 0.2, v(1, 0, 0), d1, d2);
    const end = s.clone().addScaledVector(d1, 0.26).addScaledVector(d2, 0.2);
    expect(end.distanceTo(t)).toBeLessThan(1e-3);
    expect(s.clone().addScaledVector(d1, 0.26).x).toBeGreaterThan(0);
  });

  it('straightens toward a target out of reach', () => {
    const d1 = v(0, 0, 0), d2 = v(0, 0, 0);
    twoBone(v(0, 0, 0), v(0, 0, 5), 0.3, 0.3, v(0, -1, 0), d1, d2);
    expect(d1.z).toBeGreaterThan(0.99);
    expect(d2.z).toBeGreaterThan(0.99);
  });

  it('never writes NaN, even for zero-length bones or a target on the joint', () => {
    for (const [a, b, t] of [[0, 0.2, v(0, 0, 1)], [0.3, 0, v(0, 0, 1)], [0.3, 0.3, v(0, 0, 0)]] as const) {
      const d1 = v(0, 0, 0), d2 = v(0, 0, 0);
      twoBone(v(0, 0, 0), t, a, b, v(0, 0, 0), d1, d2);
      for (const n of [d1.x, d1.y, d1.z, d2.x, d2.y, d2.z]) expect(Number.isFinite(n)).toBe(true);
    }
  });
});
