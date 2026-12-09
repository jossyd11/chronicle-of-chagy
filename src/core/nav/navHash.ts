import type { Soup } from './navWorld';

/**
 * A fingerprint of the walkable surface a navmesh was baked from (FNV-1a over the triangle
 * indices and the heights, quantised to centimetres). The baked file stores it; a test compares
 * it with the current world, so a change to the terrain or the layout that is not re-baked fails
 * loudly instead of leaving enemies walking a stale map.
 */
export function navInputHash(soup: Soup): string {
  let h = 2166136261;
  const mix = (v: number): void => { h ^= v & 0xff; h = Math.imul(h, 16777619); h ^= (v >>> 8) & 0xff; h = Math.imul(h, 16777619); h ^= (v >>> 16) & 0xff; h = Math.imul(h, 16777619); h ^= (v >>> 24) & 0xff; h = Math.imul(h, 16777619); };
  mix(soup.indices.length);
  for (let i = 0; i < soup.indices.length; i++) mix(soup.indices[i]);
  for (let i = 1; i < soup.positions.length; i += 3) mix(Math.round(soup.positions[i] * 100));
  return (h >>> 0).toString(16).padStart(8, '0');
}
