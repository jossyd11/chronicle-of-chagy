import { tileableFbm } from './tileable';

/**
 * A tileable cloud-density tile, 0..255 (high = cloud): fractal value noise on a wrapping
 * lattice. This is the placeholder for the baked FastNoise2 texture the owner designs; the
 * renderer only needs a repeating single-channel texture, so the file can be swapped without
 * code changes. Deterministic for a seed.
 */
export function cloudNoiseBytes(size = 128, seed = 3, octaves = 4): Uint8Array {
  const f = tileableFbm(size, seed, octaves);
  const bytes = new Uint8Array(f.length);
  for (let i = 0; i < f.length; i++) bytes[i] = Math.round(f[i] * 255);
  return bytes;
}
