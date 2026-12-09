/** Pure image measurements for the Lighting Lab. They read RGBA bytes, so they run in node tests too. */

export interface Img {
  data: Uint8ClampedArray | Uint8Array;
  width: number;
  height: number;
}

/** Display-space luma, 0..1 (the values on screen, after tone mapping and sRGB encode). */
export function luma(r: number, g: number, b: number): number {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

export function lumaAt(img: Img, x: number, y: number): number {
  const i = (Math.min(img.height - 1, Math.max(0, y | 0)) * img.width + Math.min(img.width - 1, Math.max(0, x | 0))) * 4;
  return luma(img.data[i], img.data[i + 1], img.data[i + 2]);
}

const median = (a: number[]): number => {
  const s = a.slice().sort((x, y) => x - y);
  return s.length ? s[s.length >> 1] : 0;
};

/**
 * Horizon continuity: for each column, the mean colour of the rows just below the horizon row
 * (distant ground) minus the mean of the rows just above it (sky), averaged over R, G and B; the
 * median of the absolute step over all columns, so a tree or a building in a few columns does not decide the result.
 * Both bands start `gap` rows away from the horizon line and span `span` rows.
 */
export function horizonStep(img: Img, horizonRow: number, gap = 4, span = 6): number {
  const steps: number[] = [];
  const mean = (x: number, y0: number, dir: number): [number, number, number] => {
    const m: [number, number, number] = [0, 0, 0];
    for (let k = 0; k < span; k++) {
      const y = Math.min(img.height - 1, Math.max(0, y0 + dir * k));
      const i = (y * img.width + Math.min(img.width - 1, x)) * 4;
      m[0] += img.data[i]; m[1] += img.data[i + 1]; m[2] += img.data[i + 2];
    }
    return [m[0] / span, m[1] / span, m[2] / span];
  };
  for (let x = 0; x < img.width; x += 2) {
    const below = mean(x, horizonRow + gap, 1);
    const above = mean(x, horizonRow - gap, -1);
    // colour step, not just brightness: a teal band under a cream sky has the same luma
    steps.push((Math.abs(below[0] - above[0]) + Math.abs(below[1] - above[1]) + Math.abs(below[2] - above[2])) / (3 * 255));
  }
  return median(steps);
}

/**
 * Banding: along each row of a rectangle, the mean length of runs of identical colour; the
 * median over rows. A smooth gradient with no dither gives runs as wide as the rectangle;
 * a dithered one gives runs of a few pixels.
 */
export function bandRun(img: Img, x0: number, y0: number, x1: number, y1: number): number {
  const runs: number[] = [];
  for (let y = y0; y < y1; y++) {
    let changes = 0;
    for (let x = x0 + 1; x < x1; x++) {
      const a = (y * img.width + x) * 4;
      const b = a - 4;
      if (img.data[a] !== img.data[b] || img.data[a + 1] !== img.data[b + 1] || img.data[a + 2] !== img.data[b + 2]) changes++;
    }
    runs.push((x1 - x0) / (changes + 1));
  }
  return median(runs);
}

/** Mean absolute per-channel difference of two same-size images, 0..1. */
export function meanAbsDiff(a: Img, b: Img): number {
  if (a.width !== b.width || a.height !== b.height) return 1;
  let sum = 0;
  const n = a.width * a.height;
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    sum += Math.abs(a.data[o] - b.data[o]) + Math.abs(a.data[o + 1] - b.data[o + 1]) + Math.abs(a.data[o + 2] - b.data[o + 2]);
  }
  return sum / (n * 3 * 255);
}

/** Number of distinct values in one channel of a column strip (a coarse banding view). */
export function distinctLevels(img: Img, x: number, y0: number, y1: number): number {
  const seen = new Set<number>();
  for (let y = y0; y < y1; y++) seen.add(img.data[(y * img.width + x) * 4 + 1]);
  return seen.size;
}
