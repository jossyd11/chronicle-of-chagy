import * as THREE from 'three';
import { RIPPLE } from '../../core/water';
import type { WaterTier } from '../qualityConfig';

/** How the water shows what is under it (set per quality tier). */
export type RefractionMode = WaterTier['refraction'];

export type SurfaceUniforms = {
  uRip: { value: THREE.Vector4[] };
  uRain: { value: number };
  uSnow: { value: number };
  uWind: { value: THREE.Vector3 };
  uImpact: { value: THREE.Vector2 };
  uPoolY: { value: number };
  /** 1 normally, lower for prefers-reduced-motion (scales the pool's swell and chop). */
  uMotion: { value: number };
};

export function createSurfaceUniforms(impact: { x: number; z: number }, poolY: number): SurfaceUniforms {
  return {
    uRip: { value: Array.from({ length: RIPPLE.max }, () => new THREE.Vector4(0, 0, 0, 0)) },
    uRain: { value: 0 },
    uSnow: { value: 0 },
    uWind: { value: new THREE.Vector3(0.91, 0.41, 0.8) },
    uImpact: { value: new THREE.Vector2(impact.x, impact.z) },
    uPoolY: { value: poolY },
    uMotion: { value: 1 },
  };
}

/** Copies packed ripple events (x, z, age, strength) into the uniform. */
export function writeRipples(u: SurfaceUniforms, packed: Float32Array): void {
  const v = u.uRip.value;
  for (let i = 0; i < v.length; i++) v[i].set(packed[i * 4], packed[i * 4 + 1], packed[i * 4 + 2], packed[i * 4 + 3]);
}

/** `#define`s for a refraction mode, shared by the pool and the stream. */
export function refractionDefines(mode: RefractionMode): Record<string, string> {
  return mode === 'screen' ? { REFRACT_SCREEN: '' } : mode === 'bed' ? { REFRACT_BED: '' } : {};
}

/**
 * Surface helpers for the pool and stream (`RIPPLE_GLSL` works in both stages, `SURFACE_GLSL`
 * is fragment-only):
 * - `rippleField`: the same damped rings as `core/water/ripples` (height and gradient);
 * - `rainRings`: little rings popping on the surface in rain, procedural, no particles;
 * - `underwater`: what you see through the water: the real scene behind it (screen-space
 *   refraction, high), a procedural bed with caustics (medium), or depth colour alone (low).
 */
export const RIPPLE_GLSL = /* glsl */ `
  #define RIPPLES ${RIPPLE.max}
  uniform vec4 uRip[RIPPLES];
  uniform float uRain, uSnow, uPoolY, uMotion;
  uniform vec3 uWind;
  uniform vec2 uImpact;

  vec3 rippleField(vec2 p){
    vec3 h = vec3(0.0);
    for (int i = 0; i < RIPPLES; i++) {
      vec4 e = uRip[i];
      if (e.w <= 0.0) continue;
      vec2 d = p - e.xy;
      float r = length(d) + 1e-4;
      float R = e.z * ${RIPPLE.speed.toFixed(3)};
      float w = ${RIPPLE.width0.toFixed(3)} + ${RIPPLE.widthRate.toFixed(3)} * e.z;
      float x = (r - R) / w;
      if (abs(x) > 3.0) continue;
      float env = e.w * exp(-x * x) / sqrt(1.0 + r);
      float ph = (r - R) * ${RIPPLE.k.toFixed(1)};
      h.x += env * cos(ph);
      float dr = env * (-${RIPPLE.k.toFixed(1)} * sin(ph) - 2.0 * x / w * cos(ph));
      h.yz += dr * d / r;
    }
    return h;
  }
`;

