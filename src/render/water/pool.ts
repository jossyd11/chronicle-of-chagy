import { RENDER_ORDER } from '../layers';
import * as THREE from 'three';
import type { WaterLayout } from '../../core/water';
import { TERRAIN_GLSL } from '../terrain/heightTexture';
import { WATER_GLSL, type WaterUniforms } from './waterShared';
import { RIPPLE_GLSL, SURFACE_GLSL, refractionDefines, type RefractionMode, type SurfaceUniforms } from './waterSurface';
import { refractShared } from './refraction';

export interface PoolDetail {
  /** Grid cells per side; the surface is displaced by the ripples where it is fine enough. */
  segments: number;
  displace: boolean;
  refraction: RefractionMode;
}

/**
 * The plunge pool: a square grid over the basin whose shoreline is wherever the real terrain
 * (height texture) rises above the water, so it hugs the dug basin instead of a drawn circle.
 * Ripples move the surface and its normals; colour comes from the true depth under each point;
 * churn and foam stream away from the impact; foam lines the shore and the cliff foot; rain
 * pops rings; the sky reflects with Fresnel and the sun glints.
 */
export function buildPool(L: WaterLayout, d: PoolDetail, shared: WaterUniforms, surface: SurfaceUniforms, terrain: Record<string, THREE.IUniform>): THREE.Mesh {
  const size = (L.pool.r + 2.2) * 2;
  const geo = new THREE.PlaneGeometry(size, size, d.segments, d.segments).rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    defines: { ...refractionDefines(d.refraction), ...(d.displace ? { DISPLACE: '' } : {}) },
    uniforms: {
      ...shared,
      ...surface,
      ...terrain,
      ...(d.refraction === 'screen' ? refractShared : {}),
      uDir: { value: new THREE.Vector2(L.dir.x, L.dir.z) },
      uLip: { value: new THREE.Vector3(L.lip.x, L.lip.y, L.lip.z) },
      uHalfW: { value: L.widthBottom * 0.5 },
    },
    vertexShader: /* glsl */ `
      ${WATER_GLSL}
      ${RIPPLE_GLSL}
      varying vec3 vW; varying float vViewZ;
      void main(){
        vec4 w = modelMatrix * vec4(position, 1.0);
      #ifdef DISPLACE
        w.y += rippleField(w.xz).x * 0.6 * uMotion;
      #endif
        vW = w.xyz;
        vec4 mv = viewMatrix * w;
        vViewZ = mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec2 uDir; uniform vec3 uLip; uniform float uHalfW;
      varying vec3 vW; varying float vViewZ;
      ${WATER_GLSL}
      ${TERRAIN_GLSL}
      ${RIPPLE_GLSL}
      ${SURFACE_GLSL}
      void main(){
        vec2 p = vW.xz;
        float depth = uPoolY - terrainH(p);
        if (depth < -0.03) discard;
        float t = uTime;
        float calm = 1.0 - uSnow * 0.6;

        // where the falls land: distance across and out from the impact line
        vec2 rel = p - uImpact;
        float out_ = dot(rel, uDir);
        vec2 sideV = vec2(uDir.y, -uDir.x);
        float sideS = dot(rel, sideV);
        float side = abs(sideS);
        vec2 toP = p - (uImpact + sideV * clamp(sideS, -uHalfW, uHalfW));
        float fromLine = length(toP);
        vec2 dirI = toP / max(fromLine, 1e-3);

        // ripple events, the falls' own rings, wind chop and rain
        vec3 rf = rippleField(p);
        float impK = exp(-fromLine * 0.3);
        float ph = fromLine * 6.0 - t * 7.5;
        vec2 gImp = dirI * cos(ph) * 0.06 * impK * uMotion;
        vec2 wq = p * 1.3 - uWind.xy * uWind.z * t * 0.35;
        float e = 0.12;
        float c0 = wn(wq) + 0.5 * wn(wq * 2.7 + 3.0);
        vec2 gChop = vec2(wn(wq + vec2(e, 0.0)) + 0.5 * wn((wq + vec2(e, 0.0)) * 2.7 + 3.0) - c0, wn(wq + vec2(0.0, e)) + 0.5 * wn((wq + vec2(0.0, e)) * 2.7 + 3.0) - c0) / e;
        gChop *= (0.025 + 0.02 * uWind.z) * calm * (0.5 + impK) * uMotion;
        vec2 g = rf.yz * 0.9 + gImp + gChop + rainRings(p, t);
        vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
        vec3 v = normalize(cameraPosition - vW);

        vec3 light = waterLight(vec3(0.0, 1.0, 0.0));
        float thick;
        vec3 under = underwater(n, vW, max(depth, 0.0), vViewZ, light, thick);
        vec3 col = surfaceShade(under, n, v);

        // foam: churn at the impact streaming outward, the cliff foot, the shore
        float stream = wn(vec2(fromLine * 1.6 - t * 1.1, sideS * 1.3)) * 0.6 + wn(p * 3.4 + vec2(t * 0.5, -t * 0.4)) * 0.4;
        float churn = smoothstep(2.6, 0.2, fromLine) * (0.55 + 0.45 * wn(p * 5.0 - t * 2.3));
        float trail = smoothstep(0.58, 0.85, stream) * exp(-fromLine * 0.28) * 0.85;
        // the cliff foot: a band between the impact line and the rock behind it
        float cliff = smoothstep(-0.2, 0.4, -out_) * smoothstep(2.4, 0.8, -out_) * smoothstep(uHalfW + 4.0, uHalfW, side) * 0.5 * wn(p * 4.0 + t);
        float shore = smoothstep(0.16, 0.0, depth) * smoothstep(0.35, 0.65, wn(p * 5.5 + t * 0.2) + 0.25 * wn(p * 15.0));
        float foam = clamp(max(max(churn, trail), max(cliff, shore)), 0.0, 1.0) * calm;
        vec3 foamCol = vec3(0.9, 0.95, 0.97) * light * 1.3;
        col = mix(col, foamCol, foam);

        col = waterFog(col, vW);
        // a soft shoreline: the last few centimetres fade into the bank
        float a = smoothstep(-0.03, 0.12, depth);
      #ifndef REFRACT_SCREEN
        a *= mix(0.78, 0.97, clamp(thick * 0.8, 0.0, 1.0));
        a = max(a, foam * smoothstep(-0.03, 0.12, depth));
      #endif
        gl_FragColor = vec4(col, a);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'pool';
  mesh.position.set(L.pool.x, L.pool.y, L.pool.z);
  mesh.renderOrder = RENDER_ORDER.TRANSPARENT;
  return mesh;
}
