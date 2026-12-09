import { RENDER_ORDER } from '../layers';
import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { CompanionState } from '../../core/companion/companion';
import { clamp, damp, wrapAngle } from '../../core/math';
import { loadAllyAsset, normaliseAlly, type AllyAsset } from '../loadAlly';
import { buildPoseRig, poseAlly, type PoseRig } from './proceduralPose';
import { ModelRig } from './modelRig';
import { PAKO_RIDE_BONES, poseRide, seatOffsets, type PakoBone, type RideLimbs, type RidePoseKind } from './pakoRidePose';

/** Pelvis thickness above the hip joint's seat contact, as a fraction of his height. */
const SEAT_PELVIS = 0.055;
/** How long the lead arm stays up aiming after a shot from the seat (s). */
const RIDE_AIM_HOLD = 1.1;

/** What the seated pose needs from the vehicle each frame. */
export interface RideMotion {
  speed: number;
  slip: number;
  boost: boolean;
}

/** PAKO's palette: emerald-gold with red accents. Used for the hit glow and the shield dome. */
const PAKO_GLOW = new THREE.Color(0x3ee08a);
const SHIELD_GOLD = new THREE.Color(0xffc857);

/** World radius of the Stasis Shield dome. Anyone standing inside it is covered (see Game). */
export const STASIS_DOME_RADIUS = 3.2;

/** Clips baked into pako.glb (Mixamo export). */
const CLIP = {
  walk: 'Walking',
  run: 'Running',
  guard: 'Block5',
  fire: 'Weapon_Combo_1',
  startle: 'Back_Jump_inplace',
  stagger: 'Stumble_Walk_inplace',
  // one-shot ability moves (see core/allies/pakoAbilities)
  taunt: 'ymca_dance',
  kick: 'Step_in_High_Kick',
  sweep: 'Backflip_Sweep_Kick_inplace',
  throw: 'Weapon_Combo_1',
} as const;

export type PakoMove = 'taunt' | 'kick' | 'sweep' | 'throw';

/** How long one Merc Barrage burst holds the firing clip, so the shot actually reads on screen. */
const FIRE_HOLD = 0.9;
/** How long PAKO braces (guard clip) after the shield soaks a hit. */
const BRACE_HOLD = 0.55;

/**
 * Removes the horizontal travel some Mixamo clips bake into the hips (Weapon_Combo_1 walks
 * forward 1.3 m), so every clip plays in place and the squad layer alone decides where PAKO is.
 * Vertical motion is kept so crouches and hops still read.
 */
function inPlace(clip: THREE.AnimationClip): THREE.AnimationClip {
  const c = clip.clone();
  for (const t of c.tracks) {
    if (!/Hips\.position$/.test(t.name)) continue;
    const v = t.values;
    const x0 = v[0];
    const z0 = v[2];
    for (let i = 0; i < v.length; i += 3) {
      v[i] = x0;
      v[i + 2] = z0;
    }
  }
  return c;
}

/**
 * PAKO in the scene. With the real GLB it drives an AnimationMixer over his Mixamo clips; with
 * the procedural fallback it poses named joints instead. Mirrors `SquirrelActor`'s public shape
 * (`root`, `place`, `update`, `flashHit`, `dispose`) so the squad layer drives either.
 *
 * Also owns the Stasis Shield dome (a gold-emerald shell around him) and the frozen look used
 * while he is still trapped in the stasis bubble.
 */
export class PakoActor {
  readonly root = new THREE.Group();
  private readonly model: THREE.Object3D;
  private readonly rig: PoseRig | null;
  private readonly mats: THREE.MeshStandardMaterial[] = [];
  private readonly mixer: THREE.AnimationMixer | null = null;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private current: THREE.AnimationAction | null = null;
  private clock = 0;
  private baseY = 0;
  private hitFlash = 0;
  private recoil = 0;
  private lean = 0;
  private bank = 0;
  private fireHold = 0;
  private braceHold = 0;
  private startleHold = 0;
  /** An ability move playing now (taunt gesture, kick, release sweep, gift throw) and its time left. */
  private move: PakoMove | null = null;
  private moveHold = 0;
  /** 0..1 through Absorb and Release's wind-up: the dome and his body glow brighter. */
  private windup = 0;
  private frozen = false;
  private shield = 0;
  private shieldTarget = 0;
  private shieldCharge = 1;
  private shieldFlare = 0;
  private readonly dome: THREE.Mesh;
  private readonly domeMat: THREE.ShaderMaterial;
  // riding (GLB only): the mixer is stopped and the skeleton posed from code on the seat
  private riding: RidePoseKind | null = null;
  private rideRig: ModelRig | null = null;
  private readonly rideNames = new Map<PakoBone, string>();
  /** Hip joint height above the root in the bind pose (m), measured once. */
  private hipsBindY = 0;
  private height = 1.7;
  private rideBlend = 0;
  private rideRoll = 0;
  private ridePitch = 0;
  private rideBounce = 0;
  private rideAimYaw = 0;
  private rideAimArm = 0;
  private rideAimHold = 0;
  private aimWorld: number | null = null;
  private rideMotion: RideMotion = { speed: 0, slip: 0, boost: false };
  private rideLimbs: RideLimbs | null = null;

