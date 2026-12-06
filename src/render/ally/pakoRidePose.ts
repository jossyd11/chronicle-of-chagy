import * as THREE from 'three';
import type { ModelRig } from './modelRig';

/** PAKO's Mixamo bones that the seated poses drive, parent before child. */
export const PAKO_RIDE_BONES = [
  'Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head',
  'LeftArm', 'LeftForeArm', 'LeftHand',
  'RightArm', 'RightForeArm', 'RightHand',
  'LeftUpLeg', 'LeftLeg', 'LeftFoot',
  'RightUpLeg', 'RightLeg', 'RightFoot',
] as const;
export type PakoBone = (typeof PAKO_RIDE_BONES)[number];

export type RidePoseKind = 'buggy' | 'hoverbike';

export interface RidePoseInput {
  kind: RidePoseKind;
  /** 0..1 blend from the bind pose (mounting eases it in). */
  m: number;
  /** Body roll into a turn (rad, + leans to his left) and pitch under power (rad, + forward). */
  roll: number;
  pitch: number;
  /** Seat bounce (rad of hip rock, small). */
  bob: number;
  /** Where the lead (right) arm points, rad from the vehicle's nose, + to his left. */
  aimYaw: number;
  /** 0..1: the lead hand leaves the controls to aim. */
  aim: number;
  /** 0..1 recoil kick of the last shot. */
  recoil: number;
}

type V3 = readonly [number, number, number];

/**
 * Each seat, measured off the vehicle meshes (`buggy.ts`). Points are in the SEAT frame: metres
 * from the top of the cushion, x to his left, y up, z forward (left-side values; the right side
 * mirrors x). `lift` raises his pelvis above the usual cushion contact and `fwd` slides him
 * forward on the seat; PAKO's torso is short for his height (big head), so both help him reach.
 *  - buggy: wheel rim at 9 and 3 o'clock, feet on the pedals in the footwell;
 *  - hoverbike: bar grips, boots on the footboards outboard of the keel, a racing crouch.
 * Poles say which way elbows and knees bend.
 */
export const SEAT = {
  buggy: {
    lift: 0.08, fwd: 0.12, lean: [0.08, 0.07, 0.04],
    grip: [0.18, 0.58, 0.58], foot: [0.14, -0.02, 0.6],
    elbowPole: [1, -0.6, -0.3], kneePole: [0.25, 1, 0.6],
  },
  hoverbike: {
    lift: 0, fwd: 0.14, lean: [0.22, 0.18, 0.12],
    grip: [0.36, 0.21, 0.7], foot: [0.42, -0.35, 0.36],
    elbowPole: [1, -0.4, -0.4], kneePole: [0.6, 0.5, 1],
  },
} as const satisfies Record<RidePoseKind, { lift: number; fwd: number; lean: V3; grip: V3; foot: V3; elbowPole: V3; kneePole: V3 }>;

