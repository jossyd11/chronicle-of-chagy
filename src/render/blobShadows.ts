import * as THREE from 'three';
import type { Blob } from '../core/blobShadows';
import { RENDER_ORDER } from './layers';

const MAX = 48;

/**
 * Soft shadow decals under characters and props: one instanced draw call, layer TRANSPARENT.
 * Low tier: the only shadow there is (a blob). Medium: a contact shadow that seats things on
 * the ground under the real shadow. High: not used. The decals take the scene fog, so they fade
 * into the haze like everything else.
 */
export class BlobShadows {
  readonly mesh: THREE.InstancedMesh;
  private readonly strength: THREE.InstancedBufferAttribute;
  private readonly dummy = new THREE.Object3D();

  constructor() {
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.strength = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1);
    this.strength.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aStrength', this.strength);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: true,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uColor: { value: new THREE.Color(0x05060a) } }]),
      vertexShader: /* glsl */ `
        attribute float aStrength;
        varying vec2 vUv;
        varying float vS;
        #include <fog_pars_vertex>
        void main() {
          vUv = uv;
          vS = aStrength;
          vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4( position, 1.0 );
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying vec2 vUv;
        varying float vS;
        #include <fog_pars_fragment>
        void main() {
          float d = length( vUv - 0.5 ) * 2.0;
          float a = 1.0 - smoothstep( 0.0, 1.0, d );
          gl_FragColor = vec4( uColor, a * a * vS );
          #include <fog_fragment>
        }`,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX);
    this.mesh.name = 'blob-shadows';
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = RENDER_ORDER.TRANSPARENT;
    this.mesh.userData.noGround = true;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
  }

  /** Lay the decals on the ground. `groundY(x, z)` gives the terrain height. */
  update(blobs: readonly Blob[], groundY: (x: number, z: number) => number): void {
    const n = Math.min(MAX, blobs.length);
    for (let i = 0; i < n; i++) {
      const b = blobs[i];
      this.dummy.position.set(b.x, groundY(b.x, b.z) + 0.05, b.z);
      this.dummy.scale.setScalar(b.radius * 2);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.strength.setX(i, b.strength);
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.strength.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
