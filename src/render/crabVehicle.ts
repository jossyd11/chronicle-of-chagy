import * as THREE from 'three';
import type { RidableMesh } from './buggy';
import { loadWorldModel, type Lod } from './worldGlb';

const FILE = 'veh_shared_crab_red_a';
/** The crab stands this tall in world units (its carapace and gun arms; the model is about 1.7 x 2.7 x 3.3 raw). */
export const CRAB_HEIGHT = 1.9;

const HEAD = /* glsl */ `
uniform float uTime;
uniform float uSpeed;
uniform float uFire;
uniform vec4 uBox; // minY, centreX, centreZ, unused
uniform vec3 uDim; // width, height, depth
`;

/** Tread ripple while moving, and gatling shake on the front guns when firing. Thresholds are fractions of the model size. */
const DEFORM = /* glsl */ `
{
  float h = (transformed.y - uBox.x) / uDim.y;
  float xc = (transformed.x - uBox.y) / uDim.x;
  float zc = (transformed.z - uBox.z) / uDim.z;
  float ax = abs(xc);
  float trackW = (1.0 - smoothstep(0.25, 0.4, h)) * smoothstep(0.28, 0.38, ax);
  transformed.y += sin(zc * 40.0 - uTime * uSpeed * 2.2) * 0.012 * uDim.y * clamp(uSpeed / 6.0, 0.0, 1.0) * trackW;
  float gunW = smoothstep(0.15, 0.3, zc) * smoothstep(0.08, 0.16, ax) * (1.0 - smoothstep(0.55, 0.7, h));
  float j = sin(uTime * 90.0 + sign(xc) * 1.7);
  transformed.x += j * 0.012 * uFire * gunW;
  transformed.y += cos(uTime * 77.0) * 0.012 * uFire * gunW;
  transformed.z -= max(0.0, j) * 0.03 * uFire * gunW;
}
`;

/**
 * The Robotic Crab, a tracked, gun-armed vehicle. The GLB loads in the background; until it is ready a plain
 * hull stands in so the vehicle is never invisible or un-ridable. Driving uses the same state as the buggy.
 */
export class CrabVehicle implements RidableMesh {
  readonly group = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly uniforms = { uTime: { value: 0 }, uSpeed: { value: 0 }, uFire: { value: 0 } };
  private stand: THREE.Mesh | null;
  private mesh: THREE.Mesh | null = null;
  private roll = 0;
  private pitch = 0;
  private fire = 0;
  private disposed = false;

  constructor(lod: Lod = 0) {
    this.group.add(this.body);
    this.stand = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.0, 3.0), new THREE.MeshStandardMaterial({ color: 0xb3202a, metalness: 0.5, roughness: 0.5, flatShading: true }));
    this.stand.position.y = 0.7;
    this.body.add(this.stand);
    void this.load(lod);
  }

  private async load(lod: Lod): Promise<void> {
    const model = await loadWorldModel(FILE, lod) ?? (lod === 0 ? await loadWorldModel(FILE, 1) : null);
    if (!model || this.disposed) return;
    const { scale, offset } = model.fit(CRAB_HEIGHT);
    const mat = model.material.clone();
    const size = model.box.getSize(new THREE.Vector3());
    const uBox = { value: new THREE.Vector4(model.box.min.y, (model.box.min.x + model.box.max.x) / 2, (model.box.min.z + model.box.max.z) / 2, 0) };
    const uDim = { value: new THREE.Vector3(size.x, size.y, size.z) };
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.uniforms.uTime;
      shader.uniforms.uSpeed = this.uniforms.uSpeed;
      shader.uniforms.uFire = this.uniforms.uFire;
      shader.uniforms.uBox = uBox;
      shader.uniforms.uDim = uDim;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${HEAD}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${DEFORM}`);
    };
    mat.customProgramCacheKey = () => 'crab-vehicle';
    const mesh = new THREE.Mesh(model.geometry, mat);
    mesh.scale.setScalar(scale);
    mesh.position.copy(offset);
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    this.mesh = mesh;
    if (this.stand) {
      this.body.remove(this.stand);
      this.stand.geometry.dispose();
      (this.stand.material as THREE.Material).dispose();
      this.stand = null;
    }
    this.body.add(mesh);
  }

  /** Called by `Game` while the guns fire, 0..1, so the barrels shake. */
  setFiring(f: number): void {
    this.fire = f;
  }

  place(x: number, z: number, heading: number, speed: number, slip: number, time: number, occupied: boolean): void {
    this.group.position.set(x, 0, z);
    this.group.rotation.y = heading;
    // a heavy walker leans into turns and noses over slightly under braking
    this.roll += (-slip * 0.025 - this.roll) * 0.12;
    this.pitch += (-speed * 0.002 - this.pitch) * 0.1;
    const bob = occupied ? Math.sin(time * 6) * 0.012 * Math.min(1, Math.abs(speed) / 8) : Math.sin(time * 1.4) * 0.01;
    this.body.position.y = bob;
    this.body.rotation.z = this.roll;
    this.body.rotation.x = this.pitch;
    this.uniforms.uTime.value = time;
    this.uniforms.uSpeed.value = Math.abs(speed);
    this.uniforms.uFire.value = this.fire;
  }

  dispose(): void {
    this.disposed = true;
    this.body.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      if (m !== this.mesh) m.geometry.dispose(); // the GLB geometry is shared and cached
      const mat = m.material as THREE.Material;
      mat.dispose();
    });
  }
}
