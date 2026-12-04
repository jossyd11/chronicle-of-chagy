import * as THREE from 'three';
import { LANDMARK_COUNT, type Landmark } from '../core/map';
import { loadWorldModel, type Lod, type WorldModel } from './worldGlb';

const FILES: Record<Landmark['kind'], string> = {
  cottage: 'bld_shared_cottage_pumpkin_a',
  tower: 'bld_shared_tower_walker_a',
};

export interface LandmarkQuality {
  /** How many of each kind to place (the first `n` by rank). */
  counts: Record<Landmark['kind'], number>;
  /** Highest-detail mesh used, 0 = full, 1 = reduced only. */
  maxDetail: Lod;
  /** Distance inside which the detailed mesh is used. */
  nearDist: number;
  /** Past this distance nothing is drawn. */
  farDist: number;
  castShadow: boolean;
}

interface Slot {
  lm: Landmark;
  /** One matrix per LOD, since each simplified mesh has its own bounding box. */
  m: [THREE.Matrix4 | null, THREE.Matrix4 | null];
  center: THREE.Vector3;
  radius: number;
}

interface KindSet {
  kind: Landmark['kind'];
  slots: Slot[];
  /** One instanced mesh per LOD. */
  meshes: [THREE.InstancedMesh | null, THREE.InstancedMesh | null];
}

/**
 * Draws the scattered GLB buildings. Each kind is at most two instanced draw calls (near and far mesh).
 * Per frame it picks, for every building, the nearer or farther mesh by distance and skips the ones off screen,
 * so the triangle cost follows what the player can see, not how many buildings exist.
 */
export class Landmarks {
  readonly group = new THREE.Group();
  private sets: KindSet[] = [];
  private q: LandmarkQuality = { counts: { cottage: 4, tower: 1 }, maxDetail: 1, nearDist: 0, farDist: 150, castShadow: false };
  private readonly frustum = new THREE.Frustum();
  private readonly pv = new THREE.Matrix4();
  private readonly sphere = new THREE.Sphere();
  private readonly lms: Landmark[];
  private built = false;
  private generation = 0;

  constructor(lms: Landmark[]) {
    this.lms = lms;
    this.group.name = 'landmarks';
  }

  /** Loads the meshes and builds the instanced draws. Resolves when the first frame can be drawn. */
  async build(q: LandmarkQuality): Promise<void> {
    const mine = ++this.generation;
    const lods: Lod[] = q.maxDetail === 0 ? [0, 1] : [1];
    const kinds = Object.keys(FILES) as Landmark['kind'][];
    // load first, build after: a newer call (quality changed while loading) wins and this one quietly stops
    const loaded = await Promise.all(kinds.map((kind) => Promise.all(lods.map((l) => loadWorldModel(FILES[kind], l)))));
    if (mine !== this.generation) return;
    this.q = q;
    this.dispose();
    kinds.forEach((kind, ki) => {
      const models = loaded[ki];
      const slots: Slot[] = [];
      const meshes: KindSet['meshes'] = [null, null];
      models.forEach((model, i) => {
        if (!model) return;
        const lod = lods[i];
        meshes[lod] = this.instanced(model, LANDMARK_COUNT[kind], q.castShadow && lod === 0);
      });
      for (const lm of this.lms) {
        if (lm.kind !== kind || lm.rank >= q.counts[kind]) continue;
        const slot: Slot = { lm, m: [null, null], center: new THREE.Vector3(lm.x, lm.height / 2, lm.z), radius: lm.height * 0.75 };
        models.forEach((model, i) => {
          if (model) slot.m[lods[i]] = this.matrix(model, lm);
        });
        slots.push(slot);
      }
      this.sets.push({ kind, slots, meshes });
    });
    this.built = true;
  }

  private matrix(model: WorldModel, lm: Landmark): THREE.Matrix4 {
    const { scale, offset } = model.fit(lm.height);
    const m = new THREE.Matrix4().makeRotationY(lm.rot);
    m.setPosition(lm.x, 0, lm.z);
    // geometry space -> fitted units -> placed
    const fit = new THREE.Matrix4().makeScale(scale, scale, scale).setPosition(offset);
    return m.multiply(fit);
  }

  private instanced(model: WorldModel, cap: number, cast: boolean): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(model.geometry, model.material, cap);
    mesh.count = 0;
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    // instances are culled one by one in update(), so the shared bounds are not meaningful
    mesh.frustumCulled = false;
    this.group.add(mesh);
    return mesh;
  }

  /** Call once per frame with the active camera. Cheap: a few dozen distance and sphere tests. */
  update(camera: THREE.Camera): void {
    if (!this.built) return;
    this.pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.pv);
    const cam = camera.position;
    for (const set of this.sets) {
      let n0 = 0;
      let n1 = 0;
      const [a, b] = set.meshes;
      for (const s of set.slots) {
        const d = Math.hypot(s.center.x - cam.x, s.center.z - cam.z);
        if (d > this.q.farDist + s.radius) continue;
        this.sphere.set(s.center, s.radius);
        if (!this.frustum.intersectsSphere(this.sphere)) continue;
        const near = a && s.m[0] && d < this.q.nearDist + s.radius;
        if (near) a!.setMatrixAt(n0++, s.m[0]!);
        else if (b && s.m[1]) b.setMatrixAt(n1++, s.m[1]);
        else if (a && s.m[0]) a.setMatrixAt(n0++, s.m[0]);
      }
      if (a) {
        a.count = n0;
        a.instanceMatrix.needsUpdate = true;
      }
      if (b) {
        b.count = n1;
        b.instanceMatrix.needsUpdate = true;
      }
    }
  }

  /** Landmarks currently placed, for colliders. */
  placed(): Landmark[] {
    return this.sets.flatMap((s) => s.slots.map((x) => x.lm));
  }

  /** Free GPU memory of the instanced meshes. Shared geometry and textures stay cached for a rebuild. */
  dispose(): void {
    for (const s of this.sets) for (const m of s.meshes) if (m) { this.group.remove(m); m.dispose(); }
    this.sets = [];
    this.built = false;
  }
}