  constructor(asset: AllyAsset) {
    this.model = SkeletonUtils.clone(asset.scene);
    const { scale, yOffset } = normaliseAlly(asset);
    this.model.scale.setScalar(scale);
    this.baseY = yOffset;
    this.model.position.y = yOffset;
    this.root.add(this.model);
    this.height = new THREE.Box3().setFromObject(this.model).getSize(new THREE.Vector3()).y || 1.7;
    this.rig = asset.source === 'fallback' ? buildPoseRig('pako', this.model) : null;
    this.model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = true;
      // skinned bounds come from the bind pose; animated limbs can leave them and pop out
      m.frustumCulled = false;
      // materials are cloned per actor so the hit flash never bleeds between allies
      const mat = (m.material as THREE.MeshStandardMaterial).clone();
      m.material = mat;
      this.mats.push(mat);
    });

    if (!this.rig && asset.animations.length) {
      this.mixer = new THREE.AnimationMixer(this.model);
      for (const clip of asset.animations) this.actions.set(clip.name, this.mixer.clipAction(inPlace(clip), this.model));
      const startle = this.actions.get(CLIP.startle);
      if (startle) { startle.setLoop(THREE.LoopOnce, 1); startle.clampWhenFinished = true; }
      for (const k of ['taunt', 'kick', 'sweep'] as const) {
        const a = this.actions.get(CLIP[k]);
        if (a) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
      }
      this.play(CLIP.guard, 0);
    }

    // Stasis Shield dome: fresnel shell, bright at the rim, nearly clear facing the camera
    this.domeMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uA: { value: PAKO_GLOW.clone() },
        uB: { value: SHIELD_GOLD.clone() },
        uOpacity: { value: 0 },
        uTime: { value: 0 },
        uFlare: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vN; varying vec3 vV; varying vec3 vP;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vP = position;
          vN = normalize(mat3(modelMatrix) * normal);
          vV = normalize(cameraPosition - wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uA; uniform vec3 uB; uniform float uOpacity; uniform float uTime; uniform float uFlare;
        varying vec3 vN; varying vec3 vV; varying vec3 vP;
        void main() {
          float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);
          // slow hex-ish banding that drifts upward, so the shell reads as an energy field
          float bands = 0.5 + 0.5 * sin(vP.y * 9.0 - uTime * 2.4) * sin(atan(vP.z, vP.x) * 7.0 + uTime * 0.7);
          float a = (rim * 0.5 + bands * rim * 0.18 + uFlare * 0.35) * uOpacity;
          vec3 col = mix(uA, uB, clamp(rim + uFlare, 0.0, 1.0));
          gl_FragColor = vec4(col * (0.8 + uFlare), a);
        }`,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(STASIS_DOME_RADIUS, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.55), this.domeMat);
    this.dome.renderOrder = RENDER_ORDER.ADDITIVE + 1;
    this.dome.visible = false;
    this.root.add(this.dome);
  }

  private play(name: string, fade = 0.25): void {
    const next = this.actions.get(name);
    if (!next || next === this.current) return;
    next.reset().setEffectiveWeight(1).fadeIn(fade).play();
    this.current?.fadeOut(fade);
    this.current = next;
  }

  /** `turn` (rad/s) banks him into a turn; `speed` (m/s) leans him into a run. */
  place(x: number, z: number, heading: number, turn = 0, speed = 0): void {
    this.root.position.set(x, 0, z);
    this.root.rotation.order = 'YXZ';
    this.root.rotation.y = heading;
    this.lean += (clamp(speed / 6, 0, 1) * 0.08 - this.lean) * 0.2;
    this.bank += (clamp(-turn * 0.02, -0.1, 0.1) - this.bank) * 0.2;
    this.root.rotation.x = this.frozen ? 0 : this.lean;
    this.root.rotation.z = this.frozen ? 0 : this.bank;
  }

  flashHit(): void {
    this.hitFlash = 1;
  }

  /** Merc Barrage shot: hold the firing clip briefly (or kick the arm back on the fallback).
   *  `aimYaw` (world heading of the target) swings the lead arm round when firing from a seat. */
  fire(aimYaw?: number): void {
    this.recoil = 1;
    this.fireHold = FIRE_HOLD;
    if (aimYaw !== undefined && Number.isFinite(aimYaw)) { this.aimWorld = aimYaw; this.rideAimHold = RIDE_AIM_HOLD; }
  }

  /**
   * Plays an ability move for `hold` seconds from its start (a short taste of a long clip, like
   * the taunt's dance), then normal behaviour resumes. Ignored while seated.
   */
  perform(move: PakoMove, hold: number): void {
    if (this.riding) return;
    this.move = move;
    this.moveHold = hold;
    const a = this.actions.get(CLIP[move]);
    if (a && this.current === a) { a.reset(); a.play(); }
    else if (a) { this.play(CLIP[move], 0.08); a.reset().play(); }
  }

  /** Absorb and Release wind-up progress, 0..1 (0 when not winding up). */
  setWindup(t01: number): void {
    this.windup = clamp(Number.isFinite(t01) ? t01 : 0, 0, 1);
  }

  /** Is he seated on a vehicle right now? */
  get seated(): RidePoseKind | null {
    return this.riding;
  }

  /**
   * Climbs onto (`kind`) or off (null) a vehicle. Seated, the clips stop and the skeleton is posed
   * from code (`pakoRidePose`); off again, the normal clips resume from his guard stance.
   * The procedural fallback has no skeleton, so it keeps its own pose and only sits on the seat.
   */
  setRiding(kind: RidePoseKind | null): void {
    if (kind === this.riding) return;
    const was = this.riding;
    this.riding = kind;
    if (kind && !was) {
      this.rideBlend = 0;
      this.rideAimArm = 0;
      if (!this.mixer) return;
      this.mixer.stopAllAction();
      this.current = null;
      // back to the bind pose, so the rig's deltas start from known rotations every time
      this.model.traverse((o) => (o as THREE.SkinnedMesh).isSkinnedMesh && (o as THREE.SkinnedMesh).skeleton.pose());
      this.model.position.y = this.baseY;
      if (!this.rideRig) this.buildRideRig();
    } else if (!kind && this.mixer) {
      this.model.traverse((o) => (o as THREE.SkinnedMesh).isSkinnedMesh && (o as THREE.SkinnedMesh).skeleton.pose());
      this.play(CLIP.guard, 0.2);
    }
  }

  private buildRideRig(): void {
    // GLTFLoader drops the ':' from node names (mixamorig:Hips becomes mixamorigHips)
    const find = (n: string): string | null => {
      for (const cand of [`mixamorig${n}`, `mixamorig:${n}`, n]) if (this.model.getObjectByName(cand)) return cand;
      return null;
    };
    const names: string[] = [];
    for (const n of PAKO_RIDE_BONES) {
      const real = find(n);
      if (!real) continue;
      this.rideNames.set(n, real);
      names.push(real);
    }
    const saved = this.root.rotation.clone();
    this.root.rotation.set(0, 0, 0);
    this.root.updateMatrixWorld(true);
    this.rideRig = new ModelRig(this.model, names);
    this.rideRig.captureBind();
    const hips = this.rideRig.bone(this.rideNames.get('Hips') ?? '');
    if (hips) this.hipsBindY = this.root.worldToLocal(hips.getWorldPosition(new THREE.Vector3())).y;
    this.rideLimbs = this.makeLimbs();
    this.root.rotation.copy(saved);
  }

  /** Joint positions and bone lengths in the model's own frame, for the seated IK. */
  private makeLimbs(): RideLimbs | null {
    const rig = this.rideRig;
    if (!rig) return null;
    const model = this.model;
    const bone = (n: PakoBone): THREE.Object3D | null => rig.bone(this.rideNames.get(n) ?? '');
    const scratch = new Map<PakoBone, THREE.Vector3>();
    const joint = (n: PakoBone): THREE.Vector3 => {
      const v = scratch.get(n) ?? new THREE.Vector3();
      scratch.set(n, v);
      const o = bone(n);
      return o ? model.worldToLocal(o.getWorldPosition(v)) : v.set(0, 0, 0);
    };
    const len = (a: PakoBone, b: PakoBone): number => joint(a).distanceTo(joint(b));
    const arm = len('RightArm', 'RightForeArm');
    const fore = len('RightForeArm', 'RightHand');
    const thigh = len('RightUpLeg', 'RightLeg');
    const shin = len('RightLeg', 'RightFoot');
    return {
      joint,
      arm, fore, thigh, shin,
      seat: (x, y, z, out) => {
        // seat frame -> root frame (cushion top at seatY, root slid forward by fwd) -> model frame
        const { lift, fwd } = seatOffsets(this.riding ?? 'buggy');
        const seatY = this.hipsBindY - SEAT_PELVIS * this.height - lift;
        const k = 1 / (model.scale.x || 1);
        return out.set(x * k, (seatY + y - model.position.y) * k, (z - fwd) * k);
      },
    };
  }

  /**
   * Seats him on a vehicle: `seatTop` is the cushion's height above the ground (the root is a
   * scene child, so the game lifts it onto the terrain), `pitch` and `roll` the vehicle's tilt.
   */
  placeSeat(x: number, z: number, heading: number, seatTop: number, pitch: number, roll: number, motion: RideMotion): void {
    const off = seatOffsets(this.riding ?? 'buggy');
    const seatY = this.rideRig ? this.hipsBindY - SEAT_PELVIS * this.height - off.lift : 0;
    // slid forward on the seat, along the vehicle's nose
    const f = this.rideRig ? off.fwd : 0;
    this.root.position.set(x + Math.sin(heading) * f, seatTop - seatY, z + Math.cos(heading) * f);
    this.root.rotation.order = 'YXZ';
    this.root.rotation.set(pitch, heading, roll);
    this.rideMotion = motion;
  }

  private poseSeated(dt: number): void {
    const kind = this.riding!;
    const bike = kind === 'hoverbike';
    const mo = this.rideMotion;
    this.rideBlend += (1 - this.rideBlend) * damp(9, dt);
    this.rideRoll += (clamp(-mo.slip * (bike ? 0.09 : 0.05), -0.5, 0.5) - this.rideRoll) * damp(10, dt);
    this.ridePitch += (clamp(Math.abs(mo.speed) * (bike ? 0.006 : 0.004) + (mo.boost ? 0.07 : 0), 0, 0.22) - this.ridePitch) * damp(8, dt);
    this.rideBounce += dt * (4 + Math.min(10, Math.abs(mo.speed) * 0.5));
    this.rideAimHold = Math.max(0, this.rideAimHold - dt);
    const aimRel = this.aimWorld === null ? 0 : clamp(wrapAngle(this.aimWorld - this.root.rotation.y), -2.0, 2.0);
    this.rideAimYaw += (aimRel - this.rideAimYaw) * damp(12, dt);
    this.rideAimArm += ((this.rideAimHold > 0 ? 1 : 0) - this.rideAimArm) * damp(10, dt);
    if (!this.rideRig || !this.rideLimbs) return;
    const names = this.rideNames;
    const model = this.model;
    poseRide(this.rideRig, (n) => names.get(n) ?? n, {
      kind,
      m: this.rideBlend,
      roll: this.rideRoll,
      pitch: this.ridePitch,
      bob: Math.sin(this.rideBounce) * 0.012 * (0.3 + Math.min(1, Math.abs(mo.speed) / 14)),
      aimYaw: this.rideAimYaw,
      aim: this.rideAimArm,
      recoil: this.recoil,
    }, this.rideLimbs, () => model.updateMatrixWorld(true));
  }

  /** Raise or lower the Stasis Shield dome. */
  setShield(on: boolean, charge01 = 1): void {
    this.shieldTarget = on ? 1 : 0;
    this.shieldCharge = clamp(charge01, 0, 1);
  }

  /** The shield soaked a hit: the dome flares and PAKO braces behind it. */
  shieldHit(): void {
    this.shieldFlare = 1;
    this.braceHold = BRACE_HOLD;
  }

  /** Frozen mid-reach inside the stasis bubble: the pose is held and the body tinted ice-gold. */
  setFrozen(on: boolean): void {
    this.frozen = on;
    if (!this.mixer) return;
    const walk = this.actions.get(CLIP.walk);
    if (on && walk) {
      this.play(CLIP.walk, 0);
      // mid-stride with the leading arm out: "still reaching for the switch"
      walk.time = walk.getClip().duration * 0.27;
      walk.paused = true;
      this.mixer.update(0);
    } else if (walk) {
      walk.paused = false;
    }
  }

  /** The moment the bubble breaks: a startled hop back, then normal behaviour resumes. */
  thaw(): void {
    this.setFrozen(false);
    this.startleHold = this.actions.get(CLIP.startle)?.getClip().duration ?? 0.9;
    this.play(CLIP.startle, 0.08);
    const a = this.actions.get(CLIP.startle);
    if (a) { a.reset(); a.play(); }
  }

  update(dt: number, state: CompanionState, moving: boolean, speed = moving ? 4 : 0): void {
    if (!(dt > 0)) return;
    this.clock += dt;
    this.hitFlash = Math.max(0, this.hitFlash - dt * 4);
    this.recoil = Math.max(0, this.recoil - dt * 6);
    this.fireHold = Math.max(0, this.fireHold - dt);
    this.braceHold = Math.max(0, this.braceHold - dt);
    this.startleHold = Math.max(0, this.startleHold - dt);
    this.moveHold = Math.max(0, this.moveHold - dt);
    if (this.moveHold <= 0) this.move = null;
    this.shieldFlare = Math.max(0, this.shieldFlare - dt * 3);
    this.shield += (this.shieldTarget - this.shield) * damp(8, dt);

    let bob = 0;
    if (this.riding) {
      this.model.rotation.z = 0;
      this.poseSeated(dt);
    } else if (this.frozen) {
      // the mixer holds the paused pose; a faint shiver says he is alive in there
      this.mixer?.update(0);
      this.model.rotation.z = Math.sin(this.clock * 23) * 0.004;
    } else if (this.mixer) {
      this.model.rotation.z = 0;
      this.mixer.timeScale = 1;
      if (this.startleHold > 0) this.play(CLIP.startle, 0.08);
      else if (state === 'REBOOT') { this.play(CLIP.stagger, 0.3); this.mixer.timeScale = 0.45; }
      else if (this.move) this.play(CLIP[this.move], 0.08);
      // winding up a release: he braces behind the glowing dome
      else if (this.windup > 0 || this.braceHold > 0) this.play(CLIP.guard, 0.1);
      // he fires on the move at a walk (the barrage clip reads from the hips up), and only a
      // full run breaks the firing stance
      else if (this.fireHold > 0 && speed < 2.8) this.play(CLIP.fire, 0.12);
      else if (speed > 2.4) { this.play(CLIP.run, 0.22); this.mixer.timeScale = clamp(speed / 4.6, 0.7, 1.5); }
      else if (speed > 0.35) { this.play(CLIP.walk, 0.22); this.mixer.timeScale = clamp(speed / 1.4, 0.6, 1.6); }
      else this.play(CLIP.guard, 0.3);
      this.mixer.update(dt);
    } else if (this.rig) {
      bob = poseAlly(this.rig, { clock: this.clock, state, moving, shield01: this.shield, recoil: this.recoil });
    }
    this.model.position.y = this.baseY + bob;

    const glow = clamp(this.hitFlash, 0, 1);
    for (const m of this.mats) {
      if (this.frozen) {
        m.emissive.copy(SHIELD_GOLD).multiplyScalar(0.35 + 0.1 * Math.sin(this.clock * 2));
        m.emissiveIntensity = 1;
      } else {
        const g = Math.max(glow, this.windup * (0.5 + 0.5 * Math.sin(this.clock * 18)));
        m.emissive.copy(PAKO_GLOW).multiplyScalar(g);
        m.emissiveIntensity = g * 1.5;
      }
    }

    const vis = Math.max(this.shield * (0.35 + 0.65 * this.shieldCharge), this.windup * 0.9);
    this.dome.visible = vis > 0.02;
    this.domeMat.uniforms.uOpacity.value = vis;
    this.domeMat.uniforms.uTime.value = this.clock;
    this.domeMat.uniforms.uFlare.value = Math.max(this.shieldFlare, this.windup * 0.9);
    this.dome.scale.setScalar(0.92 + 0.08 * this.shield + this.shieldFlare * 0.04 + this.windup * 0.12);
    // the dome is centred on PAKO in world space; cancel the root's heading so the bands do not spin with him
    this.dome.rotation.y = -this.root.rotation.y;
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
    this.dome.geometry.dispose();
    this.domeMat.dispose();
    this.mixer?.stopAllAction();
  }
}

export async function createPako(): Promise<PakoActor> {
  return new PakoActor(await loadAllyAsset('pako'));
}
