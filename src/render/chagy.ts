import { look } from './cosmetics';
import { RENDER_ORDER } from './layers';
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import chagyUrl from '../assets/chagy.glb?url';
import { clamp, damp, lerp, smoothstep, wrapAngle, TAU } from '../core/math';

/** Radians added to the facing angle so the model's front lines up with +Z. Tuned by eye. */
export const MODEL_YAW_OFFSET = 0;
/** World-space height of CHAGY in game units. */
export const CHAGY_HEIGHT = 1.95;
/** Seconds a seated melee swing lasts: wind-up, whip, recovery. The hit lands about 40% in. */
export const RIDE_STRIKE_TIME = 0.55;

let template: Promise<GLTF> | null = null;
export function loadChagy(): Promise<GLTF> {
  template ??= new GLTFLoader().loadAsync(chagyUrl);
  return template;
}

export type CharacterKind = 'player' | 'echo' | 'ghost';

// ---------------------------------------------------------------------------
// Skeleton posing
// ---------------------------------------------------------------------------

const AX = new THREE.Vector3(1, 0, 0);
const AY = new THREE.Vector3(0, 1, 0);
const AZ = new THREE.Vector3(0, 0, 1);
const qa = new THREE.Quaternion();
const qb = new THREE.Quaternion();
const qc = new THREE.Quaternion();
const IDENT = new THREE.Quaternion();
const tmpInv = new THREE.Quaternion();

/**
 * Bones we pose, parents first. Names come from the Meshy export:
 *  0 pelvis, 1-3 spine, 4 neck, 6/25 clavicles, 7/26 shoulders, 8/27 elbows,
 *  44/48 hips, 45/49 knees, 46/50 ankles. Odd side (+X) is "right" (side = +1).
 */
const POSED = [
  'bone_0', 'bone_1', 'bone_2', 'bone_3', 'bone_4',
  'bone_6', 'bone_7', 'bone_8', 'bone_25', 'bone_26', 'bone_27',
  'bone_44', 'bone_45', 'bone_46', 'bone_48', 'bone_49', 'bone_50',
] as const;

interface RigBone {
  obj: THREE.Object3D;
  parent: RigBone | null;
  /** Bind-pose world rotation of this bone and (inverse) of its parent object. */
  bindWorld: THREE.Quaternion;
  parentBindWorldInv: THREE.Quaternion;
  /** Pose rotation in model space, applied about this bone's joint after its parent's pose. */
  delta: THREE.Quaternion;
  total: THREE.Quaternion;
}

/**
 * Poses bones in model space on top of the bind pose, so a rotation "about world X" means
 * the same thing for every bone no matter how the Blender export oriented it.
 *   total_i = delta_i * total_parent
 *   local_i = bindWorld_parent^-1 * total_parent^-1 * total_i * bindWorld_i
 */
class Rig {
  private readonly bones: RigBone[] = [];
  private readonly byName = new Map<string, RigBone>();

  constructor(model: THREE.Object3D) {
    for (const name of POSED) {
      const obj = model.getObjectByName(name);
      if (!obj?.parent) continue;
      const b: RigBone = {
        obj,
        parent: this.byName.get(obj.parent.name) ?? null,
        bindWorld: obj.getWorldQuaternion(new THREE.Quaternion()),
        parentBindWorldInv: obj.parent.getWorldQuaternion(new THREE.Quaternion()).invert(),
        delta: new THREE.Quaternion(),
        total: new THREE.Quaternion(),
      };
      this.bones.push(b);
      this.byName.set(name, b);
    }
  }

  get ready(): boolean {
    return this.bones.length === POSED.length;
  }

  reset(): void {
    for (const b of this.bones) b.delta.identity();
  }

  /**
   * Set a bone's rotation (radians about model X, Y, Z).
   * Default order applies Y first, then X, then Z (hips, spine, head).
   * `swingLast` applies Z first, then Y, then X (arms: lower the arm, then swing it).
   */
  set(name: string, x: number, y = 0, z = 0, swingLast = false): void {
    const b = this.byName.get(name);
    if (!b) return;
    qa.setFromAxisAngle(AX, x);
    qb.setFromAxisAngle(AY, y);
    qc.setFromAxisAngle(AZ, z);
    if (swingLast) b.delta.copy(qa).multiply(qb).multiply(qc);
    else b.delta.copy(qc).multiply(qa).multiply(qb);
  }

  add(name: string, x: number, y = 0, z = 0): void {
    const b = this.byName.get(name);
    if (!b) return;
    qa.setFromAxisAngle(AX, x);
    qb.setFromAxisAngle(AY, y);
    qc.setFromAxisAngle(AZ, z);
    b.delta.premultiply(qc.multiply(qa).multiply(qb));
  }

  apply(): void {
    for (const b of this.bones) {
      const pp = b.parent ? b.parent.total : IDENT;
      b.total.copy(b.delta).multiply(pp);
      tmpInv.copy(pp).invert();
      b.obj.quaternion.copy(b.parentBindWorldInv).multiply(tmpInv).multiply(b.total).multiply(b.bindWorld);
    }
  }
}

