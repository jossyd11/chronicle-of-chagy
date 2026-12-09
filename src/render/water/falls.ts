import { RENDER_ORDER } from '../layers';
import * as THREE from 'three';
import { FALLS, arcAt, type WaterLayout } from '../../core/water';
import { WATER_GLSL, type WaterUniforms } from './waterShared';

/** Falls detail per tier. */
export interface FallsDetail {
  /** 1 (core only) or 3 (back, core, front). */
  shells: 1 | 3;
  rows: number;
  cols: number;
}

/** Back, core and front shells: offset from the centre surface (m), width scale, base opacity. */
const SHELLS = [
  { offset: -0.24, width: 0.94, alpha: 0.6 },
  { offset: 0, width: 1, alpha: 0.85 },
  { offset: 0.22, width: 0.8, alpha: 0.7 },
] as const;

/** Rows over the lead-in on the stream bed before the lip. */
const LEAD_ROWS = 5;

/**
 * The waterfall: up to three curved shells merged into one mesh (one draw call). Each starts on
 * the stream bed upstream of the lip, rolls over the edge and follows the real ballistic arc to
 * the pool. The cross-section bows outward and thickens as it falls; the vertex shader makes the
 * edges wander with the water, and the fragment shader streams strands and clumps at the water's
 * true speed, opens gaps lower down and tears the bottom third into lumps of spray.
 */
