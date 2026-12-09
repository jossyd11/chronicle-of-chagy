import * as THREE from 'three';

/** Where the fade starts, as a fraction of the shadow box's half-width (0 = centre, 1 = edge). */
export const SHADOW_FADE_START = 0.65;

let installed: boolean | null = null;

/**
 * Makes every directional and spot shadow fade out toward the edge of its shadow map instead of
 * ending in a hard line (MP-R4: shadows fade without popping). It patches one three.js shader
 * chunk (`shadowmap_pars_fragment`) once, before any material compiles, so all lit materials
 * (terrain, props, trees, characters) share it and the catch plane fades with them.
 *
 * Returns false and leaves three.js untouched if the chunk is not shaped as expected (a three.js
 * upgrade); shadows then simply end where the map ends, as before.
 */
export function installShadowFade(): boolean {
  if (installed !== null) return installed;
  const chunk: string = THREE.ShaderChunk.shadowmap_pars_fragment;
  const head = chunk.indexOf('float getShadow( sampler2DShadow shadowMap');
  const tail = head < 0 ? -1 : chunk.indexOf(') * 0.2;', head);
  if (tail < 0) { installed = false; return false; }
  const at = tail + ') * 0.2;'.length;
  const fade = `
				// fade out toward the edge of the shadow map (render/shadowFade.ts)
				vec2 shadowEdge = abs( shadowCoord.xy - 0.5 ) * 2.0;
				shadow = mix( 1.0, shadow, 1.0 - smoothstep( ${SHADOW_FADE_START.toFixed(2)}, 1.0, max( shadowEdge.x, shadowEdge.y ) ) );
`;
  THREE.ShaderChunk.shadowmap_pars_fragment = chunk.slice(0, at) + fade + chunk.slice(at);
  installed = true;
  return true;
}
