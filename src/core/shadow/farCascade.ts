/**
 * What the far shadow cascade (high tier) still draws. Pure TypeScript.
 *
 * The near cascade ends at about 23 m from the camera (the splits of three.js's `SunLightShadow` for a view
 * that reaches 80 m, with the last tenth of it blending into the far cascade from about 21 m); the far
 * cascade covers the rest out to 80 m. The far cascade's box is one big sphere round that whole slice, so
 * it also catches everything standing near the player, and used to draw all of it a second time.
 *
 * A small caster (a character, a crate, a camp prop) is therefore only needed in the far cascade in the
 * band where the far cascade is the one sampled: from where the blend starts out to where its shadow is
 * under a texel on a phone screen. Nearer than that the near cascade has it; farther out it is invisible.
 * The far cascade always keeps what shapes the far light, whatever the distance: terrain, buildings, tree
 * canopies and other large casters. Medium and low have no cascades, so none of this applies to them.
 */

/** Small casters are drawn in the far cascade from this distance from the camera (metres)... */
export const FAR_BAND_START = 20;
/** ...out to this one. */
export const FAR_BAND_END = 36;

/** Single meshes smaller than this (metres, bounding radius in the world) are left out of the far cascade. */
export const FAR_MIN_RADIUS = 4;
/** An instanced set whose one instance is smaller than this (rocks, posts, camp props) is left out too; trees are about 3 m. */
export const FAR_MIN_INSTANCE_RADIUS = 2.5;

export interface CasterInfo {
  /** Skinned meshes are characters (CHAGY, enemies, the squad). */
  skinned: boolean;
  /** An instanced mesh is a whole set of the same thing (a forest, a camp): what counts is the size of one instance. */
  instanced: boolean;
  /** World bounding radius of the mesh, or of one instance of an instanced mesh; a negative number means unknown. */
  radius: number;
  /** Distance from the camera to the mesh, in metres (its surface, not its centre). */
  distance: number;
  /** An explicit `userData.farShadow === false` (a tree trunk, say) leaves a mesh out. */
  optOut?: boolean;
}

function inBand(distance: number): boolean {
  return distance >= FAR_BAND_START && distance <= FAR_BAND_END;
}

export function castsInFarCascade(c: CasterInfo): boolean {
  if (c.optOut) return false;
  if (c.instanced) return !(c.radius >= 0) || c.radius >= FAR_MIN_INSTANCE_RADIUS;
  if (c.skinned) return inBand(c.distance);
  if (!(c.radius >= 0)) return true; // unknown size: keep it, a missing shadow is worse than a draw call
  return c.radius >= FAR_MIN_RADIUS || inBand(c.distance);
}
