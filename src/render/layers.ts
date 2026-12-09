/**
 * The render-order table (docs/LAYERS.md). Every `renderOrder` in the game is one of these
 * constants plus a small offset that keeps an effect in front of or behind a sibling in the same
 * layer. Nothing else may set a bare number.
 *
 * Three.js sorts the opaque queue and the transparent queue separately, each by `renderOrder`
 * first and then by depth or material, so only the order inside each queue matters; the
 * buckets below keep that order as it was before this table existed.
 *
 *   SKY           the sky dome (no depth write)
 *   WORLD         opaque terrain, buildings, props, characters
 *   ALPHA_TESTED  foliage and grass, written with alpha-to-coverage or alpha test
 *   TRANSPARENT   glass, water, ghosts and portals: blended, depth test on, depth write off
 *   LATE          the late layer: weather and water seen through the scene copy (three.js layer 1)
 *   ADDITIVE      beams, glows, fire, sparks: additive, never write depth
 *   WORLD_UI      markers drawn in the world
 * Screen UI is DOM and sits above the canvas; it has no render order.
 */
export const RENDER_ORDER = {
  SKY: -10,
  WORLD: 0,
  ALPHA_TESTED: 10,
  TRANSPARENT: 20,
  LATE: 30,
  ADDITIVE: 40,
  WORLD_UI: 50,
} as const;

/** The bucket a `renderOrder` value belongs to (used by the Lab's audit). */
export function layerOf(order: number): keyof typeof RENDER_ORDER | 'UNKNOWN' {
  const keys = Object.keys(RENDER_ORDER) as (keyof typeof RENDER_ORDER)[];
  for (let i = keys.length - 1; i >= 0; i--) if (order >= RENDER_ORDER[keys[i]]) return order < RENDER_ORDER[keys[i]] + 10 || keys[i] === 'WORLD_UI' ? keys[i] : 'UNKNOWN';
  return 'UNKNOWN';
}
