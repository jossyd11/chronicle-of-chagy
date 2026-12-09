import { CLOUD_GLSL, cloudUniforms } from '../clouds';
import { DETAIL_GLSL, DetailArray } from './detailArray';
import * as THREE from 'three';
import type { Heightfield, TerrainPatch } from '../../core/terrain';
import { fbm, ridged } from '../../core/terrain/noise';
import { clamp, smoothstep } from '../../core/math';
import { DESERT } from '../../core/map';
import { waterLayout, wetAt, type WaterLayout } from '../../core/water';
import { REGION_GLSL } from '../regionGlsl';
import { BURN_GROUND_GLSL, type BurnUniforms } from '../fire/burnGlsl';

/**
 * Terrain patch meshes (design.md section 4): one mesh per feature, built from the shared
 * heightfield. Colour is baked per vertex from slope, height, cavity and noise, then a shader
 * patch adds rock strata, fine bump and snow sparkle. Where the ground is flat at the patch edge
 * the mesh dips under the flat ground plane, and its colour fades into the ground shader's own
 * earth formula, so the join is invisible.
 */

/** Rock and soil palette, linear RGB. */
const PAL = {
  soil: new THREE.Color(0.22, 0.14, 0.07),
  grassDry: new THREE.Color(0.36, 0.27, 0.09),
  rockWarm: new THREE.Color(0.52, 0.34, 0.2),
  rockDark: new THREE.Color(0.2, 0.12, 0.08),
  rockPale: new THREE.Color(0.72, 0.58, 0.44),
  trail: new THREE.Color(0.56, 0.42, 0.27),
  sandstone: new THREE.Color(0.58, 0.38, 0.2),
  sandstoneDeep: new THREE.Color(0.38, 0.2, 0.1),
  sand: new THREE.Color(0.55, 0.42, 0.25),
  snow: new THREE.Color(0.86, 0.9, 0.97),
  snowShade: new THREE.Color(0.55, 0.64, 0.8),
  wetRock: new THREE.Color(0.08, 0.075, 0.07),
};

export interface TerrainMeshOptions {
  /** Metres between vertices: 0.5 on high and medium, 1 on low. */
  step: number;
  shadows: boolean;
  /** Fire burn-map uniforms: slopes char and glow like the flat ground. */
  burn?: BurnUniforms;
}

export class TerrainMeshes {
  readonly group = new THREE.Group();
  readonly material: THREE.MeshStandardMaterial;
  private readonly shader: { uniforms: Record<string, THREE.IUniform> } = { uniforms: {} };
  /** Soil, sand, rock and snow detail (render/terrain/detailArray.ts). */
  readonly detail = new DetailArray();
  /** Where the Mesa's water is, for the wet-rock bake. */
  private readonly water: WaterLayout | null;