export function buildFalls(L: WaterLayout, detail: FallsDetail, shared: WaterUniforms, hf: { heightAt(x: number, z: number): number }): THREE.Mesh {
  const shells = detail.shells === 1 ? [SHELLS[1]] : SHELLS;
  const rows = detail.rows;
  const cols = detail.cols;
  const dir = new THREE.Vector3(L.dir.x, 0, L.dir.z);
  const side = new THREE.Vector3(L.dir.z, 0, -L.dir.x);
  const tEnd = L.fallTime * 1.03;
  const leadT = FALLS.leadIn / FALLS.lipSpeed;

  const pos: number[] = [];
  const nrm: number[] = [];
  const uv: number[] = [];
  const aT: number[] = [];
  const aLayer: number[] = [];
  const idx: number[] = [];
  const centre = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const n = new THREE.Vector3();
  const p = new THREE.Vector3();
  const totalRows = LEAD_ROWS + rows;

  shells.forEach((sh, si) => {
    const base = pos.length / 3;
    for (let r = 0; r <= totalRows; r++) {
      // seconds after the lip: negative on the lead-in, then the fall (rows packed near the top,
      // where the water turns over the edge)
      let t: number;
      if (r < LEAD_ROWS) t = -leadT * (1 - r / LEAD_ROWS);
      else { const k = (r - LEAD_ROWS) / rows; t = tEnd * Math.pow(k, 1.25); }
      if (t <= 0) {
        const s = t * FALLS.lipSpeed;
        centre.set(L.lip.x + dir.x * s, 0, L.lip.z + dir.z * s);
        // on the stream surface, meeting the lip height exactly at t = 0
        centre.y = hf.heightAt(centre.x, centre.z) + 0.3 + 0.03 * (-t / leadT);
        tan.copy(dir);
      } else {
        const a = arcAt(t);
        centre.set(L.lip.x + dir.x * a.out, L.lip.y - a.down, L.lip.z + dir.z * a.out);
        tan.copy(dir).multiplyScalar(FALLS.lipSpeed).setY(-FALLS.gravity * t).normalize();
      }
      // outward normal of the sheet: perpendicular to the flow, away from the cliff
      n.crossVectors(tan, side).normalize();
      if (n.dot(dir) < 0 && t > 0.05) n.negate();
      if (n.y < 0 && t <= 0.05) n.negate();
      const k = Math.max(0, t) / L.fallTime;
      const width = L.widthTop * (1 + FALLS.spread * Math.min(1, k)) * sh.width;
      // the shells meet at the lip and spread apart as the water falls and thickens
      const open = Math.min(1, Math.max(0, t) / 0.35);
      for (let c = 0; c <= cols; c++) {
        const u = c / cols;
        const x = (u - 0.5) * width;
        const bow = (1 - (2 * u - 1) * (2 * u - 1)) * 0.2 * (0.5 + 0.9 * Math.min(1, k));
        const off = (sh.offset * (0.5 + 0.8 * Math.min(1, k)) + bow * (si === 0 && shells.length === 3 ? -0.5 : 1)) * open;
        p.copy(centre).addScaledVector(side, x).addScaledVector(n, off);
        pos.push(p.x, p.y, p.z);
        nrm.push(n.x, n.y, n.z);
        uv.push(u, r / totalRows);
        aT.push(t);
        aLayer.push(shells.length === 3 ? si : 1);
      }
    }
    for (let r = 0; r < totalRows; r++) {
      for (let c = 0; c < cols; c++) {
        const a = base + r * (cols + 1) + c;
        idx.push(a, a + cols + 1, a + 1, a + 1, a + cols + 1, a + cols + 2);
      }
    }
  });

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('aT', new THREE.Float32BufferAttribute(aT, 1));
  geo.setAttribute('aLayer', new THREE.Float32BufferAttribute(aLayer, 1));
  geo.setIndex(idx);
  geo.computeBoundingSphere();

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      ...shared,
      uFallT: { value: L.fallTime },
      uLipSpeed: { value: FALLS.lipSpeed },
      uSide: { value: side },
      uWidth: { value: L.widthTop },
    },
    vertexShader: /* glsl */ `
      attribute float aT, aLayer;
      uniform float uTime, uFallT;
      uniform vec3 uSide;
      varying vec2 vUv; varying float vT, vLayer; varying vec3 vW, vN;
      void main(){
        vUv = uv; vT = aT; vLayer = aLayer; vN = normal;
        vec3 p = position;
        float k = clamp(aT / uFallT, 0.0, 1.0);
        // the edges wander with the water: waves that travel down at the water's own pace
        float ph = aT - uTime;
        float edge = pow(abs(uv.x * 2.0 - 1.0), 2.0);
        float wob = sin(ph * 3.1 + aLayer * 2.0 + uv.x * 4.0) * 0.55 + sin(ph * 7.7 + aLayer * 5.0 - uv.x * 9.0) * 0.3;
        p += uSide * sign(uv.x - 0.5) * edge * wob * (0.22 + 0.75 * k);
        // the sheet breathes in and out a little
        p += normal * sin(ph * 5.3 + uv.x * 13.0 + aLayer) * 0.06 * (0.3 + k);
        vec4 w = modelMatrix * vec4(p, 1.0);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uFallT, uLipSpeed, uWidth;
      uniform vec3 uSide;
      varying vec2 vUv; varying float vT, vLayer; varying vec3 vW, vN;
      ${WATER_GLSL}
      void main(){
        float k = clamp(vT / uFallT, 0.0, 1.0);
        float lead = 1.0 - clamp(-vT * uLipSpeed / 1.4, 0.0, 1.0);
        // the pattern is carried by the water: phase = time since this parcel left the lip
        float ph = vT - uTime;
        float xm = (vUv.x - 0.5) * uWidth * (1.0 + 0.45 * k);
        float L = vLayer;
        float strands = wn(vec2(xm * 2.3 + L * 13.0, ph * 2.2)) * 0.6 + wn(vec2(xm * 6.1 + L * 5.0, ph * 4.6 + 3.0)) * 0.4;
        float clumps = wn(vec2(xm * 0.9 - L * 3.0, ph * 1.3 + 7.0));
        // ragged sides that drift with the flow
        float en = wn(vec2(ph * 1.6, L * 7.0 + floor(vUv.x + 0.5) * 3.0));
        float en2 = wn(vec2(ph * 4.2 + 5.0, L * 3.0 + floor(vUv.x + 0.5) * 9.0));
        float e = abs(vUv.x - 0.5) * 2.0 + (en - 0.5) * (0.35 + 0.55 * k) + (en2 - 0.5) * 0.25;
        float edge = 1.0 - smoothstep(0.5, 0.98, e);
        // gaps open lower down; the front shell only keeps its strongest strands
        float gap = 0.12 + 0.32 * k + (L > 1.5 ? 0.22 : 0.0) - (L < 0.5 ? 0.1 : 0.0);
        float sheet = smoothstep(gap, gap + 0.32, strands * 0.75 + clumps * 0.35);
        // the bottom third tears into lumps of spray
        float tear = smoothstep(0.62, 1.0, k);
        float lumps = wn(vec2(xm * 1.7 + L * 9.0, ph * 3.4)) * 0.65 + wn(vec2(xm * 4.4, ph * 8.0 + 1.0)) * 0.35;
        sheet *= 1.0 - tear * (1.0 - smoothstep(tear * 0.55, tear * 0.55 + 0.18, lumps));
        float baseA = L < 0.5 ? 0.6 : (L > 1.5 ? 0.7 : 0.85);
        float a = sheet * edge * baseA * smoothstep(0.0, 0.55, lead);
        if (a < 0.004) discard;

        // aerated white grows as the water falls and churns; glassy and clear over the lip
        float aer = clamp(0.1 + 0.6 * k + (strands - 0.5) * 1.1 + tear * 0.3, 0.0, 1.0) * (L < 0.5 ? 0.75 : 1.0);
        vec3 n = normalize(vN + uSide * (strands - 0.5) * 0.6);
        vec3 v = normalize(cameraPosition - vW);
        if (dot(n, v) < 0.0) n = -n;
        vec3 light = waterLight(n);
        vec3 body = vec3(0.07, 0.22, 0.25) * light * 1.1;
        vec3 foam = vec3(0.9, 0.96, 1.0) * light * 1.6;
        vec3 col = mix(body, foam, aer);
        float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
        col += waterSky(reflect(-v, n)) * fres * (0.55 - 0.35 * aer);
        // sun glints on the strands, a little over 1.0 so bloom just catches them
        float glint = pow(max(dot(reflect(-uSunDir, n), v), 0.0), 40.0) * smoothstep(0.55, 0.9, strands);
        col += uSunCol * glint * 1.4 * (1.0 - uNight * 0.85);
        // the back shell sits in the cliff's shadow
        col *= L < 0.5 ? 0.72 : 1.0;
        col = waterFog(col, vW);
        gl_FragColor = vec4(col, a);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'falls';
  mesh.renderOrder = RENDER_ORDER.TRANSPARENT + 1;
  return mesh;
}
