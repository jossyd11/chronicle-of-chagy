import * as THREE from 'three';
import type { Ped } from '../core/crowd';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Civilians as one instanced mesh with a vertex-shader walk cycle: legs swing, the torso bobs and
 * the whole figure leans into a run. One draw call for the entire crowd, no skeletons.
 */
export class CrowdMesh {
  readonly mesh: THREE.Mesh;
  private readonly aPos: THREE.InstancedBufferAttribute;
  private readonly aMotion: THREE.InstancedBufferAttribute;
  private readonly uniforms: Record<string, THREE.IUniform>;

  constructor(readonly capacity: number) {
    const part = (g: THREE.BufferGeometry, id: number): THREE.BufferGeometry => {
      const n = g.getAttribute('position').count;
      g.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(n).fill(id), 1));
      return g.toNonIndexed();
    };
    const torso = new THREE.BoxGeometry(0.46, 0.62, 0.26).translate(0, 1.0, 0);
    const head = new THREE.BoxGeometry(0.26, 0.28, 0.26).translate(0, 1.5, 0);
    const legL = new THREE.BoxGeometry(0.17, 0.7, 0.18).translate(-0.12, -0.35, 0).translate(0, 0.7, 0);
    const legR = new THREE.BoxGeometry(0.17, 0.7, 0.18).translate(0.12, -0.35, 0).translate(0, 0.7, 0);
    const geo = mergeGeometries([part(torso, 0), part(head, 1), part(legL, 2), part(legR, 3)])!;
    const ig = new THREE.InstancedBufferGeometry();
    ig.index = geo.index;
    ig.setAttribute('position', geo.getAttribute('position'));
    ig.setAttribute('normal', geo.getAttribute('normal'));
    ig.setAttribute('aPart', geo.getAttribute('aPart'));
    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.aMotion = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    ig.setAttribute('aPos', this.aPos);
    ig.setAttribute('aMotion', this.aMotion);
    ig.instanceCount = 0;
    this.uniforms = {
      uSky: { value: new THREE.Color(1, 0.7, 0.4) },
      uGround: { value: new THREE.Color(0.1, 0.08, 0.1) },
      uFogColor: { value: new THREE.Color(0.36, 0.24, 0.14) },
      uFogDensity: { value: 0.011 },
      uNight: { value: 0 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute float aPart; attribute vec4 aPos; attribute vec4 aMotion;
        varying vec3 vCol; varying vec3 vN; varying float vFog; varying float vPart;
        void main(){
          vec3 p = position;
          float swing = sin(aMotion.x) * aMotion.y;
          if (aPart > 1.5) {
            float dir = aPart > 2.5 ? -1.0 : 1.0;
            float a = swing * dir * 0.9;
            float y0 = p.y - 0.7;
            p.y = 0.7 + y0 * cos(a) - p.z * sin(a);
            p.z = y0 * sin(a) + p.z * cos(a);
          }
          p.y += abs(sin(aMotion.x)) * aMotion.y * 0.05 * step(aPart, 1.5);
          p.z += aMotion.z * 0.18 * p.y;
          float c = cos(aPos.z), s = sin(aPos.z);
          vec3 w = vec3(aPos.x + p.x * c + p.z * s, p.y, aPos.y - p.x * s + p.z * c);
          vN = vec3(normal.x * c + normal.z * s, normal.y, -normal.x * s + normal.z * c);
          float h = fract(aPos.w * 7.31);
          vec3 cloth = 0.35 + 0.65 * vec3(fract(h * 3.1), fract(h * 5.7 + 0.3), fract(h * 9.3 + 0.6));
          vec3 skin = vec3(0.45, 0.3, 0.22) * (0.6 + 0.8 * fract(h * 13.0));
          vCol = aPart < 0.5 ? cloth : aPart < 1.5 ? skin : cloth * 0.45;
          vPart = aPart;
          vec4 mv = viewMatrix * vec4(w, 1.0);
          vFog = -mv.z;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uSky, uGround, uFogColor; uniform float uFogDensity, uNight;
        varying vec3 vCol; varying vec3 vN; varying float vFog; varying float vPart;
        void main(){
          vec3 n = normalize(vN);
          vec3 light = mix(uGround, uSky, 0.5 + 0.5 * n.y) * 0.9;
          vec3 col = vCol * light + vCol * 0.12;
          col += step(vPart, 0.5) * vec3(0.05, 0.4, 0.4) * uNight * 0.25;
          float f = 1.0 - exp(-pow(uFogDensity * vFog, 2.0));
          gl_FragColor = vec4(mix(col, uFogColor, f), 1.0);
        }
      `,
    });
    this.mesh = new THREE.Mesh(ig, mat);
    this.mesh.frustumCulled = false;
  }

  setLook(sky: THREE.Color, ground: THREE.Color, fog: THREE.Color, density: number, night: number): void {
    (this.uniforms.uSky.value as THREE.Color).copy(sky).multiplyScalar(0.8);
    (this.uniforms.uGround.value as THREE.Color).copy(ground);
    (this.uniforms.uFogColor.value as THREE.Color).copy(fog);
    this.uniforms.uFogDensity.value = density;
    this.uniforms.uNight.value = night;
  }

  /** Write the visible civilians for this frame. */
  sync(peds: readonly Ped[], px: number, pz: number): void {
    let n = 0;
    for (const p of peds) {
      if (n >= this.capacity) break;
      if (Math.abs(p.x - px) > 70 || Math.abs(p.z - pz) > 70) continue;
      this.aPos.setXYZW(n, p.x, p.z, p.heading, p.hue);
      this.aMotion.setXYZW(n, p.phase, Math.min(1, p.speed / 2.4), p.speed > 3.5 ? 0.35 : 0, 0);
      n++;
    }
    (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = n;
    this.aPos.needsUpdate = true;
    this.aMotion.needsUpdate = true;
  }
}