  constructor(private readonly hf: Heightfield, opts: TerrainMeshOptions, earth: { value: THREE.Color }) {
    this.water = hf.patches.some((p) => p.id === 'mesa') ? waterLayout(hf) : null;
    this.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0, flatShading: false });
    this.shader.uniforms = { uEarth: earth, uTime: { value: 0 }, uNight: { value: 0 }, ...cloudUniforms, ...this.detail.uniforms, ...(opts.burn ?? {}) };
    const burn = opts.burn !== undefined;
    this.material.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.shader.uniforms);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aInfo;\nattribute float aWet;\nvarying vec3 vInfo;\nvarying vec3 vWorld;\nvarying float vWet;\nvarying vec3 vWN;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvInfo = aInfo;\nvWN = normal;\nvWet = aWet;\nvWorld = (modelMatrix * vec4(position, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vInfo; varying vec3 vWorld; varying float vWet;
          uniform vec3 uEarth; uniform float uTime, uNight;
          ${CLOUD_GLSL}
          ${DETAIL_GLSL}
          ${REGION_GLSL}
          ${burn ? BURN_GROUND_GLSL : ''}
          float th(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
          float tn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
            return mix(mix(th(i),th(i+vec2(1,0)),f.x), mix(th(i+vec2(0,1)),th(i+vec2(1,1)),f.x), f.y); }
          float tn3(vec3 p){ return tn(p.xz + p.y * 1.7) * 0.6 + tn(p.xy * 1.3 + p.z) * 0.4; }
          // the flat ground shader's savanna and desert look, for a seamless foot
          vec3 groundLook(vec2 p){
            float n = tn(p*0.45)*0.6 + tn(p*2.3)*0.4;
            vec3 col = uEarth * (0.55 + n * 1.1);
            vec2 rw2 = regionW2(p);
            float ripple = tn(p * vec2(0.06, 0.22)) * 0.5 + tn(p * vec2(0.5, 1.8)) * 0.18;
            vec3 sand = mix(vec3(0.58, 0.44, 0.26), vec3(0.74, 0.58, 0.34), ripple + 0.5 * n) * (0.8 + 0.3 * tn(p * 0.05));
            return mix(col, sand, rw2.x);
          }`)
        // rock strata and grain modulate the baked colour, strongest on steep faces
        .replace('#include <color_fragment>', `#include <color_fragment>
          float steep = vInfo.x;
          diffuseColor.rgb *= cloudShade(vWorld.xz);
          if (uDetailAmt > 0.001) diffuseColor.rgb *= terrainDetail(vWorld, steep, vInfo.z, regionW2(vWorld.xz).x);
          float strata = sin(vWorld.y * 3.1 + tn(vWorld.xz * 0.15) * 6.0) * 0.5 + 0.5;
          float grain = tn3(vWorld * 2.7);
          diffuseColor.rgb *= mix(1.0, 0.62 + 0.62 * strata, steep * 0.9) * (0.86 + 0.28 * grain);
          // snow sparkle
          float sp = step(0.985, th(floor(vWorld.xz * 9.0) + floor(vWorld.y * 9.0))) * vInfo.z;
          diffuseColor.rgb += vec3(0.6) * sp * (0.5 + 0.5 * sin(uTime * 2.0 + th(floor(vWorld.xz * 9.0)) * 40.0));
          // wet rock by the falls, the pool and the stream: dark, with thin streams running down
          // the steep faces
          float drip = smoothstep(0.6, 0.85, tn(vec2((vWorld.x + vWorld.z) * 6.5, vWorld.y * 0.45 + uTime * 1.1))) * steep;
          diffuseColor.rgb *= mix(1.0, 0.4 - drip * 0.1, vWet);`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, 0.32 - drip * 0.16, vWet);`)
        // fine bump: perturb the normal with a cheap noise gradient on rock
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          {
            vec3 q = vWorld * 1.9;
            float e = 0.15;
            float b0 = tn3(q);
            vec3 gb = vec3(tn3(q + vec3(e,0,0)) - b0, tn3(q + vec3(0,e,0)) - b0, tn3(q + vec3(0,0,e)) - b0) / e;
            vec3 bumpV = (viewMatrix * vec4(gb, 0.0)).xyz;
            normal = normalize(normal - bumpV * 0.22 * (0.25 + vInfo.x));
          }`)
        // fade into the flat ground at the foot, after tone mapping so it matches the unlit ground shader
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>
          gl_FragColor.rgb = mix(gl_FragColor.rgb, groundLook(vWorld.xz) * mix(1.0, 0.5, uNight), vInfo.y);
          ${burn ? 'gl_FragColor.rgb = burnGround(gl_FragColor.rgb, vWorld.xz, uNight);' : ''}`);
    };
    for (const p of hf.patches) this.group.add(this.buildPatch(p, opts));
  }

  private buildPatch(p: TerrainPatch, opts: TerrainMeshOptions): THREE.Mesh {
    const hf = this.hf;
    const step = opts.step;
    const nx = Math.ceil((p.x1 - p.x0) / step) + 1;
    const nz = Math.ceil((p.z1 - p.z0) / step) + 1;
    const pos = new Float32Array(nx * nz * 3);
    const col = new Float32Array(nx * nz * 3);
    const info = new Float32Array(nx * nz * 3);
    const wetA = new Float32Array(nx * nz);
    const c = new THREE.Color();
    const summit = hf.summits.find((s) => s.id === p.id);
    const snowLine = summit?.snowLine ?? null;
    const isMesa = p.id === 'mesa';
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const x = p.x0 + i * step;
        const z = p.z0 + j * step;
        const k = j * nx + i;
        let h = hf.heightAt(x, z);
        const slope = hf.slopeAt(x, z);
        // render-only rubble on steep faces: a few centimetres, so feet never visibly float
        const steep = smoothstep(0.7, 1.9, slope);
        h += (ridged(x * 0.55, z * 0.55, 2, 3) - 0.5) * 0.22 * steep;
        // cavity: how far below the local average this point sits (gullies get darker)
        const avg = (hf.heightAt(x + 1.5, z) + hf.heightAt(x - 1.5, z) + hf.heightAt(x, z + 1.5) + hf.heightAt(x, z - 1.5)) * 0.25;
        const cavity = clamp((avg - hf.heightAt(x, z)) * 0.6, -0.5, 1);
        const n = fbm(x * 0.08, z * 0.08, 3, 17);
        const flat = Math.abs(h) < 0.03 && slope < 0.03;
        pos[k * 3] = x;
        pos[k * 3 + 1] = flat ? -0.12 : h;
        pos[k * 3 + 2] = z;

        // base: soil and dry grass low and on gentle ground, rock on steep faces and cliff bands
        if (isMesa) {
          const band = 0.5 + 0.5 * Math.sin(h * 2.6 + n * 5);
          c.copy(PAL.sandstoneDeep).lerp(PAL.sandstone, band * 0.8 + n * 0.3);
        } else {
          // layered rock: warm bands with pale caps, darkest on the steep risers between shelves
          const band = 0.5 + 0.5 * Math.sin(h * 1.7 + n * 4);
          c.copy(PAL.rockDark).lerp(PAL.rockWarm, 0.35 + band * 0.55).lerp(PAL.rockPale, smoothstep(0.6, 0.9, n) * 0.35);
          c.multiplyScalar(1.05 - steep * 0.35);
        }
        const gentle = 1 - smoothstep(0.35, 0.75, slope);
        const desert = 1 - smoothstep(DESERT.r - 6, DESERT.r + 14, Math.hypot(x - DESERT.x, z - DESERT.z));
        const lowSoil = PAL.soil.clone().lerp(PAL.grassDry, 0.35 + n * 0.5).lerp(PAL.sand, desert);
        c.lerp(lowSoil, gentle * (isMesa ? 0.35 : 0.85));
        // snow above the snow line, settling on gentle ground first and thinning on cliffs
        let snow = 0;
        const tr = hf.trailAt(x, z);
        if (snowLine !== null) {
          snow = smoothstep(snowLine - 2, snowLine + 2, h + (n - 0.5) * 6) * (1 - smoothstep(1.1, 2.2, slope) * 0.6) * (1 - tr * 0.6);
          c.lerp(PAL.snowShade.clone().lerp(PAL.snow, 0.45 + gentle * 0.55), snow);
        }
        // packed dirt trails, with darker ruts down the middle
        if (tr > 0.01) c.lerp(PAL.trail.clone().multiplyScalar(0.85 + 0.25 * fbm(x * 0.9, z * 0.9, 2, 5)), tr * 0.9);
        // wet rock around the falls, the pool and the stream (shaded darker and glossier in the shader)
        const wet = isMesa && this.water ? wetAt(this.water, x, h, z, fbm(x * 0.4, z * 0.4, 2, 29)) : 0;
        if (wet > 0) c.lerp(PAL.wetRock, wet * 0.4);
        wetA[k] = wet;
        c.multiplyScalar(1 - Math.max(0, cavity) * 0.45 + Math.max(0, -cavity) * 0.15);
        col[k * 3] = c.r;
        col[k * 3 + 1] = c.g;
        col[k * 3 + 2] = c.b;
        // x: steepness (rock detail), y: blend to the flat ground look at the foot, z: snow
        info[k * 3] = steep;
        info[k * 3 + 1] = 1 - smoothstep(0.03, 0.8, h);
        info[k * 3 + 2] = snow;
      }
    }
    const idx: number[] = [];
    for (let j = 0; j < nz - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const a = j * nx + i;
        const b = a + 1;
        const d = a + nx;
        const e = d + 1;
        // split each quad along the diagonal that better follows the surface
        const h0 = pos[a * 3 + 1] + pos[e * 3 + 1];
        const h1 = pos[b * 3 + 1] + pos[d * 3 + 1];
        if (Math.abs(pos[a * 3 + 1] - pos[e * 3 + 1]) < Math.abs(pos[b * 3 + 1] - pos[d * 3 + 1]) || h0 === h1) idx.push(a, d, e, a, e, b);
        else idx.push(a, d, b, b, d, e);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aInfo', new THREE.BufferAttribute(info, 3));
    geo.setAttribute('aWet', new THREE.BufferAttribute(wetA, 1));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.name = `terrain-${p.id}`;
    mesh.castShadow = opts.shadows;
    mesh.receiveShadow = opts.shadows;
    return mesh;
  }

  update(time: number, night: number): void {
    this.shader.uniforms.uTime.value = time;
    this.shader.uniforms.uNight.value = night;
  }

  dispose(): void {
    this.detail.dispose();
    for (const m of this.group.children) (m as THREE.Mesh).geometry.dispose();
    this.material.dispose();
  }
}
