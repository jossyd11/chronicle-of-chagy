import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { CompanionState } from '../core/companion/companion';
import type { SquirrelVariant } from '../core/squad/squirrelVariants';
import { clamp, damp } from '../core/math';
import { loadAllyAsset, normaliseAlly, type AllyAsset } from './loadAlly';
import { buildPoseRig, poseAlly, type PoseRig } from './ally/proceduralPose';

/** Loads the squirrel model once (GLB, or the procedural fallback if it is missing or broken);
 *  every `SquirrelActor` clones the cached template, sharing geometry across the whole squad.
 *  Height comes from `ALLY_MODELS.squirrel.heightVsChagy` (MARU's experiment grew him to
 *  roughly CHAGY's size, see docs/story-bible.md). */
export function loadSquirrel(): Promise<AllyAsset> {
  return loadAllyAsset('squirrel');
}

/**
 * Names of the clips actually baked into squirrel.glb (Mixamo export — see
 * docs/blueprint-squirrel-arc.md 7.1). Unlike CHAGY's rig, this model ships real animation
 * data, so SquirrelActor drives an AnimationMixer instead of hand-posing bones. There is no
 * dedicated idle clip, so idle is a small procedural sway layered on top of a held walk pose
 * (see `update`).
 */
const HIT_RED = new THREE.Color(1, 0.2, 0.25);

const CLIP = {
  walk: 'Walking',
  run: 'Running',
  hack: 'Boxing_Guard_Step_Knee_Strike',
  attack: 'Weapon_Combo',
  reboot: 'Crouch_and_Step_Back',
  hit: 'Face_Punch_Reaction_2',
  land: 'Dive_Down_and_Land_1',
} as const;

/** Base emissive intensity per cyber level, shared by `applyVariantColors` and the per-frame
 *  hit-flash update so the two never disagree. Capped so even cyberLevel 3 (white glow) stays
 *  under the bloom pass's threshold (0.85, see BLOOM in qualityConfig.ts) — otherwise the glow
 *  blooms into a flat flare that swallows the model's silhouette instead of reading as a lit
 *  port/eye/spine. */
function baseEmissiveIntensity(cyberLevel: number): number {
  return cyberLevel > 0 ? 0.25 + cyberLevel * 0.15 : 0;
}

/** Isolates the metalness channel (B, per the glTF metallicRoughnessTexture convention) of
 *  `src` into its own single-channel-driven texture, so it can drive `emissiveMap` without the
 *  (often near-white/unused) R and G channels flooding the glow across the whole mesh. Baked
 *  once per texture and cached, since every clone of a given variant shares the same source. */
const emissiveMaskCache = new Map<THREE.Texture, THREE.Texture>();
function metalnessToEmissiveMask(src: THREE.Texture): THREE.Texture | null {
  const cached = emissiveMaskCache.get(src);
  if (cached) return cached;
  const img = src.image as HTMLImageElement | ImageBitmap | undefined;
  if (!img || !img.width || !img.height) return null;
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(img as CanvasImageSource, 0, 0);
  const data = ctx.getImageData(0, 0, img.width, img.height);
  const px = data.data;
  for (let i = 0; i < px.length; i += 4) {
    const metal = px[i + 2]; // B channel = metalness
    px[i] = metal;
    px[i + 1] = metal;
    px[i + 2] = metal;
  }
  ctx.putImageData(data, 0, 0);
  const mask = new THREE.CanvasTexture(canvas);
  mask.colorSpace = src.colorSpace;
  mask.wrapS = src.wrapS;
  mask.wrapT = src.wrapT;
  emissiveMaskCache.set(src, mask);
  return mask;
}

/**
 * One Hedonistic Squirrel in the scene: the shared GLB cloned per instance, a per-variant
 * tint/glow applied to its cybernetic parts, and an AnimationMixer crossfading between the
 * model's real Mixamo clips based on the `CompanionState` driving it. Mirrors `Character`'s
 * public shape (`root`, per-frame `update`) closely enough to slot into the same render loop,
 * but stays its own class since the animation strategy (real clips vs hand-posed FK) differs.
 */