/** Where his limbs are and how long, read from the posed skeleton (model frame, metres). */
export interface RideLimbs {
  /** Joint position in the model frame after the torso has been posed. */
  joint(bone: PakoBone): THREE.Vector3;
  /** Bone lengths: upper arm, forearm, thigh, shin. */
  arm: number;
  fore: number;
  thigh: number;
  shin: number;
  /** Seat-frame point to model frame. */
  seat(x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3;
}

const tA = new THREE.Vector3();
const tB = new THREE.Vector3();
const tP = new THREE.Vector3();
const tU = new THREE.Vector3();
const tW = new THREE.Vector3();
const tE = new THREE.Vector3();
const tD1 = new THREE.Vector3();
const tD2 = new THREE.Vector3();
const tAim = new THREE.Vector3();

/**
 * Two-bone IK: from root joint `s`, reach `t` with lengths `a` then `b`, the middle joint bending
 * toward `pole`. Writes the two bone directions (unit).
 */
export function twoBone(s: THREE.Vector3, t: THREE.Vector3, a: number, b: number, pole: THREE.Vector3, d1: THREE.Vector3, d2: THREE.Vector3): void {
  // a rig with a missing or zero-length bone: point straight down rather than write NaN
  if (!(a > 1e-6) || !(b > 1e-6)) { d1.set(0, -1, 0); d2.set(0, -1, 0); return; }
  tU.subVectors(t, s);
  const raw = tU.length();
  if (raw < 1e-6) tU.set(0, -1, 0);
  else tU.divideScalar(raw);
  const d = Math.min(Math.max(raw, Math.abs(a - b) + 1e-4), (a + b) * 0.999);
  const cosA = Math.min(1, Math.max(-1, (a * a + d * d - b * b) / (2 * a * d)));
  const sinA = Math.sqrt(1 - cosA * cosA);
  tW.copy(pole).addScaledVector(tU, -pole.dot(tU));
  if (tW.lengthSq() < 1e-10) tW.set(0, 0, 1).addScaledVector(tU, -tU.z);
  tW.normalize();
  tE.copy(s).addScaledVector(tU, a * cosA).addScaledVector(tW, a * sinA);
  d1.subVectors(tE, s).normalize();
  // the far bone ends on the (clamped) target along the reach line
  tP.copy(s).addScaledVector(tU, d);
  d2.subVectors(tP, tE).normalize();
}

/** Seat-frame distances for a kind (where PakoActor puts the root). */
export function seatOffsets(kind: RidePoseKind): { lift: number; fwd: number } {
  return SEAT[kind];
}

/**
 * Writes one frame of the seated pose into the rig. Torso first (deltas), then `rig.apply()`
 * so the shoulders and hips are where the torso put them, then the limbs by IK onto the controls.
 * Leaves the rig applied.
 */
export function poseRide(rig: ModelRig, b: (n: PakoBone) => string, p: RidePoseInput, limbs: RideLimbs, refresh: () => void): void {
  const s = SEAT[p.kind];
  const m = p.m;
  rig.reset();
  // the torso turns toward the aim (shared down the spine) so the arm does not have to wrench round
  const yaw = p.aimYaw * p.aim;
  const tw = [0.12, 0.22, 0.24, 0.2] as const;
  rig.set(b('Hips'), m * (p.pitch * 0.3 + p.bob), m * yaw * tw[0], m * p.roll * 0.5);
  rig.set(b('Spine'), m * (s.lean[0] + p.pitch * 0.5), m * yaw * tw[1], -m * p.roll * 0.35);
  rig.set(b('Spine1'), m * (s.lean[1] + p.pitch * 0.3), m * yaw * tw[2], -m * p.roll * 0.25);
  rig.set(b('Spine2'), m * s.lean[2], m * yaw * tw[3], -m * p.roll * 0.15);
  // the head stays level and leads the turn
  const lean = s.lean[0] + s.lean[1] + s.lean[2] + p.pitch * 0.8;
  rig.set(b('Neck'), -m * lean * 0.45, m * yaw * 0.1, 0);
  rig.set(b('Head'), -m * lean * 0.45, m * yaw * 0.12, m * p.roll * 0.2);
  rig.apply();
  refresh();

  for (const side of [1, -1] as const) {
    const L = side === 1 ? 'Left' : 'Right';
    // legs: feet on the pedals or footboards
    limbs.seat(s.foot[0] * side, s.foot[1], s.foot[2], tA);
    blendFromBind(limbs, `${L}UpLeg` as PakoBone, tA, m);
    tP.set(s.kneePole[0] * side, s.kneePole[1], s.kneePole[2]);
    twoBone(limbs.joint(`${L}UpLeg` as PakoBone), tA, limbs.thigh, limbs.shin, tP, tD1, tD2);
    rig.point(b(`${L}UpLeg` as PakoBone), tD1);
    rig.point(b(`${L}Leg` as PakoBone), tD2);
    rig.set(b(`${L}Foot` as PakoBone), -m * 0.25);

    // arms: both hands on the wheel or bars; the right one leaves to aim
    limbs.seat(s.grip[0] * side, s.grip[1], s.grip[2], tA);
    blendFromBind(limbs, `${L}Arm` as PakoBone, tA, m);
    tP.set(s.elbowPole[0] * side, s.elbowPole[1], s.elbowPole[2]);
    const shoulder = limbs.joint(`${L}Arm` as PakoBone);
    twoBone(shoulder, tA, limbs.arm, limbs.fore, tP, tD1, tD2);
    if (side === -1 && p.aim > 0) {
      // out level along the aim, the gun hand kicked up a little by each shot
      tAim.set(Math.sin(p.aimYaw), 0.04 + p.recoil * 0.22, Math.cos(p.aimYaw)).normalize();
      const k = p.aim * m;
      tD1.lerp(tAim, k).normalize();
      tB.copy(tAim);
      tB.y += p.recoil * 0.12;
      tD2.lerp(tB.normalize(), k).normalize();
    }
    rig.point(b(`${L}Arm` as PakoBone), tD1);
    rig.point(b(`${L}ForeArm` as PakoBone), tD2);
  }
  rig.apply();
}

const tBind = new THREE.Vector3();
/** While mounting (m < 1) the target eases in from where the limb hangs at bind. */
function blendFromBind(limbs: RideLimbs, root: PakoBone, target: THREE.Vector3, m: number): void {
  if (m >= 0.999) return;
  const j = limbs.joint(root);
  tBind.copy(j).y -= root.includes('Arm') ? limbs.arm + limbs.fore : limbs.thigh + limbs.shin;
  target.lerpVectors(tBind, target, m);
}
