import * as THREE from 'three';

const AX = new THREE.Vector3(1, 0, 0);
const AY = new THREE.Vector3(0, 1, 0);
const AZ = new THREE.Vector3(0, 0, 1);
const qa = new THREE.Quaternion();
const qb = new THREE.Quaternion();
const qc = new THREE.Quaternion();
const inv = new THREE.Quaternion();
const IDENT = new THREE.Quaternion();

interface RigBone {
  obj: THREE.Object3D;
  /** Nearest posed ancestor (unposed helper bones in between keep their bind rotation). */
  parent: RigBone | null;
  /** Bind rotation in the model's frame. */
  bind: THREE.Quaternion;
  /** Inverse of the immediate parent's bind rotation, in the model's frame. */
  parentBindInv: THREE.Quaternion;
  delta: THREE.Quaternion;
  total: THREE.Quaternion;
  /** Direction from this joint to its first child bone at bind, in the model's frame (unit). */
  bindDir: THREE.Vector3;
  /** When set, `apply` turns the bone so it points this way (model frame) instead of using `delta`. */
  aim: THREE.Vector3 | null;
}
const cur = new THREE.Vector3();

/**
 * Poses a skinned model's bones in the MODEL's frame on top of its bind pose, so "rotate the
 * thigh about X" means the same thing for every bone however the exporter oriented its axes.
 * Same maths as CHAGY's rig (`chagy.ts`), generalised to any bone list:
 *   total_i = delta_i * total_(posed ancestor)
 *   local_i = bind_parent^-1 * total_ancestor^-1 * total_i * bind_i
 * Bones must be listed parent before child. Call `captureBind` while the skeleton is in its
 * bind pose; the model's own rotation and scale are factored out.
 */
export class ModelRig {
  private readonly bones: RigBone[] = [];
  private readonly byName = new Map<string, RigBone>();

  constructor(private readonly model: THREE.Object3D, private readonly names: readonly string[]) {}

  /** Records the bind rotations. Returns how many of the named bones were found. */
  captureBind(): number {
    this.bones.length = 0;
    this.byName.clear();
    this.model.updateWorldMatrix(true, true);
    const modelInv = this.model.getWorldQuaternion(new THREE.Quaternion()).invert();
    const rel = (o: THREE.Object3D): THREE.Quaternion => modelInv.clone().multiply(o.getWorldQuaternion(new THREE.Quaternion()));
    for (const name of this.names) {
      const obj = this.model.getObjectByName(name);
      if (!obj?.parent) continue;
      let anc: THREE.Object3D | null = obj.parent;
      let parent: RigBone | null = null;
      while (anc && anc !== this.model) {
        const hit = this.byName.get(anc.name);
        if (hit) { parent = hit; break; }
        anc = anc.parent;
      }
      const child = obj.children.find((o) => (o as THREE.Bone).isBone);
      const bindDir = new THREE.Vector3(0, 1, 0);
      if (child) {
        const a = obj.getWorldPosition(new THREE.Vector3());
        const d = child.getWorldPosition(new THREE.Vector3()).sub(a).applyQuaternion(modelInv);
        if (d.lengthSq() > 1e-12) bindDir.copy(d.normalize());
      }
      const b: RigBone = { obj, parent, bind: rel(obj), parentBindInv: rel(obj.parent).invert(), delta: new THREE.Quaternion(), total: new THREE.Quaternion(), bindDir, aim: null };
      this.bones.push(b);
      this.byName.set(name, b);
    }
    return this.bones.length;
  }

  get size(): number {
    return this.bones.length;
  }

  bone(name: string): THREE.Object3D | null {
    return this.byName.get(name)?.obj ?? null;
  }

  reset(): void {
    for (const b of this.bones) { b.delta.identity(); b.aim = null; }
  }

  /**
   * Sets a bone's rotation, radians about the model's X, Y and Z. Y is applied first, then X,
   * then Z (turn the limb, then raise or lower it, then splay it).
   */
  set(name: string, x: number, y = 0, z = 0): void {
    const b = this.byName.get(name);
    if (!b) return;
    qa.setFromAxisAngle(AX, x);
    qb.setFromAxisAngle(AY, y);
    qc.setFromAxisAngle(AZ, z);
    b.delta.copy(qc).multiply(qa).multiply(qb);
  }

  /**
   * Points a bone (from its joint toward its first child) along `dir`, in the model's frame,
   * with the smallest turn from where its posed parent leaves it. Overrides `set` for this bone.
   */
  point(name: string, dir: THREE.Vector3): void {
    const b = this.byName.get(name);
    if (!b || dir.lengthSq() < 1e-12) return;
    (b.aim ??= new THREE.Vector3()).copy(dir).normalize();
  }

  /** Writes the posed rotations into the bones' local quaternions. */
  apply(): void {
    for (const b of this.bones) {
      const pp = b.parent ? b.parent.total : IDENT;
      if (b.aim) {
        cur.copy(b.bindDir).applyQuaternion(pp);
        b.delta.setFromUnitVectors(cur, b.aim);
      }
      b.total.copy(b.delta).multiply(pp);
      inv.copy(pp).invert();
      b.obj.quaternion.copy(b.parentBindInv).multiply(inv).multiply(b.total).multiply(b.bind);
    }
  }
}
