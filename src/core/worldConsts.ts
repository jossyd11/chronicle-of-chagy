/**
 * World constants shared by the map and the terrain. Kept in their own module so
 * `core/terrain` can read them without importing `map.ts` (which itself uses the terrain).
 */

/** The world is a square, 2 * WORLD_HALF metres on a side. */
export const WORLD_HALF = 130;

/**
 * The Mesa: a raised plateau between the dunes and the Rustworks, ringed by sheer cliff walls
 * with one ramp on its southern face. A waterfall pours off its northern edge into a pool below.
 * It is real terrain: src/core/terrain bakes the plateau, its walls, the ramp and the
 * waterfall's channel from these numbers.
 */
export const MESA = { x: -92, z: -4, hw: 22, hd: 20, h: 9 };
export const WATERFALL = { x: MESA.x - 4, z: MESA.z - MESA.hd, h: MESA.h };
