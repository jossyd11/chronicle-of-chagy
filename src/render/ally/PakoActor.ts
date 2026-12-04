import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { CompanionState } from '../../core/companion/companion';
import { clamp, damp } from '../../core/math';
import { loadAllyAsset, normaliseAlly, type AllyAsset } from '../loadAlly';
import { buildPoseRig, poseAlly, type PoseRig } from './proceduralPose';

/** PAKO's palette: emerald-gold with red accents. Used for the hit/reboot glow. */
const PAKO_GLOW = new THREE.Color(0x3ee08a);

/**
 * PAKO in the scene. Works with a real GLB or the procedural fallback: when the model has named
 * joint groups (the fallback) it is posed per joint; when it is a plain GLB with no known rig, the
 * whole body gets bob, lean and recoil instead. Mirrors `SquirrelActor`'s public shape so the
 * squad layer can drive either.
 */
export class PakoActor {
  readonly root = new THREE.Group();
  private readonly model: THREE.Object3D;
  private readonly rig: PoseRig | null;
  private readonly mats: THREE.MeshStandardMaterial[] = [];
  private clock = 0;
  private baseY = 0;
  private hitFlash = 0;
  private recoil = 0;
  private shield = 0;
  private shieldTarget = 0;

  constructor(asset: AllyAsset) {
    this.model = SkeletonUtils.clone(asset.scene);
    const { scale, yOffset } = normaliseAlly(asset);
    this.model.scale.setScalar(scale);
    this.baseY = yOffset;
    this.model.position.y = yOffset;
    this.root.add(this.model);
    this.rig = buildPoseRig('pako', this.model);
    this.model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = true;
      // materials are cloned per actor so the hit flash never bleeds between allies
      const mat = (m.material as THREE.MeshStandardMaterial).clone();
      m.material = mat;
      this.mats.push(mat);
    });
  }

  place(x: number, z: number, heading: number): void {
    this.root.position.set(x, 0, z);
    this.root.rotation.y = heading;
  }

  flashHit(): void {
    this.hitFlash = 1;
  }

  /** Kick the firing arm back (Merc Barrage shot). */
  fire(): void {
    this.recoil = 1;
  }

  /** Raise or lower the Stasis Shield. */
  setShield(on: boolean): void {
    this.shieldTarget = on ? 1 : 0;
  }

  update(dt: number, state: CompanionState, moving: boolean): void {
    if (!(dt > 0)) return;
    this.clock += dt;
    this.hitFlash = Math.max(0, this.hitFlash - dt * 4);
    this.recoil = Math.max(0, this.recoil - dt * 6);
    this.shield += (this.shieldTarget - this.shield) * damp(10, dt);
    let bob = 0;
    if (this.rig) bob = poseAlly(this.rig, { clock: this.clock, state, moving, shield01: this.shield, recoil: this.recoil });
    else {
      // plain GLB without a known rig: whole-body bob and lean only
      const walk = moving ? 1 : 0;
      bob = Math.abs(Math.sin(this.clock * 5.5)) * 0.04 * walk;
      this.model.rotation.x = 0.05 * walk - this.recoil * 0.08;
      this.root.visible = state !== 'REBOOT' || Math.sin(this.clock * 40) > -0.3;
    }
    this.model.position.y = this.baseY + bob;
    const glow = clamp(this.hitFlash, 0, 1);
    for (const m of this.mats) {
      m.emissive.copy(PAKO_GLOW).multiplyScalar(glow);
      m.emissiveIntensity = glow * 1.5;
    }
  }

  setOpacity(v: number): void {
    for (const m of this.mats) {
      m.transparent = v < 1;
      m.opacity = v;
    }
  }

  dispose(): void {
    for (const m of this.mats) m.dispose();
    this.mats.length = 0;
  }
}

export async function createPako(): Promise<PakoActor> {
  return new PakoActor(await loadAllyAsset('pako'));
}
