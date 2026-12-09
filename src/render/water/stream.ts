import { RENDER_ORDER } from '../layers';
import * as THREE from 'three';
import { FALLS, type WaterLayout } from '../../core/water';
import { TERRAIN_GLSL } from '../terrain/heightTexture';
import { WATER_GLSL, type WaterUniforms } from './waterShared';
import { RIPPLE_GLSL, SURFACE_GLSL, refractionDefines, type RefractionMode, type SurfaceUniforms } from './waterSurface';
import { refractShared } from './refraction';

/** Slow water up on the plateau, m/s; it speeds up to the falls' lip speed over the last stretch. */
const SPRING_SPEED = 0.75;
const SPEEDUP = 10;

/** Flow speed (m/s) `s` metres down a stream of length `len`. */
export function streamSpeed(s: number, len: number): number {
  const k = Math.min(1, Math.max(0, (s - (len - SPEEDUP)) / SPEEDUP));
  return SPRING_SPEED + (FALLS.lipSpeed - SPRING_SPEED) * k * k * (3 - 2 * k);
}

/**
 * The plateau stream: a ribbon down the carved channel, a little wider than the water so the
 * banks are wherever the real terrain rises above the surface. Every vertex knows how long the
 * water took to get there, so the flow pattern moves at the local speed and stretches as the
 * stream speeds up toward the lip; it gets whiter there and at the banks.
 */
export function buildStream(L: WaterLayout, refraction: RefractionMode, shared: WaterUniforms, surface: SurfaceUniforms, terrain: Record<string, THREE.IUniform>): THREE.Mesh {
  const pts = L.streamSurface;
  const half = L.streamHalf * 1.2;
  const pos: number[] = [];
  const flow: number[] = [];
  const info: number[] = [];
  const idx: number[] = [];
  let s = 0;
  let travel = 0;
  const lens: number[] = [0];
  for (let i = 1; i < pts.length; i++) lens.push(lens[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  const len = lens[lens.length - 1];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const tx = b.x - a.x, tz = b.z - a.z;
    const tl = Math.hypot(tx, tz) || 1;
    const fx = tx / tl, fz = tz / tl;
    if (i > 0) {
      const ds = lens[i] - lens[i - 1];
      travel += ds / streamSpeed((lens[i] + lens[i - 1]) / 2, len);
      s = lens[i];
    }
    const v = streamSpeed(s, len);
    for (const side of [-1, 1]) {
      pos.push(pts[i].x - fz * half * side, pts[i].y, pts[i].z + fx * half * side);
      flow.push(fx, fz);
      // x: seconds of travel from the spring, y: across (-1..1), z: metres down, w: local speed
      info.push(travel, side, s, v);
    }
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const a = i * 2;
    idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 2));
  geo.setAttribute('aInfo', new THREE.Float32BufferAttribute(info, 4));
  geo.setIndex(idx);
  geo.computeBoundingSphere();

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    defines: refractionDefines(refraction),
    uniforms: { ...shared, ...surface, ...terrain, ...(refraction === 'screen' ? refractShared : {}), uLen: { value: len }, uHalf: { value: half } },
    vertexShader: /* glsl */ `
      attribute vec2 aFlow; attribute vec4 aInfo;
      varying vec3 vW; varying float vViewZ; varying vec2 vFlow; varying vec4 vInfo;
      void main(){
        vFlow = aFlow; vInfo = aInfo;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        vec4 mv = viewMatrix * w;
        vViewZ = mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uLen, uHalf;
      varying vec3 vW; varying float vViewZ; varying vec2 vFlow; varying vec4 vInfo;
      ${WATER_GLSL}
      ${TERRAIN_GLSL}
      ${RIPPLE_GLSL}
      ${SURFACE_GLSL}
      void main(){
        vec2 p = vW.xz;
        float depth = vW.y - 0.02 - terrainH(p);
        if (depth < -0.03) discard;
        float t = uTime;
        float s = vInfo.z;
        float speed = vInfo.w;
        float across = vInfo.y * uHalf;
        // the pattern rides the water: phase is how long ago this water left the spring
        float ph = vInfo.x - t;
        vec2 q = vec2(across * 1.6, ph * 1.4);
        float e = 0.08;
        float n0 = wn(q) * 0.6 + wn(q * vec2(2.3, 2.9) + 4.0) * 0.4;
        float nA = wn(q + vec2(e, 0.0)) * 0.6 + wn((q + vec2(e, 0.0)) * vec2(2.3, 2.9) + 4.0) * 0.4;
        float nT = wn(q + vec2(0.0, e)) * 0.6 + wn((q + vec2(0.0, e)) * vec2(2.3, 2.9) + 4.0) * 0.4;
        vec2 sideDir = vec2(-vFlow.y, vFlow.x);
        // d/d(across) and d/d(along): along the flow the pattern is stretched by the speed
        vec2 g = sideDir * (nA - n0) / e * 1.6 + vFlow * (nT - n0) / e * 1.4 / max(speed, 0.3);
        float rough = 0.05 + 0.05 * smoothstep(uLen - 8.0, uLen, s);
        g *= rough * (1.0 - uSnow * 0.5);
        g += rippleField(p).yz * 0.9 + rainRings(p, t);
        vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
        vec3 v = normalize(cameraPosition - vW);
        vec3 light = waterLight(vec3(0.0, 1.0, 0.0));
        float thick;
        vec3 under = underwater(n, vW, max(depth, 0.0), vViewZ, light, thick);
        vec3 col = surfaceShade(under, n, v);
        // whitewater toward the lip, and where the water runs thin over the banks
        float lip = smoothstep(uLen - 6.0, uLen - 0.3, s);
        float white = smoothstep(0.62 - lip * 0.25, 0.9 - lip * 0.2, n0) * (0.25 + lip * 0.75);
        float bank = smoothstep(0.1, 0.0, depth) * smoothstep(0.4, 0.7, wn(p * 6.0 + vFlow * t * 0.8));
        float foam = clamp(max(white, bank), 0.0, 1.0);
        col = mix(col, vec3(0.9, 0.95, 0.97) * light * 1.3, foam);
        col = waterFog(col, vW);
        float a = smoothstep(-0.03, 0.08, depth) * (1.0 - smoothstep(uLen - 0.8, uLen, s));
      #ifndef REFRACT_SCREEN
        a *= mix(0.8, 0.96, clamp(thick * 1.2, 0.0, 1.0));
      #endif
        gl_FragColor = vec4(col, a);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'stream';
  mesh.renderOrder = RENDER_ORDER.TRANSPARENT;
  return mesh;
}
