import * as THREE from 'three';
import type { Heightfield } from '../../core/terrain';
import { WATER } from '../../core/terrain';
import { resample } from '../../core/terrain/buildTerrain';

/**
 * The plunge pool and the plateau stream, as they were before the water upgrade (moved here
 * unchanged from \`terrain/water.ts\`; step 3 of the water brief replaces them).
 */

const WATER_COMMON = /* glsl */ `
  float wh(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
  float wn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
    return mix(mix(wh(i),wh(i+vec2(1,0)),f.x), mix(wh(i+vec2(0,1)),wh(i+vec2(1,1)),f.x), f.y); }
`;

export function buildPool(impact: { x: number; z: number }, mats: THREE.ShaderMaterial[]): THREE.Mesh {
const pool = { x: WATER.pool.x, z: WATER.pool.z };
  const geo = new THREE.CircleGeometry(WATER.pool.r + 0.6, 56).rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uImpact: { value: new THREE.Vector2(impact.x, impact.z) }, uCenter: { value: new THREE.Vector2(pool.x, pool.z) }, uR: { value: WATER.pool.r + 0.6 }, uSky: { value: new THREE.Color(1, 0.75, 0.5) } },
    vertexShader: /* glsl */ `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      varying vec3 vW; uniform float uTime, uR; uniform vec2 uImpact, uCenter; uniform vec3 uSky;
      ${WATER_COMMON}
      void main(){
        vec2 p = vW.xz;
        float d = length(p - uImpact);
        // rings racing outward from where the falls land, fading with distance
        float rings = sin(d * 5.0 - uTime * 7.0) * 0.5 + 0.5;
        rings *= exp(-d * 0.32);
        float chop = wn(p * 1.8 + vec2(uTime * 0.6, -uTime * 0.4)) * 0.5 + wn(p * 4.3 - uTime * 0.9) * 0.5;
        float foam = smoothstep(2.6, 0.0, d) * (0.55 + 0.45 * wn(p * 6.0 + uTime * 2.0));
        foam = max(foam, smoothstep(0.55, 0.95, chop) * exp(-d * 0.25) * 0.6);
        vec3 deep = vec3(0.03, 0.14, 0.17);
        vec3 shallow = vec3(0.1, 0.36, 0.38);
        float rim = length(p - uCenter) / uR;
        vec3 col = mix(deep, shallow, smoothstep(0.55, 1.0, rim));
        // sky glints on the moving surface
        col += uSky * (rings * 0.25 + smoothstep(0.7, 0.95, chop) * 0.22);
        // Fresnel: grazing views mirror the sky, steep views look down into the water
        vec3 vd = normalize(cameraPosition - vW);
        vec3 n = normalize(vec3((wn(p * 2.2 + uTime * 0.5) - 0.5) * 0.35 + rings * 0.08, 1.0, (wn(p * 2.6 - uTime * 0.4) - 0.5) * 0.35));
        float fres = pow(1.0 - max(dot(vd, n), 0.0), 3.0);
        col = mix(col, uSky * 0.75, clamp(0.12 + fres * 0.8, 0.0, 0.8));
        col = mix(col, vec3(0.9, 0.97, 1.0), foam);
        float a = mix(0.82, 0.55, smoothstep(0.8, 1.0, rim)) * (1.0 - smoothstep(0.96, 1.0, rim));
        gl_FragColor = vec4(col, a);
      }`,
  });
  mats.push(mat);
  const m = new THREE.Mesh(geo, mat);
  m.position.set(pool.x, WATER.poolLevel, pool.z);
  m.renderOrder = 2;
  return m;
}

export function buildStream(hf: Heightfield, lip: { x: number; z: number }, mats: THREE.ShaderMaterial[]): THREE.Mesh {
  const pts = resample(WATER.stream, 0.5).filter((p) => p.z >= lip.z - 0.01 || Math.hypot(p.x - lip.x, p.z - lip.z) < 0.5);
  const half = WATER.streamHalfWidth * 0.78;
  const pos: number[] = [];
  const uv: number[] = [];
  let len = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const tx = b.x - a.x;
    const tz = b.z - a.z;
    const tl = Math.hypot(tx, tz) || 1;
    const nx = -tz / tl;
    const nz = tx / tl;
    if (i > 0) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    const y = hf.heightAt(pts[i].x, pts[i].z) + 0.32;
    pos.push(pts[i].x + nx * half, y, pts[i].z + nz * half, pts[i].x - nx * half, y, pts[i].z - nz * half);
    uv.push(len, 0, len, 1);
  }
  const idx: number[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = i * 2;
    idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uLen: { value: len }, uSky: { value: new THREE.Color(1, 0.75, 0.5) } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv; uniform float uTime, uLen; uniform vec3 uSky;
      ${WATER_COMMON}
      void main(){
        // faster near the lip
        float speed = 1.4 + 2.2 * smoothstep(uLen - 8.0, uLen, vUv.x);
        vec2 q = vec2(vUv.x * 1.2 - uTime * speed, vUv.y * 3.0);
        float ripple = wn(q * vec2(1.0, 1.4)) * 0.6 + wn(q * vec2(2.6, 3.1) + 7.0) * 0.4;
        float bank = smoothstep(0.32, 0.0, vUv.y) + smoothstep(0.68, 1.0, vUv.y);
        float foam = smoothstep(0.62, 0.9, ripple) * (0.4 + bank * 0.6) + smoothstep(uLen - 3.0, uLen, vUv.x) * 0.5;
        vec3 col = mix(vec3(0.05, 0.22, 0.25), vec3(0.16, 0.45, 0.48), ripple);
        col += uSky * smoothstep(0.75, 0.95, ripple) * 0.25;
        col = mix(col, vec3(0.9, 0.97, 1.0), clamp(foam, 0.0, 1.0) * 0.8);
        float a = 0.78 * smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.88, vUv.y);
        gl_FragColor = vec4(col, a);
      }`,
  });
  mats.push(mat);
  const m = new THREE.Mesh(geo, mat);
  m.renderOrder = 2;
  return m;
}

