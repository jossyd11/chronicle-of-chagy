import * as THREE from 'three';

/**
 * See-through for small things between the lens and CHAGY (tree crowns and trunks, pillars,
 * tanks, scrap). Inside a capsule from the lens to CHAGY's chest, patched materials are punched
 * through with a screen-door dither, so the hole needs no sorting, no transparency and no extra
 * draw call, and works on instanced meshes. Shadows still come from the whole object (shadow
 * passes use their own depth materials). Big blockers are not faded: the camera boom
 * (core/camera/cameraCollision.ts) steers round those.
 *
 * One set of uniforms is shared by every patched material, so the camera sets it once a frame.
 */
export const OCCLUSION_UNIFORMS = {
  uOccA: { value: new THREE.Vector3() },
  uOccB: { value: new THREE.Vector3() },
  /** Capsule radius (m). */
  uOccR: { value: 1.7 },
  /** 0 off, 1 on (eased by the caller). */
  uOccOn: { value: 0 },
};

/** Declarations for a custom vertex shader: set `vOccW` to the world position. */
export const OCC_VERT_PARS = /* glsl */ `varying vec3 vOccW;`;

/** Declarations and the test for a custom fragment shader: call `occlusionDiscard()` first. */
export const OCC_FRAG_PARS = /* glsl */ `
  uniform vec3 uOccA, uOccB;
  uniform float uOccR, uOccOn;
  varying vec3 vOccW;
  void occlusionDiscard() {
    if (uOccOn <= 0.0) return;
    vec3 ab = uOccB - uOccA;
    float h = clamp(dot(vOccW - uOccA, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0);
    float d = length(vOccW - uOccA - ab * h);
    // full strength along the middle of the line, easing off at the lens and just before CHAGY
    float k = smoothstep(uOccR, uOccR * 0.45, d) * smoothstep(0.0, 0.08, h) * smoothstep(0.97, 0.86, h) * uOccOn;
    // interleaved gradient noise: a stable screen-door pattern
    float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    if (k * 0.88 > n) discard;
  }
`;

/** Adds the fade to a built-in lit material (MeshStandardMaterial and friends). */
export function addOcclusionFade<M extends THREE.Material>(mat: M): M {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    prev?.call(mat, shader, renderer);
    Object.assign(shader.uniforms, OCCLUSION_UNIFORMS);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${OCC_VERT_PARS}`)
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        {
          vec4 occP = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            occP = instanceMatrix * occP;
          #endif
          vOccW = (modelMatrix * occP).xyz;
        }`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${OCC_FRAG_PARS}`)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n  occlusionDiscard();');
  };
  // one program per base program, not one per material
  const prevKey = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => `${prevKey()}|occ`;
  return mat;
}

/** Point the fade at this frame's lens and CHAGY's chest. */
export function setOcclusionCapsule(lens: THREE.Vector3, chest: THREE.Vector3, on: number): void {
  OCCLUSION_UNIFORMS.uOccA.value.copy(lens);
  OCCLUSION_UNIFORMS.uOccB.value.copy(chest);
  OCCLUSION_UNIFORMS.uOccOn.value = on;
}
