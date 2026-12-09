import { Rng } from '../rng';

/**
 * Tileable fractal value noise on a wrapping lattice, stretched to 0..1. Pure and deterministic
 * for a seed. `baseCells` is the lattice size of the first octave (it doubles each octave and
 * must divide `size` at every octave, so use powers of two).
 */
export function tileableFbm(size: number, seed: number, octaves = 4, baseCells = 4, gain = 0.5): Float64Array {
  const rng = new Rng(seed);
  const out = new Float64Array(size * size);
  let amp = 1;
  let total = 0;
  for (let o = 0; o < octaves; o++) {
    const cells = baseCells << o;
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
    amp *= gain;
  }
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < out.length; i++) { out[i] /= total; lo = Math.min(lo, out[i]); hi = Math.max(hi, out[i]); }
  for (let i = 0; i < out.length; i++) out[i] = (out[i] - lo) / (hi - lo || 1);
  return out;
}
