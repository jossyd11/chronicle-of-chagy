import type * as THREE from 'three';
import type { CompanionState } from '../../core/companion/companion';
import { findPart, type PartName } from './allyFallback';

/**
 * Procedural animation for allies whose model has no usable clips (the fallback placeholders, or
 * a GLB without animation). Every frame sets absolute joint rotations, so nothing accumulates.
 * Squirrel: idle breathing and tail sway, run bob, attack lunge, hack pose, reboot slump.
 * PAKO: heavy walk, firing recoil, shield raise, reboot flicker.
 */
export type PoseKind = 'squirrel' | 'pako';

export interface PoseRig {
  kind: PoseKind;
  root: THREE.Object3D;
  parts: Partial<Record<PartName, THREE.Object3D>>;
}

export interface PoseInput {
  clock: number;
  state: CompanionState;
  moving: boolean;
  /** 0..1 raise of PAKO's shield (set by the Stasis Shield ability). */
  shield01?: number;
  /** 0..1 decaying firing recoil (set when PAKO fires). */
  recoil?: number;
}

const NAMES: PartName[] = ['body', 'head', 'tail', 'armL', 'armR', 'legL', 'legR', 'shield'];

/** Resolves the named joint groups inside a clone. Returns null if it has none (a plain GLB). */
export function buildPoseRig(kind: PoseKind, root: THREE.Object3D): PoseRig | null {
  const parts: PoseRig['parts'] = {};
  for (const n of NAMES) {
    const p = findPart(root, n);
    if (p) parts[n] = p;
  }
  return Object.keys(parts).length ? { kind, root, parts } : null;
}

const set = (o: THREE.Object3D | undefined, x: number, y = 0, z = 0): void => {
  if (o) o.rotation.set(x, y, z);
};

export function poseAlly(rig: PoseRig, inp: PoseInput): number {
  return rig.kind === 'squirrel' ? poseSquirrel(rig, inp) : posePako(rig, inp);
}

/** Returns a root-level vertical offset (bob / slump) the actor adds to its position. */
function poseSquirrel(rig: PoseRig, i: PoseInput): number {
  const p = rig.parts;
  const t = i.clock;
  const run = i.moving || i.state === 'CHASE' ? 1 : 0;
  const swing = Math.sin(t * 11) * 0.7 * run;
  const rebooting = i.state === 'REBOOT';
  const breathe = Math.sin(t * 2) * 0.02;
  set(p.legL, swing);
  set(p.legR, -swing);
  set(p.armL, -swing * 0.8);
  set(p.armR, swing * 0.8);
  // tail sways idle and whips while running
  set(p.tail, 0.3 + Math.sin(t * (run ? 9 : 2)) * 0.25, Math.sin(t * (run ? 7 : 1.4)) * 0.4);
  let lean = run * 0.15;
  let head = 0;
  if (i.state === 'ATTACK' || i.state === 'MELEE') {
    // lunge: torso pitches forward, striking arm thrown out
    const k = 0.5 + 0.5 * Math.sin(t * 16);
    lean = 0.35 * k + 0.1;
    set(p.armR, -1.6 * k);
  } else if (i.state === 'HACK') {
    set(p.armL, -2.2);
    head = 0.3 + Math.sin(t * 6) * 0.05; // head tilt while the eye glows
  } else if (rebooting) {
    lean = 0.7;
    head = 0.5;
    set(p.legL, -1.1);
    set(p.legR, -1.1);
  }
  set(p.body, lean + breathe);
  set(p.head, head, 0, head * 0.3);
  return rebooting ? -0.35 : Math.abs(Math.sin(t * 11)) * 0.06 * run;
}

function posePako(rig: PoseRig, i: PoseInput): number {
  const p = rig.parts;
  const t = i.clock;
  const walk = i.moving || i.state === 'CHASE' ? 1 : 0;
  const swing = Math.sin(t * 5.5) * 0.5 * walk; // slower and heavier than the squirrel
  const recoil = i.recoil ?? 0;
  const shield = i.shield01 ?? 0;
  set(p.legL, swing);
  set(p.legR, -swing);
  // firing arm kicks back with recoil; the other arm raises the shield
  set(p.armR, -1.3 + recoil * 0.5 + (1 - walk) * 0.1);
  set(p.armL, -swing * 0.5 - shield * 1.5);
  if (p.shield) {
    p.shield.visible = shield > 0.05;
    p.shield.scale.setScalar(0.4 + shield * 0.6);
  }
  const roll = Math.sin(t * 5.5) * 0.06 * walk;
  set(p.body, 0.05 * walk + Math.sin(t * 1.6) * 0.015 - recoil * 0.1, 0, roll);
  set(p.head, 0);
  if (i.state === 'REBOOT') {
    // flicker between visible and ghosted so a downed ally reads as rebooting, not dead
    rig.root.visible = Math.sin(t * 40) > -0.3;
    set(p.body, 0.6);
    return -0.3;
  }
  rig.root.visible = true;
  return Math.abs(Math.sin(t * 5.5)) * 0.04 * walk;
}