// ---------------------------------------------------------------------------
// Character
// ---------------------------------------------------------------------------

/** Peak recoil per weapon, 0..1. */
const RECOIL: Record<string, number> = { pistol: 0.45, scatter: 1, lance: 0.9, laser: 0.18 };

/**
 * CHAGY, his Echo Shadow, and the fainter ghost behind it. The GLB carries a skeleton but no
 * clips, so everything is driven from code from the *measured* motion of the character:
 *
 *  - Gait: walk to run blend by speed, stride length tied to speed so feet do not skate,
 *    knee flex, ankle roll, pelvis twist and roll, counter-rotating chest, swinging bent elbows.
 *  - Twin-stick navigation: legs turn toward the direction of travel while the torso keeps
 *    aiming. Backing away flips the gait instead of twisting the spine around.
 *  - Body height comes from foot contact, so deeper strides lower the hips.
 *  - Lean into acceleration and turns; stop, start and idle are blended, never snapped.
 *  - Fighting: weapon draw, aim stance, per-weapon recoil, hit flinch, dash lunge, crouch when
 *    stunned, collapse on death.
 *  - A limp that favours the left leg (lore), strongest when walking.
 */
export class Character {
  readonly root = new THREE.Group();
  private readonly pivot = new THREE.Group();
  private readonly model: THREE.Object3D;
  private readonly mats: THREE.MeshStandardMaterial[] = [];
  private readonly ghostMats: THREE.MeshBasicMaterial[] = [];
  private readonly rig: Rig;
  private readonly baseScale: number;
  /** The weapon-side wrist bone (`bone_9`), so a held weapon can parent to the real, animated
   *  hand instead of a fixed offset. Null if the GLB's skeleton ever changes shape. */
  readonly handBone: THREE.Object3D | null;
  /** The head/neck bone (`bone_4`), for the visor laser, which mounts on the head, not the hand. */
  readonly headBone: THREE.Object3D | null;
  /**
   * Local offset and rotation, in `handBone` space, that puts a weapon's grip (built front = +Z,
   * origin at the grip, see `createWeaponMesh`) into CHAGY's palm with its barrel pointing along
   * the forearm. Measured from the bind pose rather than guessed, so it survives any re-export
   * of the rig. Falls back to a small fixed offset if the expected bones are missing.
   */
  readonly handGrip: { pos: THREE.Vector3; quat: THREE.Quaternion };
  /** The uniform scale applied to the whole GLB hierarchy (CHAGY_HEIGHT / raw model height). */
  readonly modelScale: number;
  private l1 = 0.39;
  private l2 = 0.41;

  // measured motion
  private hasPrev = false;
  private prevX = 0;
  private prevZ = 0;
  private vx = 0;
  private vz = 0;
  private ax = 0;
  private az = 0;
  private heading = 0;
  private legYaw = 0;
  private flipped = false;

  // gait and blends
  private phase = 0;
  private clock = 0;
  private dashBlend = 0;
  private crouch = 0;
  private deadBlend = 0;
  private armed = 0;
  private armedTarget = 0;
  private recoil = 0;
  private hitT = 0;
  private drawT = 0;
  private meleeT = 0;
  private punchT = 0;
  private punchSide: 1 | -1 = 1;
  /** CHAGY's height above the ground, and whether he is levitating (set by the game each frame). */
  /** Seated melee: 1 at the start of a swing, easing to 0, and which arm (+1 weapon side, -1 other) throws it. */
  private rideStrikeT = 0;
  private rideStrikeSide: 1 | -1 = 1;
  private airY = 0;
  private levitating = false;
  /** 0..1 eased blends for the airborne pose (a jump tuck) and the levitating pose (loose hover). */
  private airBlend = 0;
  private levBlend = 0;
  /** Boost-hop (the "fly-like" ability): 0..1 over the hop's airtime, driving an arc of lift
   *  plus a tucked, forward-leaning pose. Set by `boostHop()`, decayed in `animate`. */
  private hopT = 0;
  /** 0..1, how charged the visor beam is. Set every frame by `setVisorCharge`, not a timer. */
  private visorCharge = 0;
  private leanX = 0;
  private leanZ = 0;
  private dead = false;
  flash = 0;

  // riding (buggy/hoverbike): mounting/dismounting a vehicle blends this in/out so the switch
  // between the on-foot gait and the riding pose is a settle, not a snap.
  private ridingBlend = 0;
  private rideKind: 'buggy' | 'hoverbike' = 'buggy';
  private rideRoll = 0;
  private ridePitch = 0;
  private rideBounce = 0;
  /** Torso twist toward the aim direction while riding, and how far the lead arm has raised
   *  to point a held weapon, both eased so drawing or re-aiming is a swing, not a snap. */
  private rideAimYaw = 0;
  private rideAimArm = 0;

