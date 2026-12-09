import { describe, expect, it } from 'vitest';
import { cloudNoiseBytes } from '../src/core/noise/cloudNoise';

const N = 128;

describe('cloud noise', () => {
  const t = cloudNoiseBytes(N, 3);

  it('is deterministic and spans the full range', () => {
    expect(Array.from(cloudNoiseBytes(N, 3))).toEqual(Array.from(t));
    expect(Math.min(...t)).toBe(0);
    expect(Math.max(...t)).toBe(255);
  });

  it('tiles: the step across the wrap is no bigger than a step inside the tile', () => {
    const step = (a: number, b: number): number => Math.abs(t[a] - t[b]);
    let wrap = 0;
    let inner = 0;
    for (let y = 0; y < N; y++) {
      wrap += step(y * N, y * N + N - 1) + step(y, (N - 1) * N + y);
      inner += step(y * N + 60, y * N + 61) + step(60 * N + y, 61 * N + y);
    }
    expect(wrap / (2 * N)).toBeLessThan((inner / (2 * N)) * 2 + 2);
  });

  it('is smooth, not white noise: neighbours are close', () => {
    let d = 0;
    for (let i = 0; i < N * N - 1; i++) d += Math.abs(t[i] - t[i + 1]);
    expect(d / (N * N)).toBeLessThan(20);
  });
});