/** Fragment-only surface helpers (after `WATER_GLSL`, `TERRAIN_GLSL` and `RIPPLE_GLSL`). */
export const SURFACE_GLSL = /* glsl */ `
  // rain: each 0.45 m cell pops a ring now and then; two offset layers for density
  vec2 rainRings(vec2 p, float t){
    vec2 g = vec2(0.0);
    if (uRain < 0.02) return g;
    for (int l = 0; l < 2; l++) {
      vec2 q = p / 0.45 + float(l) * vec2(0.37, 0.71);
      vec2 c = floor(q);
      float h1 = wh(c + float(l) * 17.0);
      if (h1 > uRain) continue;
      vec2 o = q - c - 0.5 - (vec2(wh(c + 3.1), wh(c + 7.7)) - 0.5) * 0.4;
      float tt = fract(t * 1.4 + h1 * 9.0);
      float r = length(o) + 1e-4;
      float R = tt * 0.42;
      float x = (r - R) / 0.05;
      float ring = exp(-x * x) * (1.0 - tt);
      g += o / r * ring * -2.0 * x * 0.06;
    }
    return g;
  }

  #include <packing>
  #ifdef REFRACT_SCREEN
    uniform sampler2D tScene, tDepth;
    uniform vec2 uResolution;
    uniform float uCamNear, uCamFar;
  #endif

  // what you see looking down through water: n is the surface normal, depth the water depth (m)
  // under this point, viewZ this fragment's view-space z
  vec3 underwater(vec3 n, vec3 wpos, float depth, float viewZ, vec3 light, out float thick){
    vec3 absorb = vec3(1.35, 0.42, 0.36);
    vec3 deepCol = vec3(0.012, 0.075, 0.085) * light * 1.6;
    thick = depth;
  #ifdef REFRACT_SCREEN
    vec2 uv = gl_FragCoord.xy / uResolution;
    float sceneZ = perspectiveDepthToViewZ(texture2D(tDepth, uv).r, uCamNear, uCamFar);
    thick = max(0.0, viewZ - sceneZ);
    vec2 nv = (viewMatrix * vec4(n, 0.0)).xy;
    vec2 off = nv * 0.06 * clamp(thick, 0.0, 1.5) / max(1.0, -viewZ * 0.08);
    vec2 uv2 = uv + off;
    // never pull in something that stands in front of the water
    float z2 = perspectiveDepthToViewZ(texture2D(tDepth, uv2).r, uCamNear, uCamFar);
    if (z2 > viewZ) uv2 = uv;
    else thick = max(0.0, viewZ - z2);
    vec3 behind = texture2D(tScene, uv2).rgb;
    vec3 T = exp(-absorb * thick);
    return behind * T + deepCol * (1.0 - T);
  #elif defined(REFRACT_BED)
    // a procedural bed, shifted by the ripples as if seen through them, with moving caustics
    float path = depth / max(0.35, abs(normalize(cameraPosition - wpos).y));
    vec2 bp = wpos.xz + n.xz * depth * 0.9;
    float grit = wn(bp * 3.1) * 0.55 + wn(bp * 0.7) * 0.45;
    vec3 bed = mix(vec3(0.24, 0.19, 0.13), vec3(0.42, 0.35, 0.24), grit) * light;
    float ca = wn(bp * 2.2 + uTime * vec2(0.31, -0.23)) + wn(bp * 2.7 - uTime * vec2(0.27, 0.19));
    bed += uSunCol * pow(1.0 - abs(ca - 1.0), 8.0) * 0.3 * exp(-depth * 0.9) * (1.0 - uNight);
    vec3 T = exp(-absorb * path);
    thick = path;
    return bed * T + deepCol * (1.0 - T);
  #else
    vec3 T = exp(-absorb * depth * 1.4);
    return vec3(0.2, 0.36, 0.3) * light * T + deepCol * (1.0 - T);
  #endif
  }

  // the surface on top: Fresnel sky reflection and a hard sun glint
  vec3 surfaceShade(vec3 under, vec3 n, vec3 v){
    float fres = 0.02 + 0.98 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
    vec3 col = mix(under, waterSky(reflect(-v, n)), clamp(fres, 0.0, 1.0));
    float glint = pow(max(dot(reflect(-uSunDir, n), v), 0.0), 140.0);
    return col + uSunCol * glint * 2.2 * (1.0 - uNight * 0.9);
  }
`;
