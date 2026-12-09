import { RENDER_ORDER } from './layers';
import * as THREE from 'three';

const CAP = 700;

export type DecalKind = 'skid' | 'scorch' | 'pit';

/**
 * Marks the world remembers: tyre skids, scorch from explosions, pits from impacts. A ring buffer
 * of instanced quads, one draw call. Old marks fade.
 */
export class Decals {
  readonly mesh: THREE.Mesh;
  private readonly aPos: THREE.InstancedBufferAttribute;
  private readonly aSize: THREE.InstancedBufferAttribute;
  private readonly aCol: THREE.InstancedBufferAttribute;
  private readonly ages = new Float32Array(CAP);
  private readonly base = new Float32Array(CAP);
  private head = 0;
  private fadeT = 0;

  constructor() {
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, 0, -0.5, 0.5, 0, -0.5, -0.5, 0, 0.5, 0.5, 0, 0.5]), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), 2));
    geo.setIndex([0, 2, 1, 1, 2, 3]);
    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3), 3);
    this.aSize = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3), 3);
    this.aCol = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4);
    geo.setAttribute('aPos', this.aPos);
    geo.setAttribute('aSize', this.aSize);
    geo.setAttribute('aCol', this.aCol);
    geo.instanceCount = CAP;
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      vertexShader: /* glsl */ `
        attribute vec3 aPos; attribute vec3 aSize; attribute vec4 aCol;
        varying vec2 vUv; varying vec4 vCol; varying float vShape;
        void main(){
          float c = cos(aPos.z), s = sin(aPos.z);
          vec2 p = position.xz * aSize.xy;
          vec3 w = vec3(aPos.x + p.x * c - p.y * s, 0.035, aPos.y + p.x * s + p.y * c);
          vUv = uv; vCol = aCol; vShape = aSize.z;
          gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv; varying vec4 vCol; varying float vShape;
        void main(){
          vec2 d = vUv - 0.5;
          float a = vShape > 0.5 ? smoothstep(0.5, 0.15, length(d)) : smoothstep(0.5, 0.3, abs(d.x)) * smoothstep(0.5, 0.42, abs(d.y));
          gl_FragColor = vec4(vCol.rgb, vCol.a * a);
        }
      `,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = RENDER_ORDER.TRANSPARENT;
    this.clear();
  }

  add(kind: DecalKind, x: number, z: number, rot: number, size: number): void {
    const i = this.head;
    this.head = (this.head + 1) % CAP;
    const round = kind !== 'skid';
    this.aPos.setXYZ(i, x, z, rot);
    this.aSize.setXYZ(i, kind === 'skid' ? 0.34 : size, kind === 'skid' ? size : size, round ? 1 : 0);
    const a = kind === 'skid' ? 0.5 : kind === 'scorch' ? 0.7 : 0.55;
    this.base[i] = a;
    this.ages[i] = 0;
    if (kind === 'skid') this.aCol.setXYZW(i, 0.02, 0.018, 0.02, a);
    else if (kind === 'scorch') this.aCol.setXYZW(i, 0.01, 0.008, 0.006, a);
    else this.aCol.setXYZW(i, 0.1, 0.07, 0.05, a);
    this.aPos.needsUpdate = this.aSize.needsUpdate = this.aCol.needsUpdate = true;
  }

  update(dt: number): void {
    this.fadeT += dt;
    if (this.fadeT < 0.5) return;
    const step = this.fadeT;
    this.fadeT = 0;
    for (let i = 0; i < CAP; i++) {
      if (this.base[i] <= 0) continue;
      this.ages[i] += step;
      const k = Math.min(1, Math.max(0, (this.ages[i] - 40) / 80));
      this.aCol.setW(i, this.base[i] * (1 - k));
      if (k >= 1) this.base[i] = 0;
    }
    this.aCol.needsUpdate = true;
  }

  clear(): void {
    this.base.fill(0);
    this.ages.fill(0);
    for (let i = 0; i < CAP; i++) { this.aPos.setXYZ(i, 0, 0, 0); this.aSize.setXYZ(i, 0, 0, 0); this.aCol.setXYZW(i, 0, 0, 0, 0); }
    this.aPos.needsUpdate = this.aSize.needsUpdate = this.aCol.needsUpdate = true;
    this.head = 0;
  }
}
