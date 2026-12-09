import { describe, expect, it } from 'vitest';
import { blueNoiseBytes, generateBlueNoise } from '../src/core/noise/blueNoise';
import { Rng } from '../src/core/rng';

const N = 64;

/** Variance of the tile after a 5x5 wrapped box blur: blue noise has little low-frequency energy. */
function blurredVariance(v: ArrayLike<number>): number {
  const out: number[] = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let s = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) s += v[((y + dy + N) % N) * N + ((x + dx + N) % N)];
    out.push(s / 25);
  }
  const m = out.reduce((a, b) => a + b, 0) / out.length;
  return out.reduce((a, b) => a + (b - m) * (b - m), 0) / out.length;
}

describe('blue noise', () => {
  const tile = generateBlueNoise(N, 1);

  it('is a permutation of the ranks, deterministic per seed', () => {
    expect(new Set(tile).size).toBe(N * N);
    expect(Math.max(...tile)).toBe(N * N - 1);
    expect(Array.from(generateBlueNoise(N, 1))).toEqual(Array.from(tile));
  });

  it('has far less low-frequency energy than white noise', () => {
    const rng = new Rng(9);
    const white = Array.from({ length: N * N }, () => rng.next() * N * N);
    expect(blurredVariance(tile)).toBeLessThan(blurredVariance(white) * 0.4);
  });

  it('bytes span the full range evenly', () => {
    const b = blueNoiseBytes(N, 1);
    const hist = new Array<number>(4).fill(0);
    for (const v of b) hist[v >> 6]++;
    for (const h of hist) expect(h).toBe((N * N) / 4);
  });
});
