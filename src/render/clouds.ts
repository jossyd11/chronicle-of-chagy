import * as THREE from 'three';
import { cloudNoiseBytes } from '../core/noise/cloudNoise';
import { SAFE_MODE } from './flags';

/**
 * Cloud shadows: one scrolling noise texture sampled by the ground, terrain and grass shaders,
 * so slow dark patches drift across the whole world on every tier for one texture read each.
 * The tile is a procedural placeholder (`core/noise/cloudNoise.ts`); a baked FastNoise2 texture
 * replaces it by changing `cloudTexture()`. It darkens the colour of what it covers, a cheap
 * stand-in for darkening only the sun's share of the light.
 */
export const CLOUD = {
  /** Metres per texture repeat. */
  tileMetres: 110,
  /** Drift in metres per second (x, z). */
  drift: [2.6, 1.1],
  /** How dark the middle of a cloud shadow is, 0..1, at full sun. */
  amount: 0.36,
  size: 128,
} as const;

let tex: THREE.DataTexture | null = null;

function cloudTexture(): THREE.DataTexture {
  if (!tex) {
    tex = new THREE.DataTexture(cloudNoiseBytes(CLOUD.size), CLOUD.size, CLOUD.size, THREE.RedFormat, THREE.UnsignedByteType);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
  }
  return tex;
}

/** Shared uniform objects: every shader that includes `CLOUD_GLSL` references these same ones. */
export const cloudUniforms = {
  uCloudTex: { value: cloudTexture() } as THREE.IUniform<THREE.Texture>,
  /** x, y: texture offset from drift; z: repeats per metre; w: darkness now. */
  uCloud: { value: new THREE.Vector4(0, 0, 1 / CLOUD.tileMetres, 0) } as THREE.IUniform<THREE.Vector4>,
};

/** GLSL: `cloudShade(world xz)` is 1 in the open and `1 - amount` at the heart of a cloud shadow. */
export const CLOUD_GLSL = /* glsl */ `
  uniform sampler2D uCloudTex;
  uniform vec4 uCloud;
  float cloudShade(vec2 p) {
    float c = texture2D(uCloudTex, p * uCloud.z + uCloud.xy).r;
    return 1.0 - uCloud.w * smoothstep(0.38, 0.72, c);
  }
`;

/** Advance the drift and set how strong the shadows are (none at night, thinner in rain). */
export function updateClouds(time: number, sun: number, rain: number, reducedMotion: boolean): void {
  const k = reducedMotion ? 0.25 : 1;
  const u = cloudUniforms.uCloud.value;
  u.x = time * CLOUD.drift[0] * k * u.z;
  u.y = time * CLOUD.drift[1] * k * u.z;
  u.w = SAFE_MODE ? 0 : CLOUD.amount * Math.max(0, Math.min(1, sun)) * (1 - 0.7 * Math.max(0, Math.min(1, rain)));
}
