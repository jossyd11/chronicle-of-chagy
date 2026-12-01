import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import chagyUrl from '../assets/chagy.glb?url';

/** Radians added to the facing angle so the model's front lines up with +Z. Tuned by eye. */
export const MODEL_YAW_OFFSET = 0;
/** World-space height of CHAGY in game units. */
export const CHAGY_HEIGHT = 1.95;

let template: Promise<GLTF> | null = null;
export function loadChagy(): Promise<GLTF> {
  template ??= new GLTFLoader().loadAsync(chagyUrl);
  return template;
}

export type CharacterKind = 'player' | 'echo' | 'ghost';

/** A bone we pose in model space on top of its bind pose. */
interface Limb {
  bone: THREE.Object3D;
  base: THREE.Quaternion;
  parentQ: THREE.Quaternion;
  parentQInv: THREE.Quaternion;
  /** +1 for the +X side of the body, -1 for the -X side. */
  side: 1 | -1;
}

const AXIS_X = new THREE.Vector3(1, 0, 0);
const AXIS_Z = new THREE.Vector3(0, 0, 1);
const tmpA = new THREE.Quaternion();
const tmpB = new THREE.Quaternion();

/**
 * CHAGY, his Echo Shadow, and the fainter ghost behind it. The GLB carries a skeleton but no
 * animation clips, so movement is procedural: bob, lean, and a limp that favours the left leg.
 */
export class Character {
  readonly root = new THREE.Group();
  private readonly pivot = new THREE.Group();
  private readonly model: THREE.Object3D;
  private readonly mats: THREE.MeshStandardMaterial[] = [];
  private readonly ghostMats: THREE.MeshBasicMaterial[] = [];
  private phase = 0;
  private baseScale: number;
  private readonly arms: Limb[] = [];
  private readonly legs: Limb[] = [];
  private armed = 0;
  private armedTarget = 0;
  flash = 0;

  constructor(gltf: GLTF, readonly kind: CharacterKind) {
    this.model = SkeletonUtils.clone(gltf.scene);
    const box = new THREE.Box3().setFromObject(gltf.scene);
    const h = Math.max(box.max.y - box.min.y, 0.001);
    this.baseScale = CHAGY_HEIGHT / h;
    this.model.scale.setScalar(this.baseScale);
    this.model.position.y = -box.min.y * this.baseScale;
    this.model.rotation.y = MODEL_YAW_OFFSET;
    this.pivot.add(this.model);
    this.root.add(this.pivot);

    // The GLB has no clips and is in a T-pose, so the shoulders and hips are driven from code.
    this.model.updateWorldMatrix(true, true);
    const limb = (name: string, side: 1 | -1): Limb | null => {
      const bone = this.model.getObjectByName(name);
      if (!bone?.parent) return null;
      const parentQ = bone.parent.getWorldQuaternion(new THREE.Quaternion());
      return { bone, base: bone.quaternion.clone(), parentQ, parentQInv: parentQ.clone().invert(), side };
    };
    for (const [n, side] of [['bone_6', 1], ['bone_25', -1]] as const) { const l = limb(n, side); if (l) this.arms.push(l); }
    for (const [n, side] of [['bone_44', 1], ['bone_48', -1]] as const) { const l = limb(n, side); if (l) this.legs.push(l); }
    this.poseLimbs(0, 0, 0, false);

    this.model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.frustumCulled = false;
      if (kind === 'player') {
        mesh.castShadow = true;
        const src = mesh.material as THREE.MeshStandardMaterial;
        const m = src.clone();
        this.mats.push(m);
        mesh.material = m;
      } else {
        const src = mesh.material as THREE.MeshStandardMaterial;
        const m = new THREE.MeshBasicMaterial({
          color: kind === 'echo' ? new THREE.Color(0x4df3ff).multiplyScalar(1.6) : new THREE.Color(0xb48cff).multiplyScalar(1.3),
          map: src.map ?? null,
          transparent: true,
          opacity: kind === 'echo' ? 0.5 : 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        this.ghostMats.push(m);
        mesh.material = m;
        mesh.renderOrder = 2;
      }
    });
  }

  /** Raise the weapon arm toward the aim direction. */
  setArmed(a: boolean): void {
    this.armedTarget = a ? 1 : 0;
  }

  /** local = parent^-1 * R * parent * base, with R = Rx(swing) * Rz(lower) in model space. */
  private poseLimb(l: Limb, lower: number, swing: number): void {
    tmpA.setFromAxisAngle(AXIS_Z, -l.side * lower);
    tmpB.setFromAxisAngle(AXIS_X, swing);
    tmpB.multiply(tmpA);
    l.bone.quaternion.copy(l.parentQInv).multiply(tmpB).multiply(l.parentQ).multiply(l.base);
  }

  private poseLimbs(walk: number, lSwing: number, dash: number, armedPose: boolean): void {
    const aim = this.armed;
    this.arms.forEach((a) => {
      const isWeaponArm = a.side === 1;
      let swing = -lSwing * a.side * 0.8 * (1 - aim * (isWeaponArm ? 1 : 0.4)) + dash * 1.0;
      if (armedPose || aim > 0) swing += -(isWeaponArm ? 1.4 : 0.55) * aim;
      this.poseLimb(a, 1.2 - aim * (isWeaponArm ? 0.05 : 0), swing);
    });
    this.legs.forEach((l) => {
      this.poseLimb(l, 0, lSwing * l.side * (l.side === -1 ? 0.65 : 1) * (walk > 0 ? 1 : 0));
    });
  }

  setOpacity(o: number): void {
    for (const m of this.ghostMats) m.opacity = o;
    this.root.visible = o > 0.01;
  }

  /** Tint the echo toward red as debt climbs. */
  setEchoTint(debt01: number): void {
    if (this.kind !== 'echo') return;
    for (const m of this.ghostMats) m.color.setRGB(0.3 + debt01 * 1.4, 0.95 - debt01 * 0.55, 1.0 - debt01 * 0.4).multiplyScalar(1.6);
  }

  place(x: number, z: number, facing: number): void {
    this.root.position.set(x, 0, z);
    this.root.rotation.y = facing;
  }

  animate(dt: number, speed: number, dashing: boolean, stunned: boolean): void {
    const move = Math.min(speed / 6, 1.4);
    this.phase += dt * (3 + move * 6);
    const s = Math.sin(this.phase);
    // limp: the left step is short and heavy, the right is quick
    const limp = s < 0 ? 1.0 : 0.55;
    const bob = (Math.abs(s) * 0.07 * limp) * move + Math.sin(performance.now() * 0.002) * 0.012;
    const lean = move * 0.12 + (dashing ? 0.45 : 0);
    this.pivot.position.y = bob - (stunned ? 0.12 : 0);
    this.pivot.rotation.x = lean;
    this.pivot.rotation.z = -s * 0.1 * move * limp + (stunned ? Math.sin(performance.now() * 0.05) * 0.08 : 0);
    const stretch = dashing ? 1.18 : 1;
    this.pivot.scale.set(1 / Math.sqrt(stretch), 1, stretch);
    this.armed += (this.armedTarget - this.armed) * Math.min(1, dt * 14);
    this.poseLimbs(move, s * 0.75 * Math.min(move, 1), dashing ? 1 : 0, false);
    if (this.kind === 'player') {
      this.flash = Math.max(0, this.flash - dt * 5);
      for (const m of this.mats) {
        m.emissive.setRGB(1, 0.15, 0.2);
        m.emissiveIntensity = this.flash * 1.6;
      }
    }
  }
}
