import { Rng } from '../rng';

/**
 * A tileable cloud-density tile: fractal value noise on a wrapping lattice, 0..255 (high = cloud).
 * This is the placeholder for the baked FastNoise2 texture the owner designs; the renderer only
 * needs a repeating single-channel texture, so the file can be swapped without code changes.
 * Deterministic for a seed.
 */
export function cloudNoiseBytes(size = 128, seed = 3, octaves = 4): Uint8Array {
  const rng = new Rng(seed);
  const out = new Float64Array(size * size);
  let amp = 1;
  let total = 0;
  for (let o = 0; o < octaves; o++) {
    const cells = 4 << o; // lattice cells per side, doubling each octave; divides `size`
    const lat = new Float64Array(cells * cells);
    for (let i = 0; i < lat.length; i++) lat[i] = rng.next();
    const at = (x: number, y: number): number => lat[(((y % cells) + cells) % cells) * cells + (((x % cells) + cells) % cells)];
    for (let y = 0; y < size; y++) {
      const fy = (y / size) * cells;
      const y0 = Math.floor(fy);
      const ty = fy - y0;
      const sy = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * cells;
        const x0 = Math.floor(fx);
        const tx = fx - x0;
        const sx = tx * tx * (3 - 2 * tx);
        const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
        const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
        out[y * size + x] += (a + (b - a) * sy) * amp;
      }
    }
    total += amp;
    amp *= 0.5;
  }
  // stretch to the full range so the thresholds in the shader mean the same for any seed
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < out.length; i++) { out[i] /= total; lo = Math.min(lo, out[i]); hi = Math.max(hi, out[i]); }
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = Math.round(((out[i] - lo) / (hi - lo || 1)) * 255);
  return bytes;
}