  constructor(gltf: GLTF, readonly kind: CharacterKind) {
    this.model = SkeletonUtils.clone(gltf.scene);
    const box = new THREE.Box3().setFromObject(gltf.scene);
    const h = Math.max(box.max.y - box.min.y, 0.001);
    this.baseScale = CHAGY_HEIGHT / h;
    this.modelScale = this.baseScale;
    this.model.scale.setScalar(this.baseScale);
    this.model.position.y = -box.min.y * this.baseScale;
    this.model.rotation.y = MODEL_YAW_OFFSET;
    this.pivot.add(this.model);
    this.root.add(this.pivot);

    // capture bind-pose joint data before any posing
    this.model.updateWorldMatrix(true, true);
    this.rig = new Rig(this.model);
    this.handBone = this.model.getObjectByName('bone_9') ?? null;
    this.headBone = this.model.getObjectByName('bone_4') ?? null;
    this.handGrip = this.measureHandGrip();
    const p = (n: string): THREE.Vector3 | null => this.model.getObjectByName(n)?.getWorldPosition(new THREE.Vector3()) ?? null;
    const hip = p('bone_44');
    const knee = p('bone_45');
    const ankle = p('bone_46');
    if (hip && knee && ankle) {
      this.l1 = hip.distanceTo(knee);
      this.l2 = knee.distanceTo(ankle);
    }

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
        mesh.renderOrder = RENDER_ORDER.TRANSPARENT;
      }
    });
    this.rig.reset();
    this.rig.apply();
  }

  /**
   * Work out, from the bind pose, where a weapon's grip should sit in the hand bone's local
   * space: a little out along the forearm direction and rotated so the weapon's +Z (its barrel)
   * points the same way the forearm points, not however the bone's own axes happen to be laid
   * out by the exporter.
   */
  private measureHandGrip(): { pos: THREE.Vector3; quat: THREE.Quaternion } {
    const fallback = { pos: new THREE.Vector3(0.4, 1.15, 0.35), quat: new THREE.Quaternion() };
    const hand = this.handBone;
    const elbow = this.model.getObjectByName('bone_8');
    if (!hand || !elbow) return fallback;
    const handWorld = hand.getWorldPosition(new THREE.Vector3());
    const elbowWorld = elbow.getWorldPosition(new THREE.Vector3());
    const forearm = handWorld.clone().sub(elbowWorld);
    if (forearm.lengthSq() < 1e-8) return fallback;
    forearm.normalize();

    // a quaternion that rotates world +Z onto the forearm direction, expressed in the hand
    // bone's local space (so it survives whatever local axes the exporter gave bone_9)
    const worldQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), forearm);
    const handWorldQuat = hand.getWorldQuaternion(new THREE.Quaternion());
    const localQuat = handWorldQuat.clone().invert().multiply(worldQuat);

    // grip sits a short, measured distance out from the wrist along the forearm, in local space
    const reach = Math.max(0.08, this.l2 * 0.22);
    const pos = new THREE.Vector3(0, 0, reach);
    return { pos, quat: localQuat };
  }

  // ---- events from the game --------------------------------------------

  /** Hold a weapon: raise the aiming arm. */
  setArmed(a: boolean): void {
    this.armedTarget = a ? 1 : 0;
  }

  /** A shot went off: kick the arm, torso and knees. */
  shoot(weapon: string): void {
    this.recoil = Math.max(this.recoil, RECOIL[weapon] ?? 0.4);
  }

  /** A weapon was materialized: flick the arm up. */
  draw(): void {
    this.drawT = 1;
  }

  /** Threw a free melee strike: a fast forward swing of the weapon arm. */
  melee(): void {
    this.meleeT = 1;
  }

  /** Threw a punch: a quick, tight jab, alternating hands each call so a flurry of punches
   *  reads as a real one-two rather than the same arm snapping twice. */
  punch(): void {
    this.punchT = 1;
    this.punchSide = this.punchSide === 1 ? -1 : 1;
  }

  private hopDuration = 0.6;
  private boostHopHeight = 0.9;

  /** Launched a boost-hop: tucks into an airborne arc for `durationSeconds` (the caller's
   *  BOOST_HOP_TIME) that peaks at `heightMetres` (the caller's BOOST_HOP_HEIGHT, scaled down
   *  for the pose since the full gameplay arc already lifts the root), so the pose decays and
   *  peaks in sync with the gameplay airtime. */
  boostHop(durationSeconds: number, heightMetres = 0.9): void {
    this.hopT = 1;
    this.hopDuration = Math.max(0.05, durationSeconds);
    this.boostHopHeight = heightMetres;
  }

  /** 0..1 how charged the held visor shot is; 0 when not charging. Drives a raised,
   *  head-guarding arm and a forward brace rather than a one-shot timer, since the charge
   *  tracks however long the player holds the button. */
  setVisorCharge(charge01: number): void {
    this.visorCharge = clamp(charge01, 0, 1);
  }

  /** Throws a melee swing from the saddle at a target on the given side (+1 is the weapon-arm side). */
  rideStrike(side: 1 | -1): void {
    this.rideStrikeT = 1;
    this.rideStrikeSide = side;
  }

  /** Height above the ground and whether he is hovering; drives the jump tuck and levitation pose. */
  setAirborne(y: number, levitating: boolean): void {
    this.airY = Math.max(0, y);
    this.levitating = levitating;
  }



  /** Took a hit: flinch. */
  hit(): void {
    this.hitT = 1;
  }

  setDead(d: boolean): void {
    this.dead = d;
  }

  /** Forget measured velocity (after teleports such as a restart). */
  resetMotion(): void {
    this.hasPrev = false;
    this.vx = this.vz = this.ax = this.az = 0;
    this.legYaw = 0;
    this.flipped = false;
    this.recoil = this.hitT = this.drawT = this.crouch = this.deadBlend = this.dashBlend = 0;
    this.meleeT = this.punchT = this.hopT = this.visorCharge = 0;
    this.airY = this.airBlend = this.levBlend = 0;
    this.rideStrikeT = 0;
    this.levitating = false;
    this.ridingBlend = this.rideRoll = this.ridePitch = this.rideAimYaw = this.rideAimArm = 0;
    this.dead = false;
  }

  setOpacity(o: number): void {
    for (const m of this.ghostMats) m.opacity = o;
    this.root.visible = o > 0.01;
  }

  /** Tint the echo toward red as debt climbs. */
  setEchoTint(debt01: number): void {
    if (this.kind !== 'echo') return;
    // the debt colour, tinted by the equipped Echo skin (the default skin is (1, 1, 1): no change)
    const r = look.echoRatio;
    for (const m of this.ghostMats) {
      m.color.setRGB(0.3 + debt01 * 1.4, 0.95 - debt01 * 0.55, 1.0 - debt01 * 0.4).multiplyScalar(1.6);
      m.color.r *= r.r; m.color.g *= r.g; m.color.b *= r.b;
    }
  }

  place(x: number, z: number, facing: number, y = 0): void {
    this.root.position.set(x, y, z);
    this.root.rotation.y = facing;
  }

  // ---- animation -----------------------------------------------------------

  /**
   * Pose CHAGY as the rider of a buggy or hoverbike: seated down into the buggy's bucket seat
   * or straddling the hoverbike's keel, hands on the wheel or handlebars, torso banking with
   * the vehicle's lean, head and spine absorbing bumps from acceleration and drift. Replaces
   * the on-foot gait entirely while mounted; `ridingBlend` eases the switch over on
   * entering/exiting so the transition is a settle, not a snap.
   *
   * `aimYaw` (radians, relative to the vehicle's heading) and `armed` let him swing his lead
   * arm and twist his torso to fire a held weapon without breaking the seated leg pose —
   * the legs and seat stay locked to the vehicle while the upper body tracks the aim point.
   */
  animateRiding(dt: number, speed: number, slip: number, boosting: boolean, kind: 'buggy' | 'hoverbike', aimYaw = 0, armed = false): void {
    if (!(dt > 0) || !this.rig.ready) return;
    this.clock += dt;
    this.rideKind = kind;
    this.ridingBlend += (1 - this.ridingBlend) * damp(14, dt);
    const m = this.ridingBlend;
    const rig = this.rig;
    rig.reset();
    const bike = this.rideKind === 'hoverbike';

    // lean and bounce, driven by the vehicle's own motion rather than CHAGY's measured velocity
    // (which is slaved to the vehicle and would just repeat the same number back)
    const rollTarget = clamp(-slip * (bike ? 0.09 : 0.05), -0.55, 0.55);
    const pitchTarget = clamp(-speed * (bike ? 0.006 : 0.007) + (boosting ? -0.06 : 0), -0.22, 0.22);
    this.rideRoll += (rollTarget - this.rideRoll) * damp(10, dt);
    this.ridePitch += (pitchTarget - this.ridePitch) * damp(8, dt);
    this.rideBounce += dt * (4 + Math.min(10, Math.abs(speed) * 0.5));
    this.rideAimYaw += (clamp(aimYaw, -1.4, 1.4) - this.rideAimYaw) * damp(10, dt);
    this.rideAimArm += ((armed ? 1 : 0) - this.rideAimArm) * damp(12, dt);

    const bob = Math.sin(this.rideBounce) * 0.012 * (0.3 + Math.min(1, Math.abs(speed) / 14));
    const jolt = Math.abs(slip) * 0.01;
    const aim = this.rideAimArm;
    // seated melee: wind up (arm back, torso turning away), whip through toward the target, recover.
    this.rideStrikeT = Math.max(0, this.rideStrikeT - dt / RIDE_STRIKE_TIME);
    const striking = this.rideStrikeT > 0;
    const sp = 1 - this.rideStrikeT;
    const windup = striking ? smoothstep(0, 0.28, sp) * (1 - smoothstep(0.28, 0.42, sp)) : 0;
    const whip = striking ? smoothstep(0.28, 0.46, sp) * (1 - smoothstep(0.62, 1, sp)) : 0;
    const strikeSide = this.rideStrikeSide;
    const yaw = this.rideAimYaw + strikeSide * (-0.55 * windup + 0.9 * whip);

    // pelvis and spine: seated and braced, banking with the vehicle, a little forward lean
    // under power (both kinds) and a sharper forward crouch for the bike. `m` eases the whole
    // pose in from neutral over the mount transition. The chest counter-rotates toward the
    // aim yaw (like the on-foot gait's `counter`) so firing turns the torso, not the legs.
    const seat = bike ? 0.55 : 0.85;
    rig.set('bone_0', m * (0.5 * seat + this.ridePitch * 0.3 + bob), m * yaw * 0.15, m * this.rideRoll * 0.5);
    rig.set('bone_1', m * ((bike ? 0.04 : 0.08) + this.ridePitch * (bike ? 0.2 : 0.35) + jolt), m * yaw * 0.35, -m * this.rideRoll * 0.55);
    rig.set('bone_2', m * ((bike ? 0.02 : 0.06) + this.ridePitch * (bike ? 0.12 : 0.2)), m * yaw * 0.3, -m * this.rideRoll * 0.3);
    rig.set('bone_3', m * 0.04, m * yaw * 0.2, -m * this.rideRoll * 0.15);
    // head stays roughly level, faces forward over the controls, and leads the aim turn
    rig.set('bone_4', m * (-0.08 - this.ridePitch * (bike ? 0.08 : 0.15)), m * yaw * 0.25, -m * this.rideRoll * 0.2);

    // legs: buggy sinks into its bucket seat, knees up and together in the footwell; hoverbike
    // straddles the keel astride the seat hump, knees pushed outward and down to the foot pegs.
    // these stay locked to the vehicle regardless of aim — only the torso and arms turn to fire.
    const legs = [
      { s: 1, hip: 'bone_44', knee: 'bone_45', ank: 'bone_46' },
      { s: -1, hip: 'bone_48', knee: 'bone_49', ank: 'bone_50' },
    ] as const;
    for (const L of legs) {
      // the buggy's thighs lie almost flat in a bucket seat (large hip flexion); the bike's
      // hang down astride a narrow keel, so the hip only needs to come forward a little —
      // most of the bend happens at the knee, tucking the foot back under to the peg.
      // the hoverbike's saddle sits him with thighs forward and boots on the footboards
      // NOTE the rig's convention: a thigh swinging FORWARD is a NEGATIVE hip angle (crouch and the
      // hop tuck both subtract from the hip)
      const hip = bike ? -1.25 : 1.55;
      const knee = bike ? 1.45 : 2.15;
      const splay = bike ? 0.2 : 0.16;
      rig.set(L.hip, m * hip, 0, -L.s * splay * m);
      rig.set(L.knee, m * knee);
      rig.set(L.ank, m * (bike ? 0.5 : 0.7));
    }

    // arms: grip the wheel (buggy, hands forward and down together) or the handlebars
    // (hoverbike, hands wide and up, elbows out), leaning with roll and bracing on boost.
    // the off-hand (left) always stays on the controls; the lead hand (right) peels off the
    // wheel/bars and swings up to aim a held weapon as `aim` rises toward 1.
    for (const s of [1, -1] as const) {
      const shName = s === 1 ? 'bone_7' : 'bone_26';
      const elName = s === 1 ? 'bone_8' : 'bone_27';
      let sh: number;
      let el: number;
      let lower: number;
      if (bike) {
        // reaching forward and slightly down to bars about 0.7 m ahead and 0.4 m below the shoulder
        sh = -1.0 + this.rideRoll * s * 0.18 - (boosting ? 0.1 : 0);
        el = 0.15 + Math.abs(this.rideRoll) * 0.2;
        lower = 1.3;
      } else {
        sh = -0.85 + this.rideRoll * s * 0.12;
        el = 1.05;
        lower = 1.15;
      }
      if (s === 1 && !(striking && strikeSide === 1)) {
        // lead arm: lets go of the bar and holds level, pointing along the torso. The TORSO twist
        // does the turning, so the arm stays out in front instead of being thrown overhead when
        // aiming off to one side.
        sh = lerp(sh, -1.45, aim);
        el = lerp(el, 0.15, aim);
        lower = lerp(lower, 1.25, aim);
      }
      if (striking && s === strikeSide) {
        // the swinging arm: cocked back, then thrown forward and out so it clears the bike
        sh = lerp(lerp(sh, 0.9, windup), -1.6, whip);
        el = lerp(lerp(el, 1.3, windup), 0.1, whip);
        lower = lerp(lower, 0.5, Math.max(windup, whip));
      }
      rig.set(shName, m * sh, 0, -s * lower * m, true);
      rig.set(elName, -m * el);
    }

    rig.apply();

    // sink the hips down onto the seat: a real sitting pose needs the pelvis to drop, not just
    // bend, or he reads as perched on top of the vehicle instead of sitting in/on it
    this.pivot.position.y = m * (bike ? -0.06 : -0.26);
    this.pivot.rotation.x = m * this.ridePitch;
    // the whole body leans into a swing, then settles
    this.pivot.rotation.z = m * (this.rideRoll * 0.6 + strikeSide * (0.16 * whip - 0.08 * windup));
    this.pivot.rotation.y = m * yaw * 0.08;
    this.pivot.scale.set(1, 1, 1);

    if (this.kind === 'player') {
      this.flash = Math.max(0, this.flash - dt * 5);
      for (const mt of this.mats) {
        mt.emissive.setRGB(1, 0.15, 0.2);
        mt.emissiveIntensity = this.flash * 1.6;
      }
    }
  }

  /** `_speed` is ignored: motion is measured from how the root actually moved. */
  animate(dt: number, _speed: number, dashing: boolean, stunned: boolean): void {
    if (!(dt > 0) || !this.rig.ready) return;
    this.clock += dt;
    // settling off a vehicle: ease the leftover riding lean/crouch back to neutral rather
    // than snapping to the on-foot gait the instant the player steps off
    this.ridingBlend += (0 - this.ridingBlend) * damp(10, dt);
    const settle = this.ridingBlend;
    const rig = this.rig;

    // ---- measure motion ----
    const px = this.root.position.x;
    const pz = this.root.position.z;
    if (!this.hasPrev) { this.prevX = px; this.prevZ = pz; this.hasPrev = true; }
    let rvx = (px - this.prevX) / dt;
    let rvz = (pz - this.prevZ) / dt;
    this.prevX = px;
    this.prevZ = pz;
    if (Math.hypot(rvx, rvz) > 45) { rvx = rvz = 0; this.vx = this.vz = 0; } // teleport, not running
    const ovx = this.vx;
    const ovz = this.vz;
    const kv = damp(14, dt);
    this.vx += (rvx - this.vx) * kv;
    this.vz += (rvz - this.vz) * kv;
    const ka = damp(8, dt);
    this.ax += ((this.vx - ovx) / dt - this.ax) * ka;
    this.az += ((this.vz - ovz) / dt - this.az) * ka;

    const spd = Math.hypot(this.vx, this.vz);
    const facing = this.root.rotation.y;
    if (spd > 0.5) this.heading = Math.atan2(this.vx, this.vz);
    const moving = spd > 0.5;
    const diff = wrapAngle(this.heading - facing);

    // legs follow the direction of travel; backing away flips the cycle (with hysteresis)
    const ad = Math.abs(diff);
    if (!this.flipped && ad > 1.83) this.flipped = true;
    else if (this.flipped && ad < 1.31) this.flipped = false;
    const legTarget = moving ? (this.flipped ? wrapAngle(diff - Math.sign(diff || 1) * Math.PI) : diff) : 0;
    this.legYaw += wrapAngle(legTarget - this.legYaw) * damp(moving ? 11 : 5, dt);
    const dir = this.flipped ? -1 : 1;

    // ---- blends ----
    const dashT = dashing ? 1 : 0;
    this.dashBlend += (dashT - this.dashBlend) * damp(dashing ? 30 : 12, dt);
    this.crouch += ((stunned ? 1 : 0) - this.crouch) * damp(10, dt);
    this.deadBlend += ((this.dead ? 1 : 0) - this.deadBlend) * damp(6, dt);
    this.armed += (this.armedTarget - this.armed) * damp(14, dt);
    this.recoil *= Math.exp(-13 * dt);
    this.hitT = Math.max(0, this.hitT - dt * 3.6);
    this.drawT = Math.max(0, this.drawT - dt * 3.2);
    this.meleeT = Math.max(0, this.meleeT - dt * 4.6);
    this.punchT = Math.max(0, this.punchT - dt * 8.5); // snappier than the melee swing
    this.hopT = Math.max(0, this.hopT - dt / this.hopDuration);
    this.airBlend += ((this.airY > 0.12 ? 1 : 0) - this.airBlend) * damp(14, dt);
    this.levBlend += ((this.levitating ? 1 : 0) - this.levBlend) * damp(8, dt);
    const d = this.dashBlend;
    const crouch = this.crouch;
    const dead = this.deadBlend;
    const recoil = this.recoil;
    const hitF = this.hitT * this.hitT;
    const alive = 1 - dead;
    const hopArcLeg = Math.sin(this.hopT * Math.PI);

    const moveAmt = smoothstep(0.25, 1.6, spd) * alive;
    const r = Math.max(smoothstep(2.6, 5.6, spd), d);
    const stride = lerp(1.8, 3.6, r);
    const rate = Math.min((TAU * spd) / stride, 21);
    this.phase += dir * rate * dt;
    const ph = this.phase;
    const limp = lerp(1, 0.4, r);

    // gait amplitudes
    const A = lerp(0.4, 0.82, r) * moveAmt;
    const K0 = lerp(0.07, 0.2, r) * moveAmt;
    const K1 = lerp(0.6, 1.4, r) * moveAmt;
    const Aa = lerp(0.42, 0.95, r) * moveAmt;
    const T = lerp(0.1, 0.19, r) * moveAmt;
    const S = lerp(0.03, 0.07, r) * moveAmt;
    const idle = 1 - moveAmt;

    rig.reset();

    // ---- pelvis, spine, head ----
    const sinP = Math.sin(ph);
    const cosP = Math.cos(ph);
    const roll = -S * cosP + Math.sin(this.clock * 0.7) * 0.014 * idle;
    rig.set('bone_0', -recoil * 0.02 + 0.14 * crouch + 0.35 * dead, this.legYaw - T * sinP, roll);
    const counter = -this.legYaw; // keep the chest facing the aim direction
    const twist = 1.6 * T * sinP;
    const breathe = Math.sin(this.clock * 1.7) * 0.012 * (0.4 + idle);
    const recoilBack = -recoil * 0.2;
    const flinch = -0.32 * hitF;
    rig.set('bone_1', 0.03 * r + breathe + 0.05 * crouch + 0.15 * dead + recoilBack * 0.4 + flinch * 0.4 + 0.3 * hopArcLeg, counter * 0.45 + twist * 0.5, -roll * 0.7);
    rig.set('bone_2', 0.02 * r + breathe * 0.6 + 0.08 * crouch + 0.3 * dead + recoilBack * 0.35 + flinch * 0.4 + 0.22 * hopArcLeg, counter * 0.35 + twist * 0.3, -roll * 0.3);
    rig.set('bone_3', 0.02 + breathe * 0.4 + 0.08 * dead + recoilBack * 0.25 + flinch * 0.2 + 0.14 * hopArcLeg, counter * 0.2 + twist * 0.2, 0);

    // ---- legs, with contact-based body height ----
    const legs = [
      { s: 1, hip: 'bone_44', knee: 'bone_45', ank: 'bone_46' },
      { s: -1, hip: 'bone_48', knee: 'bone_49', ank: 'bone_50' },
    ] as const;
    let maxExt = 0;
    const inward = lerp(0.17, 0.22, r);
    for (const L of legs) {
      const th = ph + (L.s === 1 ? 0 : Math.PI);
      const fwd = Math.sin(th);
      const left = L.s === -1;
      let hip = -A * fwd * (left ? 1 - 0.22 * limp : 1);
      const swing = Math.pow(Math.max(0, Math.cos(th)), 1.15);
      let knee = K0 + K1 * swing * (left ? 1 - 0.2 * limp : 1);
      // lunge: leading leg forward, trailing leg back
      hip = lerp(hip, left ? 0.55 : -0.55, d);
      knee = lerp(knee, left ? 0.95 : 0.3, d);
      hip -= 0.22 * crouch + 0.6 * dead + 0.07 * hitF + 0.05 * recoil;
      knee += 0.45 * crouch + 1.25 * dead + 0.14 * hitF + 0.1 * recoil;
      // boost-hop: tuck both legs up under the body through the airborne arc
      hip -= 0.5 * hopArcLeg;
      knee += 1.1 * hopArcLeg;
      // airborne: legs tuck on a jump, then hang loose and bent while levitating
      hip -= 0.32 * this.airBlend + 0.12 * this.levBlend;
      knee += 0.65 * this.airBlend + 0.45 * this.levBlend;
      rig.set(L.hip, hip, 0, -L.s * inward);
      rig.set(L.knee, knee);
      const shin = hip + knee;
      const toeOff = 0.38 * Math.max(0, -fwd) * moveAmt;
      rig.set(L.ank, -shin * 0.8 + toeOff);
      const ext = (this.l1 * Math.cos(hip) + this.l2 * Math.cos(shin)) * Math.cos(inward);
      if (ext > maxExt) maxExt = ext;
    }
    const stand = this.l1 + this.l2;
    // run: both feet leave the ground at the widest point of the stride
    const hop = r * 0.07 * moveAmt * (1 - Math.cos(2 * ph)) * 0.5 * (1 - d);
    const limpDip = 0.05 * limp * moveAmt * Math.max(0, cosP);
    // boost-hop: a parabolic lift over the hop's airtime (0 at launch/landing, peak at
    // midair), added on top of the walking gait's own small hop so it reads as a real leap
    // clear of the ground rather than just a taller step
    const bodyY = maxExt - stand + hop - limpDip + hopArcLeg * this.boostHopHeight;

    // ---- arms ----
    const weapon = this.armed;
    const draw = Math.sin(this.drawT * Math.PI);
    for (const s of [1, -1] as const) {
      const th = ph + (s === 1 ? 0 : Math.PI);
      const legFwd = Math.sin(th);
      const shName = s === 1 ? 'bone_7' : 'bone_26';
      const elName = s === 1 ? 'bone_8' : 'bone_27';
      // gait: the arm swings opposite to the leg on its own side, with a bent, pumping elbow
      let sh = Aa * legFwd;
      let el = (lerp(0.2, 1.2, r) + 0.3 * r * Math.max(0, -legFwd)) * moveAmt + 0.1;
      let lower = 1.2;
      sh += Math.sin(this.clock * 1.3 + s) * 0.025 * idle;
      if (s === 1) {
        // weapon arm: aim forward, kick back with each shot, flick up when drawing
        sh = lerp(sh, -1.42 + recoil * 0.55 - draw * 0.5, weapon);
        el = lerp(el, 0.22 + recoil * 0.45, weapon);
        lower = 1.2 - 0.05 * weapon;
      } else {
        sh = lerp(sh, -0.78 + recoil * 0.2, weapon * 0.85);
        el = lerp(el, 1.0, weapon * 0.85);
      }
      sh = lerp(sh, 1.05, d);
      el = lerp(el, 0.35, d);
      sh += 0.45 * hitF + 0.35 * dead;
      el += 0.3 * hitF + 0.2 * dead;
      // melee swing: a fast arc of the lead arm, peaking mid-strike then relaxing
      if (s === 1) {
        const swing = Math.sin(this.meleeT * Math.PI);
        sh -= 1.1 * swing;
        el += 0.8 * swing;
      }
      // punch: a tight, fast jab on whichever side threw it, straighter and quicker than the
      // melee swing so the two read as different moves rather than the same arc twice
      if (s === this.punchSide) {
        const jab = Math.sin(this.punchT * Math.PI);
        sh -= 1.4 * jab;
        el -= 0.5 * jab; // punches extend the elbow instead of bending it further, unlike melee
      }
      // visor charge: the lead arm rises to brace near the head/visor while charging, easing
      // in and out with the charge level rather than snapping
      sh = lerp(sh, -1.65, this.visorCharge * (s === 1 ? 1 : 0.5));
      el = lerp(el, 0.15, this.visorCharge * (s === 1 ? 1 : 0.5));
      // boost-hop: both arms tuck in and back, swept by the airborne arc
      sh = lerp(sh, 0.5, hopArcLeg * 0.8);
      el = lerp(el, 1.6, hopArcLeg * 0.8);
      // levitating: the arms drift out to the sides, relaxed. A jump swings them up for lift.
      sh = lerp(sh, 0.15, this.levBlend * 0.85);
      el = lerp(el, 0.5, this.levBlend * 0.85);
      lower = lerp(lower, 0.65, this.levBlend);
      sh -= 0.5 * this.airBlend * (1 - this.levBlend);
      rig.set(shName, sh, 0, -s * lower, true);
      rig.set(elName, -el);
    }

    // ---- head: stays level and looks where the body aims ----
    const pitch = this.applyBody(dt, diff, spd, d, crouch, dead, recoil, hitF, r, moveAmt);
    rig.set('bone_4', -pitch * 0.6 + 0.3 * hitF + 0.1 * dead, -(0.6 * T * sinP), 0);

    rig.apply();

    // ---- whole body ----
    // a slow bob while hovering so levitation reads as floating, not as a frozen jump
    const hover = Math.sin(this.clock * 3.2) * 0.05 * this.levBlend;
    this.pivot.position.y = bodyY - 0.05 * crouch - 0.05 * dead - 0.02 * settle + hover;
    const stretch = 1 + 0.12 * d;
    this.pivot.scale.set(1 / Math.sqrt(stretch), 1, stretch);

    if (this.kind === 'player') {
      this.flash = Math.max(0, this.flash - dt * 5);
      for (const m of this.mats) {
        m.emissive.setRGB(1, 0.15, 0.2);
        m.emissiveIntensity = this.flash * 1.6;
      }
    }
  }

  /** Lean the whole body into travel and acceleration. Returns the forward pitch applied. */
  private applyBody(dt: number, diff: number, spd: number, d: number, crouch: number, dead: number, recoil: number, hitF: number, r: number, moveAmt: number): number {
    // lean toward the direction of travel, plus into acceleration (start leans forward, stop leans back)
    const h = this.heading;
    const accelAlong = this.ax * Math.sin(h) + this.az * Math.cos(h);
    const L = r * 0.14 * moveAmt + clamp(accelAlong * 0.011, -0.1, 0.16) * smoothstep(0.1, 1, spd) + d * 0.32;
    const targetX = L * Math.cos(diff) * (Math.abs(diff) > 1.8 ? 0.5 : 1);
    const targetZ = -L * Math.sin(diff);
    const k = damp(9, dt);
    this.leanX += (targetX - this.leanX) * k;
    this.leanZ += (targetZ - this.leanZ) * k;
    const pitch = this.leanX - recoil * 0.05 + 0.12 * crouch + 0.1 * dead - 0.08 * hitF;
    this.pivot.rotation.x = pitch;
    this.pivot.rotation.z = this.leanZ + (crouch > 0.1 ? Math.sin(this.clock * 40) * 0.06 * crouch : 0);
    return pitch;
  }
}
