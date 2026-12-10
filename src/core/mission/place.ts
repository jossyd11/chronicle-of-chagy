import type { Rng } from '../rng';

export interface Pt { x: number; z: number }

/**
 * `n` points spread round `around`, one per equal slice of the circle (with a seeded turn and a seeded
 * distance in [minR, maxR]), so no two are ever on top of each other. Pure and deterministic.
 */
export function ringPoints(rng: Rng, around: Pt, n: number, minR: number, maxR: number): Pt[] {
  const turn = rng.next() * Math.PI * 2;
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = turn + (i / n) * Math.PI * 2 + (rng.next() - 0.5) * (Math.PI / n);
    const r = minR + rng.next() * (maxR - minR);
    out.push({ x: around.x + Math.cos(a) * r, z: around.z + Math.sin(a) * r });
  }
  return out;
}
