import { describe, expect, it } from 'vitest';
import { DETAIL_LAYERS, detailTile, meanOfRgba } from '../src/core/noise/detailNoise';

describe('terrain detail tiles', () => {
  for (const layer of DETAIL_LAYERS) {
    it(`${layer}: deterministic, opaque, and its mean matches the bytes`, () => {
      const a = detailTile(layer, 64);
      const b = detailTile(layer, 64);
      expect(Array.from(a.rgba)).toEqual(Array.from(b.rgba));
      for (let i = 3; i < a.rgba.length; i += 4) expect(a.rgba[i]).toBe(255);
      const m = meanOfRgba(a.rgba);
      for (let k = 0; k < 3; k++) expect(a.mean[k]).toBeCloseTo(m[k], 6);
    });
  }

  it('rock swings harder than snow, so cliffs read rough and snow stays soft', () => {
    const sd = (layer: 'rock' | 'snow'): number => {
      const t = detailTile(layer, 64);
      const m = meanOfRgba(t.rgba)[1] * 255;
      let s = 0;
      for (let i = 1; i < t.rgba.length; i += 4) s += (t.rgba[i] - m) ** 2;
      return Math.sqrt(s / (t.rgba.length / 4));
    };
    expect(sd('rock')).toBeGreaterThan(sd('snow') * 2);
  });

  it('tiles: the wrap seam is no rougher than the interior', () => {
    const N = 64;
    const t = detailTile('soil', N).rgba;
    let wrap = 0, inner = 0;
    for (let y = 0; y < N; y++) {
      wrap += Math.abs(t[(y * N) * 4] - t[(y * N + N - 1) * 4]);
      inner += Math.abs(t[(y * N + 30) * 4] - t[(y * N + 31) * 4]);
    }
    expect(wrap / N).toBeLessThan((inner / N) * 2 + 3);
  });
});
