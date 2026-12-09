import { tileableFbm } from './tileable';

/** The terrain's detail layers, in texture-array order. */
export const DETAIL_LAYERS = ['soil', 'sand', 'rock', 'snow'] as const;
export type DetailLayer = (typeof DETAIL_LAYERS)[number];

export interface DetailTile {
  /** RGBA bytes, size x size. */
  rgba: Uint8Array;
  /** Mean of R, G and B over the tile, 0..1. The shader divides by it, so only the pattern matters, not the brightness. */
  mean: [number, number, number];
}

const SEEDS: Record<DetailLayer, number> = { soil: 11, sand: 23, rock: 37, snow: 53 };

/** How strongly each layer's pattern swings around its average (0 flat, 1 full range). */
const CONTRAST: Record<DetailLayer, number> = { soil: 0.5, sand: 0.4, rock: 0.75, snow: 0.18 };

/**
 * Placeholder detail for one terrain layer: a tileable pattern, grey with a slight tint. The
 * owner's Material Maker textures replace it layer by layer (`src/assets/terrain/<layer>.webp`);
 * everything downstream normalises by the tile's own mean, so a real albedo with any brightness
 * adds detail without shifting the terrain's colour.
 */
export function detailTile(layer: DetailLayer, size = 256): DetailTile {
  const seed = SEEDS[layer];
  const fine = tileableFbm(size, seed, 5, 8);
  const coarse = tileableFbm(size, seed + 1, 3, 4);
  const ridge = tileableFbm(size, seed + 2, 4, 8);
  const rgba = new Uint8Array(size * size * 4);
  const sum = [0, 0, 0];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      let v: number;
      if (layer === 'soil') {
        // fine grain with a few darker clods
        v = fine[i] * 0.7 + coarse[i] * 0.3;
      } else if (layer === 'sand') {
        // long ripples crossing a fine grain
        const ripple = 0.5 + 0.5 * Math.sin((y / size) * Math.PI * 2 * 12 + coarse[i] * 5);
        v = fine[i] * 0.45 + ripple * 0.4 + coarse[i] * 0.15;
      } else if (layer === 'rock') {
        // strata bands broken by cracks: dark where the ridged field crosses its midline
        const strata = 0.5 + 0.5 * Math.sin((y / size) * Math.PI * 2 * 9 + coarse[i] * 7);
        const crack = 1 - Math.min(1, Math.abs(ridge[i] - 0.5) * 9);
        v = fine[i] * 0.4 + strata * 0.4 + coarse[i] * 0.2 - crack * 0.35;
      } else {
        v = fine[i] * 0.5 + coarse[i] * 0.5;
      }
      const c = CONTRAST[layer];
      const g = Math.max(0, Math.min(1, 0.5 + (v - 0.5) * c * 1.6));
      // a whisper of warmth in the sand and cool in the snow, so the layers are distinguishable in a capture
      const tint = layer === 'sand' ? [1.04, 1.0, 0.94] : layer === 'snow' ? [0.97, 1.0, 1.04] : [1, 1, 1];
      const o = i * 4;
      const r = Math.min(255, Math.round(g * 255 * tint[0]));
      const gg = Math.min(255, Math.round(g * 255 * tint[1]));
      const b = Math.min(255, Math.round(g * 255 * tint[2]));
      rgba[o] = r; rgba[o + 1] = gg; rgba[o + 2] = b; rgba[o + 3] = 255;
      sum[0] += r; sum[1] += gg; sum[2] += b;
    }
  }
  const n = size * size * 255;
  return { rgba, mean: [Math.max(1e-3, sum[0] / n), Math.max(1e-3, sum[1] / n), Math.max(1e-3, sum[2] / n)] };
}

/** Mean RGB (0..1) of arbitrary RGBA bytes: used when a real texture replaces a layer. */
export function meanOfRgba(rgba: ArrayLike<number>): [number, number, number] {
  let r = 0, g = 0, b = 0;
  const n = rgba.length / 4;
  for (let i = 0; i < n; i++) { r += rgba[i * 4]; g += rgba[i * 4 + 1]; b += rgba[i * 4 + 2]; }
  return [Math.max(1e-3, r / n / 255), Math.max(1e-3, g / n / 255), Math.max(1e-3, b / n / 255)];
}
