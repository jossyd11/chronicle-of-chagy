import { describe, expect, it } from 'vitest';
import { bandRun, distinctLevels, horizonStep, meanAbsDiff, type Img } from '../src/lab/measure';
import { layerOf, RENDER_ORDER } from '../src/render/layers';

const make = (w: number, h: number, f: (x: number, y: number) => [number, number, number]): Img => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [r, g, b] = f(x, y); const i = (y * w + x) * 4; data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255; }
  return { data, width: w, height: h };
};

describe('Lighting Lab measurements', () => {
  it('horizonStep sees a colour step even when the brightness matches', () => {
    // teal ground under a cream sky with equal luma
    const img = make(40, 100, (_x, y) => (y < 50 ? [220, 200, 160] : [0, 190, 190]));
    expect(horizonStep(img, 50)).toBeGreaterThan(0.2);
  });

  it('horizonStep is zero for a seamless horizon and ignores a few blocking columns', () => {
    const flat = make(40, 100, () => [120, 130, 140]);
    expect(horizonStep(flat, 50)).toBe(0);
    const tree = make(40, 100, (x, y) => (x < 5 ? [0, 0, 0] : y < 50 ? [120, 130, 140] : [120, 130, 140]));
    expect(horizonStep(tree, 50)).toBe(0);
  });

  it('bandRun separates a clean gradient from a dithered one', () => {
    const banded = make(200, 60, (_x, y) => { const v = 100 + Math.floor(y / 10); return [v, v, v]; });
    let seed = 7;
    const rnd = (): number => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const dithered = make(200, 60, (_x, y) => { const v = Math.floor(100 + y / 10 + rnd()); return [v, v, v]; });
    expect(bandRun(banded, 0, 0, 200, 60)).toBe(200);
    expect(bandRun(dithered, 0, 0, 200, 60)).toBeLessThan(4);
    expect(distinctLevels(banded, 3, 0, 60)).toBe(6);
  });

  it('meanAbsDiff is 0 for equal images, 1 for black vs white, and 1 for a size mismatch', () => {
    const a = make(4, 4, () => [0, 0, 0]);
    const b = make(4, 4, () => [255, 255, 255]);
    expect(meanAbsDiff(a, a)).toBe(0);
    expect(meanAbsDiff(a, b)).toBe(1);
    expect(meanAbsDiff(a, make(2, 2, () => [0, 0, 0]))).toBe(1);
  });
});

describe('render order table', () => {
  it('is strictly increasing in the documented order', () => {
    const v = Object.values(RENDER_ORDER);
    for (let i = 1; i < v.length; i++) expect(v[i]).toBeGreaterThan(v[i - 1]);
  });

  it('puts offsets in the layer they extend and flags strays', () => {
    expect(layerOf(RENDER_ORDER.ADDITIVE + 3)).toBe('ADDITIVE');
    expect(layerOf(RENDER_ORDER.TRANSPARENT + 1)).toBe('TRANSPARENT');
    expect(layerOf(0)).toBe('WORLD');
    expect(layerOf(-10)).toBe('SKY');
    expect(layerOf(5)).toBe('WORLD');
    expect(layerOf(15)).toBe('ALPHA_TESTED');
    expect(layerOf(-50)).toBe('UNKNOWN');
  });
});