export class SquirrelActor {
  readonly root = new THREE.Group();
  private readonly model: THREE.Object3D;
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private readonly mats: THREE.MeshStandardMaterial[] = [];
  private current: THREE.AnimationAction | null = null;
  private clock = 0;
  private bob = 0;
  /** 0..1, eases REBOOT's slump in/out so it is a settle, not a snap. */
  private rebootBlend = 0;
  private hitFlash = 0;
  private lean = 0;
  private bank = 0;
  /** A one-shot attack clip being played out, and for how much longer. */
  private actionClip: string | null = null;
  private actionHold = 0;
  private actionRate = 1;
  /** Captive mode: held in a crouch with glowing energy cuffs on wrists and ankles (see
   *  `setCaptive`). Used for a squirrel still locked in a Rift Cage. */
  private captive = false;
  /** 0..1 unbinding progress; the cuffs flare and the squirrel strains harder as it climbs. */
  private captiveStrain = 0;
  private cuffs: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }[] = [];
  private cuffGeo: THREE.TorusGeometry | null = null;

  /** Joint rig for the procedural fallback model; null for a real GLB, which uses its clips. */
  private readonly poseRig: PoseRig | null;

  constructor(asset: AllyAsset, readonly variant: SquirrelVariant) {
    this.model = SkeletonUtils.clone(asset.scene);
    const { scale, yOffset } = normaliseAlly(asset);
    this.model.scale.setScalar(scale);
    this.model.position.y = yOffset;
    this.root.add(this.model);
    this.poseRig = asset.source === 'fallback' ? buildPoseRig('squirrel', this.model) : null;

    this.applyVariantColors();

    this.mixer = new THREE.AnimationMixer(this.model);
    for (const clip of asset.animations) {
      const action = this.mixer.clipAction(clip, this.model);
      action.enabled = true;
      this.actions.set(clip.name, action);
    }
    this.play(CLIP.walk, 0);
  }

  /** Tints the fur and lights up the cybernetic parts per variant (Section 4.1 / Addendum A.2):
   *  CHAGY owns cyan, the Squirrel owns warm fur + violet/magenta cyber glow, so the two never
   *  read as the same silhouette, and each variant reads as visibly distinct on screen. */
  private applyVariantColors(): void {
    const tint = new THREE.Color(this.variant.tint);
    const glow = new THREE.Color(this.variant.glow);
    const hasGlow = this.variant.cyberLevel > 0;
    this.model.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const src = mesh.material as THREE.MeshStandardMaterial;
      const mat = src.clone();
      mat.color.copy(tint);
      // cybernetic parts are the model's metallic region (the baked metalnessMap's blue
      // channel already marks them, and covers only a small fraction of the UV space — the
      // rest is plain fur). A single-channel mask built from that texture confines the glow
      // to those pixels; without it, a flat emissiveIntensity (or reusing the raw RGB
      // metallicRoughness texture, whose R/G channels are not the mask) lights the whole mesh
      // evenly and washes out the base colour texture into a flat silhouette.
      const mask = src.metalnessMap ? metalnessToEmissiveMask(src.metalnessMap) : null;
      if (hasGlow && mask) {
        mat.emissive.copy(glow);
        mat.emissiveMap = mask;
        mat.emissiveIntensity = baseEmissiveIntensity(this.variant.cyberLevel);
      } else {
        mat.emissiveIntensity = 0;
      }
      mesh.material = mat;
      this.mats.push(mat);
      mesh.castShadow = true;
    });
  }

  private play(name: string, fade = 0.25): void {
    const next = this.actions.get(name);
    if (!next || next === this.current) return;
    next.reset().setEffectiveWeight(1).fadeIn(fade).play();
    this.current?.fadeOut(fade);
    this.current = next;
  }

  /**
   * Puts the squirrel in captive mode: the crouch clip is frozen part-way through so it sits
   * hunched, and a glowing energy cuff is clipped onto each wrist and ankle (the Mixamo
   * `LeftHand`/`RightHand`/`LeftFoot`/`RightFoot` bones). Pass `false` to clear it.
   */
  setCaptive(on: boolean): void {
    this.captive = on;
    if (!on) {
      this.removeCuffs();
      return;
    }
    const crouch = this.actions.get(CLIP.reboot);
    if (crouch) {
      this.play(CLIP.reboot, 0);
      crouch.time = crouch.getClip().duration * 0.6;
      crouch.paused = true;
      // The Mixamo clip steps backwards, with that travel baked into the hips, so freezing it
      // part-way leaves the body displaced from the root (and out of the cage). Apply the pose,
      // measure where the hips ended up, and shift the model so they sit over the root.
      this.mixer.update(0);
      this.root.updateWorldMatrix(true, true);
      let hips: THREE.Object3D | null = null;
      this.model.traverse((o) => { if (!hips && /Hips$/.test(o.name)) hips = o; });
      if (hips) {
        const off = this.root.worldToLocal((hips as THREE.Object3D).getWorldPosition(new THREE.Vector3()));
        this.model.position.x -= off.x;
        this.model.position.z -= off.z;
      }
    }
    this.buildCuffs();
  }

  /** 0..1 unbinding progress: drives how hard the squirrel strains and how bright the cuffs burn. */
  setCaptiveStrain(progress01: number): void {
    this.captiveStrain = clamp(progress01, 0, 1);
  }

  private buildCuffs(): void {
    if (this.cuffs.length) return;
    this.root.updateWorldMatrix(true, true);
    this.cuffGeo = new THREE.TorusGeometry(0.075, 0.022, 8, 18);
    this.cuffGeo.rotateX(Math.PI / 2); // ring axis along the bone's local Y (down the limb)
    const worldScale = new THREE.Vector3();
    this.model.traverse((bone) => {
      // GLTFLoader strips the ':' from Mixamo names, giving e.g. "mixamorigLeftHand"; the
      // end anchor keeps finger/toe bones (LeftHandIndex1, LeftToeBase) from matching
      if (!/(Left|Right)(Hand|Foot)$/.test(bone.name)) return;
      const mat = new THREE.MeshBasicMaterial({ color: 0xb24ae0, toneMapped: false, fog: false });
      const mesh = new THREE.Mesh(this.cuffGeo!, mat);
      // bones inherit the model's scale; cancel it so the cuff keeps a fixed world size
      bone.getWorldScale(worldScale);
      mesh.scale.setScalar(1 / Math.max(worldScale.x, 1e-4));
      mesh.frustumCulled = false;
      bone.add(mesh);
      this.cuffs.push({ mesh, mat });
    });
  }

  private removeCuffs(): void {
    for (const c of this.cuffs) {
      c.mesh.parent?.remove(c.mesh);
      c.mat.dispose();
    }
    this.cuffs = [];
    this.cuffGeo?.dispose();
    this.cuffGeo = null;
  }

  /** Releases the cuff meshes and materials. Call when the actor is discarded for good. */
  dispose(): void {
    this.removeCuffs();
  }

  setOpacity(v: number): void {
    for (const m of this.mats) {
      m.transparent = v < 1;
      m.opacity = v;
    }
  }

  /** `turn` (rad/s) banks the body into a turn; `speed` (m/s) leans it into a run. */
  place(x: number, z: number, heading: number, turn = 0, speed = 0): void {
    this.root.position.set(x, 0, z);
    this.root.rotation.order = 'YXZ';
    this.root.rotation.y = heading;
    this.lean += (clamp(speed / 6, 0, 1) * 0.12 - this.lean) * 0.2;
    this.bank += (clamp(-turn * 0.025, -0.14, 0.14) - this.bank) * 0.2;
  }

  /** Zap Drone shot: hold the combo clip long enough to read, restarting it on every shot. */
  strike(kind: 'zap' | 'melee' | 'hack'): void {
    const clip = kind === 'hack' ? CLIP.hack : CLIP.attack;
    const a = this.actions.get(clip);
    this.actionClip = clip;
    this.actionHold = kind === 'melee' ? 0.5 : kind === 'hack' ? 0.8 : 0.6;
    this.actionRate = kind === 'melee' ? 1.5 : 1.1;
    if (a) {
      if (this.current === a) a.reset().play();
      else this.play(clip, 0.08);
    }
  }

  /** Flash the fur white briefly on taking damage, same visual language as CHAGY's hit flash. */
  flashHit(): void {
    this.hitFlash = 1;
  }

  /**
   * Advances the mixer and picks a clip from the companion state, plus a small idle sway
   * (no dedicated idle clip exists in the GLB) and a slump/dim while rebooting.
   */
  update(dt: number, state: CompanionState, moving: boolean, speed = moving ? 5 : 0, engaged = false): void {
    if (!(dt > 0)) return;
    this.clock += dt;
    this.actionHold = Math.max(0, this.actionHold - dt);
    this.hitFlash = Math.max(0, this.hitFlash - dt * 4);

    if (this.captive) {
      // pose is held by the paused crouch action; the mixer still has to run to apply it
      // (the procedural fallback has no clips, so it holds the reboot slump instead)
      this.mixer.update(dt);
      if (this.poseRig) poseAlly(this.poseRig, { clock: this.clock, state: 'REBOOT', moving: false });
      const strain = this.captiveStrain;
      // straining against the cuffs: a small, fast tremor that grows with unbinding progress
      const tremor = Math.sin(this.clock * (9 + strain * 16)) * (0.006 + strain * 0.03);
      this.root.position.y = Math.sin(this.clock * 1.8) * 0.01;
      this.root.rotation.z = tremor;
      // cuffs pulse slowly, then burn white-hot and flicker as the cage nears release
      const pulse = 0.5 + 0.5 * Math.sin(this.clock * (3 + strain * 10));
      for (const c of this.cuffs) {
        c.mat.color.setRGB(0.7 + strain * 0.3, 0.29 + strain * 0.55, 0.88 + strain * 0.12).multiplyScalar(1.2 + pulse * (0.8 + strain * 1.6));
      }
      return;
    }

    const rebootTarget = state === 'REBOOT' ? 1 : 0;
    this.rebootBlend += (rebootTarget - this.rebootBlend) * damp(6, dt);

    if (this.poseRig) {
      // no clips (procedural fallback): pose the joints directly, then fall through to the
      // shared hit-flash update below
      this.root.position.y = poseAlly(this.poseRig, { clock: this.clock, state, moving });
    } else if (state === 'REBOOT') {
      this.play(CLIP.reboot);
      this.mixer.timeScale = 0; // hold the crouch pose rather than looping it while down
    } else if (this.actionHold > 0 && this.actionClip) {
      // an attack plays out (it used to show for one frame); MELEE is the Dash Slash, which
      // shares the combo clip with the zap at a faster rate
      this.mixer.timeScale = this.actionRate;
      this.play(this.actionClip, 0.08);
    } else if (state === 'HACK') {
      this.mixer.timeScale = 1;
      this.play(CLIP.hack);
    } else if (speed > 2.6) {
      // the stride matches the ground speed, so feet do not skate
      this.mixer.timeScale = clamp(speed / 5.2, 0.7, 1.6);
      this.play(CLIP.run, 0.22);
    } else if (speed > 0.35) {
      this.mixer.timeScale = clamp(speed / 1.5, 0.55, 1.7);
      this.play(CLIP.walk, 0.22);
    } else if (engaged) {
      // in a fight and standing: the guard step at a slow pace reads as ready, not idle
      this.mixer.timeScale = 0.4;
      this.play(CLIP.hack, 0.3);
    } else {
      this.mixer.timeScale = 0.12; // the walk clip, barely turning over: a calm idle sway
      this.play(CLIP.walk, 0.35);
    }
    this.mixer.update(dt);

    // idle breathing/tail-sway bob on top of the clip (root-level, so it never fights the
    // clip's own pelvis motion), and a slump while rebooting. The procedural fallback already
    // set its own root offset above.
    if (!this.poseRig) {
      this.bob = Math.sin(this.clock * 2.2) * 0.02 * (moving ? 0.3 : 1);
      this.root.position.y = -this.rebootBlend * 0.22 + this.bob * (1 - this.rebootBlend);
      this.root.rotation.z = this.rebootBlend * 0.18 * Math.sign(Math.sin(this.clock * 0.6) || 1) + this.bank * (1 - this.rebootBlend);
      this.root.rotation.x = this.lean * (1 - this.rebootBlend);
    }

    for (const m of this.mats) {
      const glowBoost = this.hitFlash * 1.6;
      m.emissiveIntensity = clamp(baseEmissiveIntensity(this.variant.cyberLevel) + glowBoost, 0, 3);
      if (this.hitFlash > 0) m.emissive.lerp(HIT_RED, this.hitFlash * 0.7);
    }
  }
}
