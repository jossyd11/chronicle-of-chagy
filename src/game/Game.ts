import type { LabHooks } from '../lab/types';
import { planBlobs, type BlobSource } from '../core/blobShadows';
import { BlobShadows } from '../render/blobShadows';
import { SAFE_MODE } from '../render/flags';
import { NavService } from './navigation';
import { NavSteer } from '../core/nav/navSteer';
import { populateColliders } from '../core/nav/navWorld';
import { applyLook, look } from '../render/cosmetics';
import { VISOR_CYAN } from '../render/visorBeam';
import { setAdBonusApi } from '../ui/ads/adBonus';
import { EconomyFeature } from './economy/EconomyFeature';
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Rng } from '../core/rng';
import { clamp, damp, distToSegment, lerp, lerpAngle, rayCircle, smoothstep, wrapAngle, type Vec2 } from '../core/math';
import { instability, insideAny, type Circle2 } from '../core/world';
import { ReplayBuffer, type Pose } from '../core/replayBuffer';
import { ECHO_DELAY, EchoEventLog, type EchoEvent } from '../core/echoEvents';
import { TimeDebt, type DebtStage } from '../core/timeDebt';
import { Arsenal, WEAPONS, WEAPON_ORDER, isUnlocked, type WeaponId } from '../core/weapons';
import { ECHO_DAMAGE_MULT, applyDamage, damageDealtMultiplier, damageTakenMultiplier, scoreMultiplier } from '../core/combat';
import type { EnemyKind } from '../core/waves';
import { CAMPUS, CITY_BOX, LANDMARK_COUNT, DOME, LAIR, START, REGION_NAMES, WORLD_HALF, generateLayout, inWorld, regionAt, regionWeights, type Layout, type Region } from '../core/map';
import { ColliderGrid } from '../core/colliders';
import { DAY_LENGTH, clockLabel, gradeAtPhase, mixGrade, nightness, phaseAt } from '../core/daynight';
import { sunState } from '../core/environment/sunState';
import { PAKO_ABILITIES, PakoAbilities, capAllyDamage, releaseDamage, type AbilityEvent } from '../core/allies/pakoAbilities';
import { SkyEnv } from '../render/light/skyEnv';
import { GRADES, type Grade } from '../core/grade';
import { ICE_TRACTION, MAX_SPEED, crash, newVehicle, stepVehicle, type VehicleState } from '../core/vehicle';
import { newPed, stepPed, type Alert, type Ped } from '../core/crowd';
import { TIER_KILLS, ThreatDirector, campSize, composeGroup, maxAlive, tierFor } from '../core/threat';
import { EXTENDED_MISSION_ORDER, MissionDirector, missionLine } from '../core/missions';
import { MissionRuntime } from './missions/MissionRuntime';
import type { MissionWorld } from './missions/world';
import { Weather } from '../core/weather';
import { GameRenderer } from '../render/GameRenderer';
import { Landmarks } from '../render/landmarks';
import { StormFx } from '../render/stormFx';
import { SPEED_OF_SOUND, StormController, tornadoPull, uproots, type StormState } from '../core/storm';
import { preloadEnemyGlbs, setEnemyLod } from '../render/enemyGlb';
import { GRASS_BASE_COUNT, QUALITY_TIERS, nextLowerQuality, nextQualityInCycle, type Quality } from '../render/qualityConfig';
import { Stage, type Env } from '../render/stage';
import { Buggy, Hoverbike, type RidableMesh } from '../render/buggy';
import { CrabVehicle } from '../render/crabVehicle';
import { CRAB_WEAPON, CrabGun, muzzleWorld } from '../core/crabWeapon';
import { Decals } from '../render/decals';
import { CrowdMesh } from '../render/crowd';
import { WeatherFx } from '../render/weather';
import { Gunship } from '../render/gunship';
import { Minimap } from '../ui/Minimap';
import { Fx } from '../render/fx';
import type { VfxId } from '../core/vfx/catalog';
import { VfxHub } from '../render/vfx/VfxPlayer';
import { loadEffekseer } from '../render/vfx/loader';
import { Character, RIDE_STRIKE_TIME, loadChagy } from '../render/chagy';
import { SquirrelActor, loadSquirrel } from '../render/SquirrelActor';
import { loadAllyAsset, loadAllyAssetWithin, type AllyAsset } from '../render/loadAlly';
import { PakoActor, STASIS_DOME_RADIUS, createPako } from '../render/ally/PakoActor';
import { PakoRide } from './allies/PakoRide';
import { StasisBubble } from '../core/rift/stasisBubble';
import { StasisShield } from '../core/allies/stasisShield';
import { THAW_DURATION, THAW_HOLD_SECONDS, THAW_JOIN_AT, thawLineAt } from '../core/allies/pakoThaw';
import { SQUIRREL_VARIANTS, type SquirrelVariantId } from '../core/squad/squirrelVariants';
import { ALLIES, hasMelee, hasRanged } from '../core/allies/allyDefinitions';
import { AirState, type LandingEvent } from '../core/movement/airMovement';
import { CinematicDirector, type Moment } from '../core/cinematics';
import { AllyMotion, planCombat, slotWorld, type MotionGoal, type MotionWorld, type Neighbour } from '../core/companion/allyMotion';
import { getTerrain, groundY, lineOfSight, moveOnTerrain, rayTerrain, standable, WALK } from '../core/terrain';
import { CAMERA, CameraRig, combatEngage, orbitOffset, screenToWorld, type CameraSide } from '../core/camera/cameraRig';
import { CAMERA_COLLISION, CameraBoom, clearDistance, type CameraWorld } from '../core/camera/cameraCollision';
import { SCENIC, ScenicFraming } from '../core/camera/scenicFraming';
import { DATA_SAVER, dataSaverOn, startTier } from '../core/platform/qualityDefaults';
import { readDeviceHints } from './deviceHints';
import type { CompanionState } from '../core/companion/companion';
import { SquadManager, type RosterMember } from '../core/squad/squadManager';
import { RiftCage } from '../core/rift/riftCage';
import { SpawnDirector, type Anchor } from '../core/rift/spawnDirector';
import { DissolveMaterialize, createWeaponMesh, type MaterializeEffect } from '../render/materialize';
import { buildWeapon, disposeWeapon, weaponMuzzle } from '../render/weaponModels';
import { VisorBeams, VisorLens } from '../render/visorBeam';
import { PowerUps, DropDirector, POWERUPS, SHIELD_HP, type PowerUpId } from '../core/powerups';
import { Flow } from '../core/flow';
import { buildOrb, ShieldBubble, type Orb } from '../render/powerupModels';
import { AudioEngine } from '../audio/AudioEngine';
import { Hud, type PowerChip, type SquadChip } from '../ui/Hud';
import { RiftVisual, setRiftEnv, setRiftQuality } from '../render/rift';
import { RIFT_PLACE, pickRiftSpot, riftSite, type RiftWorld } from '../core/rift/placement';
import { Wreckage } from '../render/wreckage';
import { buildPizzaSlice } from '../render/pizza';
import { SPIRE_RADIUS, type GlassSpire } from '../render/glass';
import { MAX_PUSH, type Pusher } from '../render/grass';
import { MAX_RIFT_FX, type HauntParams } from '../render/haunt';
import { markLate } from '../render/water/refraction';
import { SocialFeature } from './social/SocialFeature';
import { SocialUi } from './social/SocialUi';
import { scaledCount, type DailyChallenge, type EndCause, type RunSetup } from '../core/social';
import { FALLS_AUDIO, fallsMix, waterAt, waterLayout, type FallsMix, type Listener, type WaterLayout } from '../core/water';
import { distanceToFootprint, FOOTPRINTS } from '../core/vehicles/footprint';
import { SHOT, burnAlong, easeAim, shotSlope as solveSlope, traceShot, type ShotTrace, type ShotWorld } from '../core/combat/aimSolve';
import { exitSpot, moveVehicle, pushOutOfFootprint, separateVehicles, type VehicleWorld } from '../core/vehicles/vehicleCollision';
import { TouchControls } from '../ui/TouchControls';
import { Input } from './input';
import { Enemy, ENEMY_STATS, updateEnemy, type EnemyContext } from './enemies';
import type { ShellHooks } from './platformShell';
import type { AdHooks } from '../ui/ads/AdsController';
import type { StreamHooks } from '../core/kick/kickTypes';
import { ENEMY_NAMES, LOSE_TEXT, RADIO_LORE, REGION_BLURBS, STATION_NAMES, WHISPERS, WIN_TEXT, WIN_TEXT_SQUAD } from './lore';
import {
  BACKLASH_DAMAGE, DASH_COOLDOWN, DASH_DEBT, DASH_SPEED, DASH_TIME, ECHO_DASH_DEBT,
  ECHO_STRIKE_DAMAGE, ECHO_STRIKE_RADIUS, ECHO_STRIKE_WINDOW, MELEE_ANIM_TIME, MELEE_COOLDOWN, MELEE_DAMAGE,
  MELEE_HALF_ANGLE, MELEE_RANGE, POUND_DAMAGE, POUND_RADIUS, AIR_MELEE_DAMAGE_MULT, AIR_MELEE_RANGE_BONUS,
  RIDE_STRIKE_RANGE, RIDE_STRIKE_HALF_ANGLE, RIDE_STRIKE_SPEED_BONUS,
  PLAYER_MAX_HP, PLAYER_RADIUS, PLAYER_SPEED,
  PUNCH_RANGE, PUNCH_HALF_ANGLE, PUNCH_DAMAGE, PUNCH_COOLDOWN, PUNCH_ANIM_TIME,
  BOOST_HOP_TIME, BOOST_HOP_HEIGHT, BOOST_HOP_SPEED, BOOST_HOP_COOLDOWN, BOOST_HOP_DEBT,
  VISOR_CHARGE_TIME, VISOR_MIN_DAMAGE, VISOR_MAX_DAMAGE, VISOR_RANGE, VISOR_COOLDOWN, VISOR_DEBT,
} from './constants';
import { persist } from './persist';
import { HOST } from './hostPlatform';

const PIZZAS_PER_RUN = 6;
/** How much longer than CHAGY the loading screen waits for the ally models before using their placeholders (ms). */
const ALLY_WAIT_MS = 15_000;
/** Longest it waits for the enemy meshes; they keep loading in the background after this (ms). */
const ENEMY_WAIT_MS = 8_000;
/** How far CHAGY's seated pelvis hangs below his root, so the root height that puts him on the cushion is seat - this. */
let BUGGY_SEAT_DROP = 0.5;
const ENEMY_RADIUS = Object.fromEntries(Object.entries(ENEMY_STATS).map(([k, v]) => [k, v.radius])) as Record<EnemyKind, number>;
/** Heavy kinds shrug off knockback and fall slowly. */
const isHeavy = (k: EnemyKind): boolean => k === 'brute' || k === 'maru' || k === 'colossus';
const CAMERA_BASE = { oy: 12.5, oz: 18.5 };
/** Scratch vectors for the rift distortion's screen ellipses (pushHaunt). */
const HAUNT_RIGHT = new THREE.Vector3();
const HAUNT_UP = new THREE.Vector3();
const HAUNT_FWD = new THREE.Vector3();
const HAUNT_C = new THREE.Vector3();
/** Where the title screen's cinematic camera looks: a quiet stretch of savanna under the Dome. */
const TITLE = { x: 26, z: -2 };

/** The nearest spot to `TITLE` with nothing solid within 11 m, so the title shot is not blocked by a pillar. */
function findTitleSpot(grid: ColliderGrid): void {
  for (let r = 0; r < 60; r += 3) {
    for (let a = 0; a < 12; a++) {
      const x = 30 + Math.cos((a / 12) * Math.PI * 2) * r;
      const z = 8 + Math.sin((a / 12) * Math.PI * 2) * r;
      let clear = true;
      for (let k = 0; k < 10 && clear; k++) clear = !grid.blocked(x + Math.cos(k * 0.628) * 11, z + Math.sin(k * 0.628) * 11, 1.5);
      if (clear && !grid.blocked(x, z, 4)) { TITLE.x = x; TITLE.z = z; return; }
    }
  }
}

type Phase = 'title' | 'playing' | 'paused' | 'ended';

interface Bullet {
  mesh: THREE.Mesh;
  x: number;
  /** World height, and its rate of change (shots fly in 3D over the terrain). */
  y: number;
  vy: number;
  /** Height the shot was fired from, for the high-ground bonus. */
  oy: number;
  z: number;
  vx: number;
  vz: number;
  life: number;
  dmg: number;
  pierce: number;
  hit: Set<Enemy>;
  echo: boolean;
  hostile: boolean;
  debt: number;
  r: number;
  /** Rift Seeker only: steers gently toward the nearest live enemy each tick. */
  homing?: boolean;
  /** CHAGY's weapon that fired it (unset for enemy and vehicle shots). */
  weapon?: WeaponId;
  /** An enemy shot at a taunting ally (its roster id) instead of CHAGY. */
  atAlly?: string;
}

interface Pickup {
  obj: THREE.Object3D;
  kind: 'shard' | 'heal' | 'power';
  power?: PowerUpId;
  orb?: Orb;
  x: number;
  z: number;
  life: number;
  age: number;
}

interface Ending {
  win: boolean;
  t: number;
  cause: EndCause;
}

interface VehicleEnt {
  st: VehicleState;
  mesh: RidableMesh;
  kind: 'buggy' | 'hoverbike' | 'crab';
  /** Only the crab carries guns of its own. */
  gun?: CrabGun;
  occupied: boolean;
  skidT: number;
  home: { x: number; z: number; heading: number };
}

interface CacheEnt {
  x: number;
  z: number;
  rarity: 0 | 1 | 2;
  obj: THREE.Group;
  beam: THREE.MeshBasicMaterial;
  respawn: number;
}

interface CampEnt {
  x: number;
  z: number;
  region: Region;
  cool: number;
  garrison: Enemy[];
}

/** A Rift Cage placed in the world: the pure state machine plus everything the render layer
 *  needs to draw bars/shield/ring and know when to free the squirrel inside. */
/** The title screen's looping rescue-and-fight vignette: one cage, the squirrel it frees (once
 *  freed), and the scrapper puppets it fights alongside CHAGY. Separate from the real
 *  `CageEnt`/`SquadManager`/`enemies` machinery, which all depend on a live player — this runs
 *  purely on a script clock while `phase === 'title'`. */
interface TitleScene {
  t: number;
  cage: RiftCage;
  mesh: { obj: THREE.Group; bars: THREE.Mesh[]; shield: THREE.Mesh; shieldMat: THREE.MeshBasicMaterial; ring: THREE.Mesh; ringMat: THREE.MeshBasicMaterial };
  squirrel: SquirrelActor | null;
  /** The cuffed squirrel inside the cage until the scripted unbind frees it. */
  captive: SquirrelActor;
  freedThisCycle: boolean;
  enemiesOut: boolean;
  enemies: Enemy[];
  nextStrike: number;
}

interface CageEnt {
  anchorId: string;
  variantId: SquirrelVariantId;
  cage: RiftCage;
  x: number;
  z: number;
  obj: THREE.Group;
  bars: THREE.Mesh[];
  shield: THREE.Mesh;
  shieldMat: THREE.MeshBasicMaterial;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  /** The squirrel locked inside, cuffed and crouched until the cage is unbound. */
  captive: SquirrelActor;
}

/** PAKO's stasis bubble and the thaw that follows it (story bible, Chapter 7). */
interface PakoEnt {
  bubble: StasisBubble;
  x: number;
  z: number;
  obj: THREE.Group;
  mats: THREE.Material[];
  shards: THREE.InstancedMesh;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  actor: PakoActor;
  /** Seconds since the bubble broke; null while PAKO is still frozen. */
  thawT: number | null;
  /** Set once PAKO has joined the squad. */
  rosterId: string | null;
  /** A recapture bubble: short thaw, no story dialogue. */
  quick: boolean;
}

/** Where PAKO is frozen: the Yawa Zone, on the city's southern edge facing the dome. Validated
 *  against the collider grid at spawn time, like the Rift Cage anchors. */
const PAKO_BUBBLE_SPOT = { x: 0, z: -61 };
/** A downed ally with at least this many robots within this many metres is recaptured. */
const RECAPTURE_RADIUS = 6;
const RECAPTURE_MIN_ENEMIES = 2;
/** Where the light band sits on the goggles of the CHAGY model, relative to the head mount
 *  (metres; tuned against close-up renders of the model). */
const VISOR_LENS_OFFSET = { x: 0, y: 0.08, z: -0.03 };
/** How close CHAGY must stand to thaw the bubble. */
const PAKO_THAW_REACH = 3.8;

/** Hand-authored Rift Cage spots (Addendum A.4: never raycast at runtime), one per region so
 *  cages are spread across the map. Validated against the collider grid at spawn time, not
 *  just trusted blindly, since the generated layout can place a building near any fixed point. */
const RIFT_CAGE_ANCHORS: Anchor[] = [
  { id: 'dome-east', x: 14, y: 0, z: -22 },
  { id: 'dome-west', x: -14, y: 0, z: -22 },
  { id: 'savanna-east', x: 50, z: 20, y: 0 },
  { id: 'savanna-west', x: -40, z: 20, y: 0 },
  { id: 'coast', x: 104, z: 8, y: 0 },
  { id: 'mesa', x: -92, z: -4, y: 0 },
];

const STORE = {
  get(key: string, fallback: string): string {
    return persist.getItem(`chagy.${key}`) ?? fallback;
  },
  set(key: string, value: string): void {
    persist.setItem(`chagy.${key}`, value);
  },
};

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

/** `ctxAlly` value while an enemy is heading for a contract's point rather than for CHAGY or an ally. */
const MISSION_TARGET = '__mission';

export class Game {
  /**
   * Loads what the title screen needs, then builds the world. Only CHAGY's model is required:
   * allies fall back to their procedural placeholder if they are still downloading
   * `ALLY_WAIT_MS` after CHAGY has arrived, and the enemy meshes keep loading in the background after `ENEMY_WAIT_MS`
   * (spawns use the procedural stand-in until they arrive), so a slow connection cannot hold
   * the loading screen forever. `onStage` reports when the downloads are done and the
   * (synchronous) world build is about to start.
   */
  static async create(canvas: HTMLCanvasElement, onStage?: (stage: 'building') => Promise<void> | void): Promise<Game> {
    // load the GLB enemies for the tier this device will most likely pick, so the first spawn is already textured
    const hints = readDeviceHints();
    const stored = startTier(STORE.get('quality', ''), hints, dataSaverOn(STORE.get('datasaver', ''), hints));
    const enemies = Promise.race([preloadEnemyGlbs(QUALITY_TIERS[stored].modelLod), new Promise<void>((r) => setTimeout(r, ENEMY_WAIT_MS))]);
    // the allies (2 MB together) download alongside CHAGY (3.8 MB, required). A fixed timer would
    // give up on them on a slow connection while CHAGY is still arriving and leave the
    // placeholders in for the whole session, so their clock starts once CHAGY is in
    const chagy = loadChagy();
    const ally = (id: 'squirrel' | 'pako') => {
      void loadAllyAsset(id); // start now (cached), only the waiting is deferred
      return chagy.then(() => loadAllyAssetWithin(id, ALLY_WAIT_MS));
    };
    const [gltf, squirrelGltf, pakoAsset] = await Promise.all([chagy, ally('squirrel'), ally('pako'), enemies]);
    await onStage?.('building');
    return new Game(canvas, gltf, squirrelGltf, pakoAsset);
  }

  // ---- systems ----
  private readonly gr: GameRenderer;
  /** The sky as image-based light for standard materials (off on the low tier). */
  private readonly skyEnv: SkyEnv;
  private readonly stage: Stage;
  private readonly fx = new Fx();
  /** Effects behind one interface: built-in cues everywhere, authored Effekseer effects on high and medium (render/vfx). */
  private readonly vfx = new VfxHub({
    fx: this.fx,
    light: (req) => this.gr.lights.request(req),
    onBackend: (pass) => this.gr.setVfxPass(pass),
    loadBackend: (instances) => loadEffekseer(this.gr.renderer, this.gr.camera, instances),
    groundY: (x, z) => groundY(x, z),
  }, SAFE_MODE);
  private readonly input = new Input();
  private readonly touch = new TouchControls(this.input);
  private readonly hud = new Hud();
  private readonly audio = new AudioEngine();
  private readonly materializer: MaterializeEffect = new DissolveMaterialize();
  private readonly rng = new Rng(Date.now() & 0xffffffff);

  // ---- world ----
  private readonly layout: Layout = generateLayout();
  private readonly grid = new ColliderGrid();
  /** Pathfinding for hunting walkers and the squad: grid first, navigation mesh when it arrives. */
  private readonly navSvc = new NavService(this.grid);
  /** Economy E1: shards, rank, the shop, ad bonuses. Neutral with `?economy=0`. */
  private readonly economy = new EconomyFeature({
    now: () => Date.now(),
    applyLook: (equipped, preview) => applyLook(equipped, preview),
    burst: (shards, rankUp) => this.rewardBurst(shards, rankUp),
    studio: (on) => this.setStudio(on),
  });
  private studioOn = false;
  private studioYaw = 0.5;
  private studioBeam = 0;
  private studioReturn: 'title' | 'ended' = 'title';
  private studioSavedClock = 0;
  private rewardLight = 0;
  private debugNavOff = false;
  /** The world-side half of the navigation contracts (hold the line, escort, tracker hunt, patrol breaker). */
  private readonly missionRt = new MissionRuntime();
  private missionWorldObj: MissionWorld | null = null;
  private missionRegion: Region = 'savanna';
  private missionNavCap = false;
  private missionVfxCap = false;
  private missionCageCap = false;
  private readonly landmarks = new Landmarks(this.layout.landmarks);
  private readonly wreck = new Wreckage();
  private readonly decals = new Decals();
  private readonly crowd = new CrowdMesh(64);
  private readonly weatherFx = new WeatherFx();
  private readonly weather = new Weather();
  /** The storm front, lightning and tornado. Seeded per run; `__chagy.stormSeed(n)` restarts it with a chosen seed. */
  private storm = new StormController((Date.now() ^ 0x5f3759df) >>> 0);
  private readonly stormFx = new StormFx();
  private thunderQueue: { at: number; distance: number }[] = [];
  private tornadoTick = 0;
  private tornadoRumble = 0;
  private flashReduced = STORE.get('flash', '') === 'reduced' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly gunship = new Gunship();
  private readonly minimap: Minimap;
  private readonly director2: ThreatDirector;
  private readonly missions: MissionDirector;
  private vehicles: VehicleEnt[] = [];
  private crabShots = 0;
  private driving: VehicleEnt | null = null;
  private caches: CacheEnt[] = [];
  private camps: CampEnt[] = [];
  private peds: Ped[] = [];
  private alerts: Alert[] = [];
  private region: Region = 'campus';
  private dayClock = 0;
  private tier = 0;
  private camZoom = 1;
  /** The follow camera's shoulder side, smoothed orbit, zoom and impulses (core/camera/cameraRig.ts). */
  private readonly cam = new CameraRig();
  /** Where CHAGY is really aiming while riding (p.aim is reset to the heading each frame). */
  private rideAim = 0;
  /** 0..1 eased: how tightly the camera is framing a fight right now. */
  private engage = 0;
  /** Seated melee: seconds until the swing connects (negative when none is pending), and its side. */
  private rideHitIn = -1;
  private rideHitSide: 1 | -1 = 1;
  private muzzleT = 0;
  /** Where the last shot's flash light sits (the weapon's real tip), when the model was in hand. Visual only: shots still start where they always did. */
  private readonly muzzleAt = new THREE.Vector3();
  private muzzleAtOk = false;
  private readonly tipTmp = new THREE.Vector3();
  private weaponsWarm = false;
  /** Kept alive on purpose: three.js drops a program nothing uses, so disposing this would undo the warm-up. Four small materials. */
  private weaponWarmProbe: THREE.Group | null = null;
  private readonly muzzle = new THREE.PointLight(0xffffff, 0, 12, 1.8);
  /** Soft decals under characters: blobs on low, contact shadows on medium, none on high. */
  private readonly blobShadows = new BlobShadows();
  private readonly blobSources: BlobSource[] = [];
  private readonly labBlobs: BlobSource[] = [];
  private scrubCd = 0;
  private scrubT = 0;
  private domeCd = 0;
  private station = 0;
  private radioLine = 0;
  private radioT = 0;
  private bossState: 'sleeping' | 'alive' | 'down' = 'sleeping';
  private bossRearm = 0;
  private bossHint = 0;
  private gunshipT = -1;
  private gunshipCd = 0;
  private gunshipFrom = new THREE.Vector3();
  private gunshipTo = new THREE.Vector3();
  private strikes: { x: number; z: number; t: number }[] = [];
  private nearVehicle: VehicleEnt | null = null;
  /** Real (unscaled) seconds of the current frame, for input-rate things like camera turn keys. */
  private lastRaw = 0;
  /** PAKO taking a free buggy or hoverbike and riding beside CHAGY (src/game/allies/PakoRide.ts). */
  private readonly pakoRide = new PakoRide({
    vehicles: () => this.vehicles,
    driving: () => this.driving,
    leaderOnFoot: () => ({ x: this.p.x, z: this.p.z, vx: this.p.vx, vz: this.p.vz, heading: this.p.aim }),
    roll: () => this.rng.next(),
    resolve: (o, r) => { this.grid.resolve(o, r); },
    fence: (st, x0, z0) => this.fence(st, x0, z0, WALK.vehicleMaxSlope),
    move: (st, kind, x0, z0) => moveVehicle(st, kind, x0, z0, this.vehicleWorld),
    tilt: (o, h, dt) => this.tiltToTerrain(o, h, dt),
    traction: (x, z) => 1 - (1 - ICE_TRACTION) * smoothstep(0.15, 0.7, regionWeights(x, z).winter),
    worldHalf: WORLD_HALF,
    clock: () => this.clock,
    skid: (st, sliding, mark) => {
      const fx = Math.sin(st.heading);
      const fz = Math.cos(st.heading);
      const sp = Math.hypot(st.vx, st.vz);
      if (mark) {
        const rot = -Math.atan2(st.vx, st.vz);
        for (const sd of [-1, 1]) this.decals.add('skid', st.x - fx * 1.1 + fz * 0.95 * sd, st.z - fz * 1.1 - fx * 0.95 * sd, rot, 0.9 + sp * 0.03);
      }
      if (sliding) this.fx.mote(st.x - fx * 1.3 + (this.rng.next() - 0.5) * 1.6, 0.25 + this.rng.next() * 0.5, st.z - fz * 1.3 + (this.rng.next() - 0.5) * 1.6, 0x8c7f70, 0.5 + this.rng.next() * 0.3, 0.9);
      if (st.boost > 0) this.fx.mote(st.x - fx * 1.7, 0.45, st.z - fz * 1.7, 0xffc857, 0.32, 0.45);
    },
    puff: (x, z) => this.fx.burst(x, 0.6, z, 0xffc857, 8, 3, 0.3, 0.12),
  });
  /** What vehicle movement sees of the world: colliders, drivable slope, the ground, the edge. */
  private readonly vehicleWorld: VehicleWorld = {
    resolve: (o, r) => this.grid.resolve(o, r),
    fence: (o, x0, z0) => this.fence(o, x0, z0, WALK.vehicleMaxSlope),
    ground: (x, z) => groundY(x, z),
    worldHalf: WORLD_HALF,
  };
  /** The crosshair's "shot would stop short" hint, refreshed every few frames. */
  private aimBlocked = false;
  private aimBlockedTick = 0;
  /** `shotWorld` without the spires (the crosshair hint), built once. */
  private shotWorldNoSpires: Pick<ShotWorld, 'prop' | 'terrain'> | null = null;
  /** Vehicle positions before the contact pass (x, z pairs), reused every frame. */
  private readonly vehiclePrev: number[] = [];
  /** The Mesa's stream and plunge pool, for safe exit spots (built on first use). */
  private waterMap: WaterLayout | null = null;
  /** PAKO's abilities (Taunt Fire, Last Present, Absorb and Release, the kick), per roster id. */
  private readonly pakoAbilities = new Map<string, PakoAbilities>();
  /** Enemies taunted by PAKO: until when, and by whom. */
  private readonly taunted = new Map<Enemy, { until: number; by: string }>();
  /** While an enemy thinks, the ally it has been taunted onto (its roster id), else null. */
  private ctxAlly: string | null = null;
  private readonly ctxAllyPos = { x: 0, z: 0 };
  private nearCage: CageEnt | null = null;
  private driftHold = 0;
  private ramCd = new Map<Enemy, number>();
  private debugTimeLock = false;
  private debugWeather: { rain: number; dust: number; wet: number } | null = null;
  private gunshipStrikes = 0;
  private gunshipDropped = false;
  private cine = 0;
  private riftT = 0;
  private readonly headlight = new THREE.PointLight(0xfff0cc, 0, 22, 1.5);
  private readonly env: Env = { night: 0, wet: 0, rain: 0, dust: 0, alarm: 0, winter: 0, snow: 0, storm: 0, settled: 0, flash: 0 };
  private rifts: RiftVisual[] = [];
  /** What rift placement sees of the world (core/rift/placement.ts). */
  private readonly riftWorld: RiftWorld = {
    ground: (x, z) => groundY(x, z),
    blocked: (x, z, r) => this.grid.blocked(x, z, r),
    water: (x, z) => !!waterAt((this.waterMap ??= waterLayout(getTerrain())), getTerrain(), x, z),
    dome: (x, z) => regionAt(x, z) === 'dome',
    inWorld: (x, z, m) => inWorld(x, z, m),
  };
  /** One light shared by every rift (high only): on the nearest open one, dark when none is. */
  private readonly riftLight = new THREE.PointLight(0x8fd8ff, 0, 16, 2);
  /** Rifts whose collapse has already played. */
  private readonly riftsCollapsed = new WeakSet<RiftVisual>();
  private riftZones: Circle2[] = [];
  private riftIn = 0;
  private domeUses = 0;
  private inst = 0;
  private dimT = 0;
  private finisherT = 0;
  private kickX = 0;
  private kickZ = 0;
  private pizzas: { obj: THREE.Group; x: number; z: number; got: boolean }[] = [];
  private pizzaFound = 0;
  private readonly handPos = new THREE.Vector3();
  private readonly tmpV = new THREE.Vector3();
  private readonly listener: Listener = { x: 0, y: 0, z: 0, rightX: 1, rightZ: 0 };
  private readonly fallsMixOut: FallsMix = { gain: 0, pan: 0, lowpass: 0 };
  private readonly hauntParams: HauntParams = {
    time: 0, debt: 0, glitch: 0, backlash: 0, hurt: 0, dilate: 0, tint: new THREE.Color(1, 1, 1), sat: 1, dim: 0, pulse: 0,
    sunUv: new THREE.Vector2(0.5, 0.9), sunVisible: false, sunColor: new THREE.Color(1, 0.75, 0.4), god: 1, aspect: 1.7, riftDesat: 0,
  };

  // ---- power-ups ----
  private readonly powers = new PowerUps();
  private readonly flow = new Flow();
  private readonly director = new DropDirector(this.rng);
  private readonly shieldFx = new ShieldBubble();
  private shield = 0;
  private echoAlpha = 0;
  private phased = false;
  private dilateFx = 0;
  private dashCdMax = DASH_COOLDOWN;

  // ---- characters ----
  private readonly chagy: Character;
  private readonly echo: Character;
  private readonly ghost: Character;
  // ---- squirrel debug harness (visual verification only; real squad wiring comes later) ----
  private debugSquirrels: { actor: SquirrelActor; state: CompanionState; moving: boolean }[] = [];
  private debugPakos: { actor: PakoActor; state: CompanionState; moving: boolean }[] = [];

  // ---- Hedonistic Squirrel arc: rift cages + squad (see docs/blueprint-squirrel-arc.md) ----
  private readonly squad = new SquadManager('high');
  private readonly squadActors = new Map<string, SquirrelActor | PakoActor>();
  /** PAKO frozen in his stasis bubble, then thawing; null once the thaw sequence is over. */
  private pako: PakoEnt | null = null;
  /** True while CHAGY stands close enough to the bubble to thaw it. */
  private nearPako = false;
  /** Stasis Shield per PAKO roster member. */
  private readonly pakoShields = new Map<string, StasisShield>();
  /** Last known world position per roster member, used to derive heading/moving for the actor
   *  since `Companion` only outputs a position, not a velocity. */
  /** Each squad member's moving body (see core/companion/allyMotion.ts). */
  private readonly squadMotion = new Map<string, AllyMotion>();
  /** Seconds each member has been cut off from CHAGY (a cliff between them), for the rift step. */
  private readonly allyApart = new Map<string, number>();
  /** Dash Slash blows waiting to land. */
  private readonly allyStrikes: { rosterId: string; target: Enemy; dmg: number; t: number }[] = [];
  /** Smoothed direction the squad lines up on (CHAGY's travel, not his aim). */
  private squadHeading = Math.PI;
  /** Recaptured cages placed so far (for their ids). */
  private recaptures = 0;
  /** Per-enemy cooldown (a sim-time deadline) before that enemy may land another proximity
   *  strike against an engaged Squirrel, so a crowd cannot shred one every frame. */
  private readonly squirrelStrikeCd = new Map<Enemy, number>();
  /** Rebuilt for every run in `applyRunSetup` (it used to carry its spawn count into the next run). */
  private spawnDirector = Game.cageDirector(1337, 5, 2);
  /** Social S1 (Daily Challenge, Run Summary, Share Card, Deep Link). Neutral when its flag is off. */
  private readonly social = new SocialFeature();
  private cages: CageEnt[] = [];
  private freedCount = 0;
  private readonly hackCd = { t: 0 };
  private readonly hand = new THREE.Group();
  private readonly visorMount = new THREE.Group();
  private held: THREE.Group | null = null;
  /** Light on CHAGY's own goggles: dark at rest, glowing cyan while the visor charges or fires.
   *  Every visor beam starts from its origin, so the shots come out of his eyes. */
  private readonly visorLens = new VisorLens();
  /** The visor beams themselves (weapon 4's stream and the charged `V` blast). */
  private readonly visorBeams = new VisorBeams();
  private readonly eyeTmp = new THREE.Vector3();
  private readonly beamA = new THREE.Vector3();
  private readonly beamB = new THREE.Vector3();


  // ---- sim state ----
  phase: Phase = 'title';
  /** One ad revive per run (ui/ads/AdsController.ts); reset when a run starts. */
  private revivedThisRun = false;
  /** The run on the end screen was a Daily Challenge (the social run is already closed by then). */
  private endedDaily = false;
  private time = 0;
  private clock = 0;
  private last = performance.now();
  private readonly debt = new TimeDebt();
  private readonly arsenal = new Arsenal();
  private readonly replay = new ReplayBuffer();
  private readonly echoLog = new EchoEventLog(ECHO_DELAY);
  private readonly p = {
    x: 0, z: 0, vx: 0, vz: 0, kx: 0, kz: 0, aim: 0, hp: PLAYER_MAX_HP,
    dashT: 0, dashCd: 0, dashX: 0, dashZ: 1, stun: 0, invuln: 0, dead: false,
    meleeCd: 0, meleeT: 0,
    punchCd: 0,
    hopT: 0, hopCd: 0, hopX: 0, hopZ: 1,
    visorCd: 0, visorCharge: 0, visorCharging: false,
  };
  /** CHAGY's height, jump and levitation (see core/movement/airMovement.ts). */
  private readonly air = new AirState();
  private levFxT = 0;
  private enemies: Enemy[] = [];
  private corpses: { e: Enemy; t: number; dur: number }[] = [];
  private bullets: Bullet[] = [];
  private bulletPool: THREE.Mesh[] = [];
  private pickups: Pickup[] = [];
  private stats = { score: 0, kills: 0, echoKills: 0, echoStrikes: 0, shots: 0, echoShots: 0, started: 0, powerups: 0, phases: 0, reflected: 0, shattered: 0, pizzas: 0, caches: 0, scrubs: 0, maruDown: false, rammed: 0, squirrelKills: 0 };
  // a stored value that is not a sane finite score (hand-edited, Infinity) reads as no best yet
  private best = ((v: number) => (Number.isFinite(v) && v > 0 ? Math.min(Math.floor(v), 1e9) : 0))(Number(STORE.get('best', '0')));
  private ending: Ending | null = null;
  private get wavesCleared(): number {
    return this.tier;
  }
  private strikeT = 0;
  private strikeHit = new Set<Enemy>();
  private lastEchoPing = 0;
  private lastHitSound = 0;

  // ---- feel ----
  private shakeAmt = 0;
  private hitstop = 0;
  private slowT = 0;
  private backlashFx = 0;
  private hurtFx = 0;
  private glitchSpike = 0;
  private displayDebt = 0;
  private whisperT = 8;
  private lastStage: DebtStage = 0;
  private readonly camTarget = new THREE.Vector3();
  private readonly raycaster = new THREE.Raycaster();
  /** Where shots aim, eased so the shot height does not jump (see `aimFromCursor`). */
  private readonly aimPoint = new THREE.Vector3();
  /** The cursor's raw world point this frame: CHAGY turns to face it at once. */
  private readonly aimRaw = new THREE.Vector3();
  private readonly crosshair = $('crosshair');
  private titleScene: TitleScene | null = null;
  private debugCloseup = false;
  /** Debug-only fixed camera (position then look-at), for framing terrain in screenshots. */
  private debugCam: [number, number, number, number, number, number] | null = null;
  /** Enemy positions before this tick's AI step, for the terrain fence. */
  private readonly enemyPrev: number[] = [];
  /** The camera's smoothed ground height, so it rides up the mountains without bobbing. */
  private camGround = 0;
  /** The camera boom: cranes and shortens round big blockers (core/camera/cameraCollision.ts). */
  private readonly boom = new CameraBoom();
  /** The waterfall shot (core/camera/scenicFraming.ts), its settings switch, and whether a rift's
   *  distortion sits over the middle of the screen (the shot pauses then). */
  private readonly scenic = new ScenicFraming();
  private scenicOn = STORE.get('scenic', 'on') !== 'off';
  /** Data saver (saved): low tier, smaller pixel ratio cap, fewer particles. */
  private dataSaver = false;
  private riftAtCentre = false;
  /** What the boom sees: buildings, landmarks and the ground (trees and props are ignored). */
  private readonly cameraWorld: CameraWorld = {
    prop: (ox, oy, oz, dx, dz, slope, maxLen) => this.grid.rayHit3d(ox, oy, oz, dx, dz, slope, maxLen, CAMERA_COLLISION.minBlockerRadius),
    ground: (x, z) => groundY(x, z),
  };
  /** 0..1 vista pull-back from standing high above the land around (K3). */
  private vista = 0;
  /** Sniper scope held this frame, and its eased blend for the camera. */
  private scoped = false;
  private scopeT = 0;
  /** Decides the terrain's cinematic moments (summit, long shot, dive, splash). */
  private readonly moments = new CinematicDirector();
  private wasGliding = false;
  private readonly letterboxEl = document.getElementById('letterbox');
  /** Orbit angle of the debug close-up camera (0.52 is the original three-quarter view). */
  private debugCloseupYaw = 0.52;
  /** True when the OS asks for reduced motion: camera shake is disabled (requirement G7). */
  private reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private fpsT = 0;
  private fpsN = 0;
  private fpsChecks = 0;
  private readonly shardGeo = new THREE.OctahedronGeometry(0.32, 0);
  private readonly healGeo = new THREE.IcosahedronGeometry(0.3, 0);
  private readonly bulletGeo = new THREE.BoxGeometry(0.14, 0.14, 0.8);
  private readonly bulletMats = new Map<string, THREE.MeshBasicMaterial>();

  private constructor(canvas: HTMLCanvasElement, gltf: GLTF, private readonly squirrelGltf: AllyAsset, private readonly pakoAsset: AllyAsset) {
    this.gr = new GameRenderer(canvas);
    this.stage = new Stage(this.gr.scene, this.layout);
    this.skyEnv = new SkyEnv(this.gr.renderer, this.gr.scene);
    this.director2 = new ThreatDirector(this.rng);
    this.missions = new MissionDirector(this.rng);
    this.minimap = new Minimap(this.layout);
    this.gr.scene.add(this.fx.group);
    // rain, dust and snow draw after the water so the refracting pool never covers them
    for (const o of [this.weatherFx.rain, this.weatherFx.dust, this.weatherFx.snow]) markLate(o);
    this.gr.scene.add(this.decals.mesh, this.crowd.mesh, this.weatherFx.rain, this.weatherFx.dust, this.weatherFx.snow, this.stormFx.group, this.gunship.group, this.blobShadows.mesh);
    this.buildWorldEntities();
    findTitleSpot(this.grid);
    this.gr.scene.add(this.shieldFx.mesh);
    this.gr.scene.add(this.visorBeams.group);
    this.gr.scene.add(this.wreck.mesh);
    this.rebuildWalls();

    this.chagy = new Character(gltf, 'player');
    this.echo = new Character(gltf, 'echo');
    this.ghost = new Character(gltf, 'ghost');
    this.echo.setOpacity(0.5);
    this.ghost.setOpacity(0);
    // hand-held weapons parent to the real wrist bone, so they inherit the arm's actual aim,
    // recoil, draw and flinch animation instead of sitting at a fixed offset. The visor laser
    // is head-mounted by design, so it gets its own anchor on the head/neck bone.
    this.mountWeaponHand(this.chagy);
    this.gr.scene.add(this.chagy.root, this.echo.root, this.ghost.root);

    // phones and weak devices start on low, others on medium; a saved choice always wins
    // (core/platform/qualityDefaults.ts)
    const hints = readDeviceHints();
    this.dataSaver = dataSaverOn(STORE.get('datasaver', ''), hints);
    this.applyQuality(startTier(STORE.get('quality', ''), hints, this.dataSaver));
    this.audio.muted = STORE.get('muted', '0') === '1';
    this.refreshToggleLabels();

    this.stage.water.setReducedMotion(this.reducedMotion);
    window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', (e) => { this.reducedMotion = e.matches; this.stage.water.setReducedMotion(e.matches); });
    window.addEventListener('resize', () => this.onResize());
    window.addEventListener('chagy:resize', () => this.fx.setCameraScale(window.innerHeight * this.gr.renderer.getPixelRatio(), this.gr.camera.fov));
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.phase === 'playing') this.pause(); });
    window.addEventListener('blur', () => { if (this.phase === 'playing') this.pause(); });

    window.addEventListener('orientationchange', () => window.setTimeout(() => this.onResize(), 250));
    window.addEventListener('chagy:touchmode', () => { this.setPlayUi(this.phase === 'playing'); this.refreshTouchTitle(); });
    $('btn-fullscreen').addEventListener('click', () => this.toggleFullscreen());
    this.refreshTouchTitle();

    $('btn-start').addEventListener('click', () => this.startRun());
    $('btn-again').addEventListener('click', () => this.startRun(this.social.againChallenge()));
    // restart the same challenge, even if the date has rolled over since it began
    $('btn-restart').addEventListener('click', () => this.startRun(this.social.daily));
    $('btn-resume').addEventListener('click', () => this.resume());
    $('btn-endrun').addEventListener('click', () => {
      if (this.phase !== 'paused') return;
      this.phase = 'playing';
      document.body.classList.add('playing');
      $('pause').hidden = true;
      this.finish(true, 'retire');
    });
    for (const id of ['btn-quality', 'btn-quality2']) $(id).addEventListener('click', () => this.chooseQuality(nextQualityInCycle(this.gr.quality)));
    for (const id of ['btn-datasaver', 'btn-datasaver2']) $(id).addEventListener('click', () => this.setDataSaver(!this.dataSaver));
    if (this.social.enabled) this.social.attachUi(new SocialUi(this.social, { play: (c) => this.startRun(c) }));
    // the shop and its screens load after start-up (their own chunk), so the first paint does not wait for them
    if (this.economy.enabled) void import('../ui/economy/EconomyUi').then((m) => this.economy.attach(new m.EconomyUi(this.economy, { openStudio: (on) => this.economy.studio(on) })));
    for (const id of ['btn-flash', 'btn-flash2']) $(id).addEventListener('click', () => { this.flashReduced = !this.flashReduced; STORE.set('flash', this.flashReduced ? 'reduced' : 'full'); this.refreshToggleLabels(); });
    for (const id of ['btn-scenic', 'btn-scenic2']) $(id).addEventListener('click', () => this.setScenic(!this.scenicOn));
    for (const id of ['btn-sound', 'btn-sound2']) $(id).addEventListener('click', () => this.toggleSound());

    this.onResize();
    this.showTitle();
    requestAnimationFrame(this.frame);
  }

  // =====================================================================
  // lifecycle
  // =====================================================================

  /** The player picked a tier with the settings button: it is saved and leaves data saver. */
  private chooseQuality(q: Quality): void {
    if (this.dataSaver) { this.dataSaver = false; STORE.set('datasaver', '0'); }
    this.applyQuality(q, true);
  }

  /** Data saver: the low tier with a smaller pixel ratio and fewer particles (saved). */
  private setDataSaver(on: boolean): void {
    this.dataSaver = on;
    STORE.set('datasaver', on ? '1' : '0');
    this.applyQuality(on ? 'low' : startTier(STORE.get('quality', ''), readDeviceHints(), false));
  }

  /** Applies a tier. `save` stores it as the player's choice (the settings button, or the
   *  one-off drop on a device that cannot hold the frame rate); automatic picks are not saved. */
  private applyQuality(q: Quality, save = false): void {
    const cfg = QUALITY_TIERS[q];
    this.gr.maxPixelRatio = this.dataSaver ? DATA_SAVER.pixelRatioCap : Infinity;
    this.gr.setQuality(q);
    // rifts: soft edges and lensing need the scene's depth and colour, which this tier may not have
    setRiftQuality(cfg.rift.soft && this.gr.sceneDepth, cfg.rift.lens && this.gr.sceneDepth);
    // muzzle, headlight, rift and lamp lights are requests to the light pool (render/lightPoolRender)
    this.riftLight.userData.noGround = true;
    // a wider shadow box where the map is big enough to keep it sharp
    this.stage.setShadowMapSize(cfg.shadowMapSize, q === 'high' ? 34 : 30);
    this.stage.setCascades(q === 'high' && !SAFE_MODE, this.gr.camera);
    this.stage.setDetailTier(q);
    this.navSvc.setTier(q);
    this.skyEnv.setEnabled(q !== 'low' && !SAFE_MODE);
    this.skyEnv.setProfile(q);
    this.vfx.setTier(q);
    this.fx.setDensity(cfg.fxDensity * (this.dataSaver ? DATA_SAVER.fxDensityScale : 1));
    this.stage.grass.setDensity(cfg.grassBlades / GRASS_BASE_COUNT);
    this.stage.fire.setCaps(cfg.fire);
    this.stage.setTreeQuality(cfg.trees);
    this.stage.water.setQuality(cfg.water);
    setEnemyLod(cfg.modelLod);
    void preloadEnemyGlbs(cfg.modelLod);
    void this.landmarks.build({
      counts: { cottage: LANDMARK_COUNT.cottage, tower: LANDMARK_COUNT.tower },
      maxDetail: q === 'low' ? 1 : 0,
      nearDist: cfg.landmarkNear,
      farDist: cfg.landmarkFar,
      castShadow: q === 'high',
    });
    this.fx.setCameraScale(window.innerHeight * this.gr.renderer.getPixelRatio(), this.gr.camera.fov);
    this.squad.setQuality(cfg.squad);
    if (save) STORE.set('quality', q);
    this.refreshToggleLabels();
  }

  private toggleSound(): void {
    this.audio.unlock();
    this.audio.setMuted(!this.audio.muted);
    STORE.set('muted', this.audio.muted ? '1' : '0');
    this.refreshToggleLabels();
  }

  private refreshToggleLabels(): void {
    const q = `GRAPHICS: ${this.gr.quality.toUpperCase()}`;
    const s = `SOUND: ${this.audio.muted ? 'OFF' : 'ON'}`;
    $('btn-quality').textContent = q;
    $('btn-quality2').textContent = q;
    $('btn-sound').textContent = s;
    $('btn-sound2').textContent = s;
    const ds = `DATA SAVER: ${this.dataSaver ? 'ON' : 'OFF'}`;
    $('btn-datasaver').textContent = ds;
    $('btn-datasaver2').textContent = ds;
    const f = `LIGHTNING: ${this.flashReduced ? 'REDUCED' : 'FULL'}`;
    $('btn-flash').textContent = f;
    $('btn-flash2').textContent = f;
    const w = `WATERFALL CAM: ${this.scenicOn ? 'ON' : 'OFF'}`;
    $('btn-scenic').textContent = w;
    $('btn-scenic2').textContent = w;
  }

  /** The waterfall shot's settings switch (saved). Turning it off leaves the view where it is. */
  private setScenic(on: boolean): void {
    this.scenicOn = on;
    STORE.set('scenic', on ? 'on' : 'off');
    this.refreshToggleLabels();
  }

  private onResize(): void {
    this.gr.resize();
    this.fx.setCameraScale(window.innerHeight * this.gr.renderer.getPixelRatio(), this.gr.camera.fov);
    // phones held upright show a "rotate your device" card, so stop the clock behind it
    if (this.phase === 'playing' && this.input.touchMode && window.matchMedia('(orientation: portrait) and (max-width: 767px)').matches) this.pause();
  }

  // ---- touch, fullscreen -------------------------------------------------

  private get tapWord(): string {
    return this.input.touchMode ? 'TAP' : 'PRESS';
  }

  /** Crosshair for mouse play, sticks and buttons for touch play. */
  private setPlayUi(playing: boolean): void {
    const touch = this.input.touchMode;
    $('crosshair').hidden = !(playing && !touch);
    this.touch.show(playing && touch);
  }

  private fullscreenSupported(): boolean {
    const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
    return !!(el.requestFullscreen ?? el.webkitRequestFullscreen);
  }

  private refreshTouchTitle(): void {
    const touch = this.input.touchMode;
    $('btn-fullscreen').hidden = !(touch && this.fullscreenSupported());
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const standalone = window.matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    $('ios-hint').hidden = !(touch && ios && !standalone);
  }

  private async enterFullscreen(): Promise<void> {
    const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
    try {
      if (!document.fullscreenElement && this.fullscreenSupported()) {
        await (el.requestFullscreen?.({ navigationUI: 'hide' }) ?? el.webkitRequestFullscreen?.());
      }
      await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape');
    } catch {
      /* fullscreen or orientation lock refused: the game still works without them */
    }
  }

  private toggleFullscreen(): void {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void this.enterFullscreen();
  }

  setReady(): void {
    const b = $('btn-start') as HTMLButtonElement;
    b.disabled = false;
    b.textContent = 'ENTER YAWA ZONE';
    $('title-best').textContent = this.best > 0 ? `BEST SCORE ${this.best.toLocaleString()}` : '';
    // once the title has had a moment to settle, warm the weapon shader (idle, non-blocking)
    window.setTimeout(() => this.warmWeaponShaders(), 1500);
  }

  private showTitle(): void {
    this.phase = 'title';
    document.body.classList.remove('playing');
    for (const id of ['pause', 'end']) $(id).hidden = true;
    $('title').hidden = false;
    this.setPlayUi(false);
    this.hud.show(false);
    this.resetWorld();
    this.chagy.root.visible = true;
    this.social.refreshTitle();
  }

  /** Starts a run; with `daily`, that day's seeded challenge (Social S1). */
  startRun(daily: DailyChallenge | null = null): void {
    this.audio.unlock();
    this.teardownTitleScene();
    this.resetWorld();
    this.stats = { score: 0, kills: 0, echoKills: 0, echoStrikes: 0, shots: 0, echoShots: 0, started: this.time, powerups: 0, phases: 0, reflected: 0, shattered: 0, pizzas: 0, caches: 0, scrubs: 0, maruDown: false, rammed: 0, squirrelKills: 0 };
    this.applyRunSetup(this.social.beginRun(daily, this.time));
    this.economy.beginRun();
    this.revivedThisRun = false;
    window.dispatchEvent(new CustomEvent('chagy:run-start', { detail: { daily: !!this.social.daily } }));
    this.phase = 'playing';
    document.body.classList.add('playing');
    for (const id of ['title', 'pause', 'end']) $(id).hidden = true;
    this.setPlayUi(true);
    if (this.input.touchMode) void this.enterFullscreen();
    this.hud.clearTransient();
    this.hud.show(true);
    this.input.reset();
    // a new run starts on the default view, not wherever the last run left the free orbit
    this.cam.reset();
    this.boom.reset();
    this.scenic.reset();
    this.placePizzas();
    this.hud.showBanner(REGION_NAMES.campus, REGION_BLURBS.campus, false, 3200);
    this.hud.toast(this.input.touchMode ? 'TAP A WEAPON BUTTON · THE DOME GLOWS TO THE NORTH' : 'PRESS 1 TO MATERIALIZE A WEAPON · THE DOME GLOWS TO THE NORTH', 5200);
  }

  /** Advance the storm, then apply what it did: lightning, thunder, the tornado and its pull. */
  private updateStorm(dt: number, domeWeight: number): void {
    const p = this.p;
    for (const ev of this.storm.update(dt, p)) {
      if (ev.type === 'strike') this.strikeAt(ev.x, ev.z, ev.distance);
      else if (ev.type === 'tornado') this.hud.showBanner('TORNADO WARNING', 'A funnel is forming. Find cover, or get away from the trees.', true, 3200);
      else if (ev.type === 'state' && ev.state === 'building') this.hud.toast('A STORM FRONT IS ROLLING IN', 2600);
    }
    // thunder arrives after the flash, at the speed of sound
    const due = this.thunderQueue.filter((q) => q.at <= this.time);
    if (due.length) {
      this.thunderQueue = this.thunderQueue.filter((q) => q.at > this.time);
      for (const q of due) this.audio.thunder(q.distance, 0);
    }
    const t = this.storm.tornado;
    const cam = this.gr.camera.position;
    const landed = this.stormFx.update(dt, t, cam, QUALITY_TIERS[this.gr.quality].fxDensity);
    for (const l of landed) this.fx.burst(l.x, 0.4, l.z, 0x8b7a68, 10, 5, 0.5, 0.3);
    if (!t) return;
    this.tornadoTick -= dt;
    this.tornadoRumble -= dt;
    const dPlayer = Math.hypot(p.x - t.x, p.z - t.z);
    if (this.tornadoRumble <= 0 && dPlayer < t.radius * 9) {
      this.tornadoRumble = 1.1;
      this.audio.rumble(1 - dPlayer / (t.radius * 9));
    }
    // the player: pulled round and in, hurt in the core. The dome is a sanctuary.
    const pull = tornadoPull(t, dPlayer);
    if (pull > 0 && domeWeight < 0.5 && !p.dead) {
      const dx = t.x - p.x;
      const dz = t.z - p.z;
      const d = Math.hypot(dx, dz) || 1;
      const f = pull * 22;
      const ax = (dx / d) * f + (-dz / d) * f * 0.8;
      const az = (dz / d) * f + (dx / d) * f * 0.8;
      if (this.driving) { this.driving.st.x += ax * dt * 0.12; this.driving.st.z += az * dt * 0.12; } else { p.kx += ax * dt; p.kz += az * dt; }
      this.shakeAmt = Math.max(this.shakeAmt, Math.min(0.4, pull * 0.8));
      if (dPlayer < t.radius * 0.7 && this.tornadoTick <= 0) {
        this.tornadoTick = 0.5;
        this.hurtPlayer(7 * t.strength, 0, t.x, t.z, 6);
      }
    }
    // enemies are thrown about too
    {
      for (const e of this.enemies) {
        if (e.dead) continue;
        const d = Math.hypot(e.x - t.x, e.z - t.z);
        const k = tornadoPull(t, d);
        if (k <= 0) continue;
        const dx = t.x - e.x;
        const dz = t.z - e.z;
        const dd = d || 1;
        const heavy = isHeavy(e.kind) ? 0.35 : 1;
        e.kx += ((dx / dd) * 10 + (-dz / dd) * 8) * k * heavy * dt * 6;
        e.kz += ((dz / dd) * 10 + (dx / dd) * 8) * k * heavy * dt * 6;
        if (d < t.radius * 0.8 && (this.ramCd.get(e) ?? 0) <= this.time) {
          this.ramCd.set(e, this.time + 0.6);
          this.damageEnemy(e, 14 * t.strength * heavy, -dz / dd, dx / dd, false, 3);
        }
      }
    }
    // trees are torn out of the ground, a few at a time
    if (t.phase !== 'forming' && Math.floor(this.time * 4) !== Math.floor((this.time - dt) * 4)) {
      const slots = this.stormFx.counts().trees;
      if (slots < 8) {
        const gone = this.stage.uprootTrees(t.x, t.z, t.radius * 2.6, (d) => uproots(t, d, 'tree') && this.rng.next() < 0.6);
        for (const tr of gone.slice(0, 8 - slots)) {
          if (!this.stormFx.launchTree(tr.x, tr.z, tr.scale, t)) break;
          this.fx.burst(tr.x, 0.4, tr.z, 0x6b5a48, 8, 4, 0.5, 0.25);
        }
      }
    }
  }

  /** Lightning at (x, z): a bolt and flash now, thunder later, and anything standing right there is hit. */
  private strikeAt(x: number, z: number, distance: number): void {
    this.stormFx.strike(x, z, 1 / (1 + distance / 80));
    this.thunderQueue.push({ at: this.time + distance / SPEED_OF_SOUND, distance });
    this.fx.ring(x, z, 0xcfe3ff, 4, 0.5);
    this.fx.burst(x, 0.6, z, 0xdbe9ff, 16, 9, 0.5, 0.2);
    this.stage.grass.addBurn(x, z, 1.6, 0.6);
    for (const e of this.enemies) {
      if (e.dead || e.spawning) continue;
      if (Math.hypot(e.x - x, e.z - z) < 5) this.damageEnemy(e, 70, 0, 1, false, 4);
    }
    if (Math.hypot(this.p.x - x, this.p.z - z) < 3 && regionAt(this.p.x, this.p.z) !== 'dome') this.hurtPlayer(18, 0, x, z, 8);
    this.alerts.push({ x, z, r: 28 });
  }

  private resetWorld(): void {
    for (const e of this.enemies) this.retire(e);
    this.enemies = [];
    for (const c of this.corpses) this.retire(c.e);
    this.corpses = [];
    for (const b of this.bullets) this.releaseBullet(b);
    this.bullets = [];
    for (const k of this.pickups) this.disposePickup(k);
    this.pickups = [];
    this.wreck.clear();
    for (const r of this.rifts) { this.gr.scene.remove(r.group); r.dispose(); }
    this.rifts = [];
    this.riftZones = [];
    this.riftIn = 0;
    for (const sp of this.stage.spires) sp.reset();
    this.rebuildWalls();
    this.stage.grass.reset();
    this.dayClock = 0;
    this.tier = 0;
    this.weather.reset();
    this.storm = new StormController((Date.now() ^ 0x5f3759df) >>> 0);
    this.stormFx.clear();
    this.stage.restoreTrees();
    this.thunderQueue = [];
    this.decals.clear();
    this.director2.reset();
    this.missionRt.clear(this.missionWorld());
    this.missions.reset();
    this.alerts = [];
    this.strikes = [];
    this.camZoom = 1;
    this.muzzleT = 0;
    this.scrubCd = this.scrubT = this.domeCd = 0;
    this.bossState = 'sleeping';
    this.bossRearm = this.bossHint = this.gunshipCd = 0;
    this.gunshipT = -1;
    this.gunship.group.visible = false;
    this.ramCd.clear();
    this.setStation(0);
    this.resetWorldEntities();
    this.region = 'campus';
    this.stage.snapTarget(this.currentGrade());
    this.domeUses = 0;
    this.inst = 0;
    this.dimT = this.finisherT = this.kickX = this.kickZ = 0;
    for (const pz of this.pizzas) this.gr.scene.remove(pz.obj);
    this.pizzas = [];
    this.pizzaFound = 0;
    this.powers.clear();
    this.flow.reset();
    this.director.reset(this.time);
    this.shield = 0;
    this.echoAlpha = 0;
    this.phased = false;
    this.dilateFx = 0;
    this.dashCdMax = DASH_COOLDOWN;
    this.fx.clear();
    this.vfx.clear();
    this.removeHeld();
    this.arsenal.dematerialize();
    this.debt.reset();
    this.replay.clear();
    this.echoLog.clear();
    Object.assign(this.p, {
      x: START.x, z: START.z, vx: 0, vz: 0, kx: 0, kz: 0, aim: 0, hp: PLAYER_MAX_HP, dashT: 0, dashCd: 0, stun: 0, invuln: 0, dead: false,
      meleeCd: 0, meleeT: 0, punchCd: 0, hopT: 0, hopCd: 0, visorCd: 0, visorCharge: 0, visorCharging: false,
    });
    this.ending = null;
    this.air.reset();
    this.moments.reset();
    this.chagy.setAirborne(0, false);
    this.strikeT = 0;
    this.strikeHit.clear();
    this.shakeAmt = this.hitstop = this.slowT = this.backlashFx = this.hurtFx = this.glitchSpike = this.displayDebt = 0;
    this.whisperT = 8;
    this.lastStage = 0;
    this.camTarget.set(START.x, 0, START.z);
    this.chagy.root.rotation.set(0, 0, 0);
    this.chagy.root.position.y = 0;
    for (const c of [this.chagy, this.echo, this.ghost]) c.resetMotion();
  }

  private pause(): void {
    if (this.phase !== 'playing') return;
    this.phase = 'paused';
    document.body.classList.remove('playing');
    $('pause').hidden = false;
    this.setPlayUi(false);
    this.input.reset();
  }

  private resume(): void {
    if (this.phase !== 'paused') return;
    this.phase = 'playing';
    document.body.classList.add('playing');
    $('pause').hidden = true;
    this.setPlayUi(true);
    this.input.reset();
    this.audio.unlock();
  }

  /** Seeds the run's existing generators and applies its modifier (Social S1; neutral for a normal run). */
  private applyRunSetup(r: RunSetup): void {
    if (r.rngSeed !== null) this.rng.reseed(r.rngSeed);
    if (r.stormSeed !== null) this.storm = new StormController(r.stormSeed);
    this.spawnDirector = Game.cageDirector(r.cageSeed, r.cagesTotal, r.cagesActive);
    this.missions.setOrder(r.contractOrder);
    // a normal run weaves the navigation contracts into the rotation; the Daily Challenge keeps its seeded order of the original three
    if (r.contractOrder.length === 0) { this.missions.setOrder(EXTENDED_MISSION_ORDER); this.missions.setSeed(this.rng.uint32()); }
    this.air.gravityScale = r.mods.gravity;
    this.stage.grass.heatScale = r.mods.fireHeat;
    this.p.hp = Math.max(1, Math.round(PLAYER_MAX_HP * r.mods.startHealth));
  }

  private static cageDirector(seed: number, total: number, active: number): SpawnDirector {
    return new SpawnDirector({ seed, maxActive: active, totalToSpawn: total, minDistanceFromPlayer: 25, respawnDelaySeconds: 45, anchors: RIFT_CAGE_ANCHORS });
  }

  private finish(win: boolean, cause: EndCause): void {
    if (this.ending) return;
    this.ending = { win, t: win ? 2.4 : 1.8, cause };
    if (!win) this.p.dead = true;
    this.slowT = this.ending.t;
  }

  private showEnd(): void {
    const e = this.ending!;
    this.phase = 'ended';
    document.body.classList.remove('playing');
    this.setPlayUi(false);
    this.hud.show(false);
    if (this.stats.score > this.best) {
      this.best = this.stats.score;
      STORE.set('best', String(this.best));
    }
    const wasDaily = !!this.social.daily;
    this.endedDaily = wasDaily;
    this.social.endRun(e.cause, { runScore: this.stats.score, alliesFreed: this.freedCount, enemiesDefeated: this.stats.kills, contractsCompleted: this.missions.completedCount, region: this.region, simNow: this.time });
    this.economy.onRunEnd({ score: this.stats.score, kills: this.stats.kills, seconds: Math.max(0, this.time - this.stats.started), win: e.win, daily: wasDaily, rescues: this.freedCount, revived: this.revivedThisRun });
    const daily = this.social.endText(e.cause);
    const text = daily ?? (e.cause === 'retire' ? LOSE_TEXT.retire : e.win ? (this.freedCount > 0 ? WIN_TEXT_SQUAD : WIN_TEXT) : e.cause === 'robots' || e.cause === 'collapse' ? LOSE_TEXT[e.cause] : LOSE_TEXT.retire);
    const panel = document.querySelector('#end .panel') as HTMLElement;
    panel.classList.toggle('win', e.win);
    panel.classList.toggle('lose', !e.win);
    $('end-kicker').textContent = daily ? daily.kicker : e.win ? 'RUN COMPLETE' : `TIER ${this.tier} · ${REGION_NAMES[this.region]}`;
    $('end-title').textContent = text.title;
    $('end-text').textContent = text.text;
    const secs = Math.floor(this.time - this.stats.started);
    const rows: [string, string][] = [
      ['SCORE', this.stats.score.toLocaleString()],
      ['BEST', this.best.toLocaleString()],
      ['HOSTILES DOWN', String(this.stats.kills)],
      ['SQUIRREL KILLS', String(this.stats.squirrelKills)],
      ['ECHO KILLS', String(this.stats.echoKills)],
      ['ECHO STRIKES', String(this.stats.echoStrikes)],
      ['ECHO SHOTS', String(this.stats.echoShots)],
      ['BEST FLOW', `x${this.flow.best}`],
      ['GLASS SHATTERED', String(this.stats.shattered)],
      ['PIZZA SLICES', `${this.pizzaFound}/${PIZZAS_PER_RUN}`],
      ['MARU', this.bossState === 'down' || this.stats.maruDown ? 'DEFEATED' : 'AT LARGE'],
      ['TIER', String(this.tier)],
      ['SQUIRRELS FREED', `${this.freedCount}/4`],
      ['CACHES OPENED', String(this.stats.caches)],
      ['GLASS SCRUBBED', String(this.stats.scrubs)],
      ['POWER-UPS', String(this.stats.powerups)],
      ['PHASE DODGES', String(this.stats.phases)],
      ['PEAK DEBT', String(Math.floor(this.debt.peak))],
      ['BACKLASHES', String(this.debt.backlashes)],
      ['TIME', `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`],
    ];
    $('end-stats').innerHTML = rows.map(([k, v]) => `<div>${k}<span>${v}</span></div>`).join('');
    $('end').hidden = false;
    if (e.win) this.audio.win(); else this.audio.lose();
    window.dispatchEvent(new CustomEvent('chagy:run-end', { detail: { win: e.win, cause: e.cause, daily: wasDaily, revived: this.revivedThisRun } }));
  }

  // =====================================================================
  // main loop
  // =====================================================================

  private frame = (now: number): void => {
    requestAnimationFrame(this.frame);
    const raw = Math.min((now - this.last) / 1000, 0.05);
    this.lastRaw = raw;
    this.last = now;
    // a hidden tab renders nothing (requirement G6); browsers throttle rAF there, this makes it explicit
    if (document.hidden) return;
    this.clock += raw;
    this.navSvc.tick(); // bakes the walk grid a few rows a frame, from the title screen on

    if (this.phase === 'playing') this.watchFrameRate(raw);
    let worldScale = 1;
    if (this.phase === 'playing') {
      let scale = 1;
      if (this.slowT > 0) { this.slowT -= raw; scale = this.ending ? 0.3 : lerp(0.25, 1, clamp(1 - this.slowT / 1.0, 0, 1)); }
      if (this.hitstop > 0) { this.hitstop -= raw; scale *= 0.08; }
      if (this.finisherT > 0) { this.finisherT -= raw; scale *= 0.3; }
      this.moments.reducedMotion = this.reducedMotion;
      this.moments.update(raw);
      scale *= this.moments.timeScale();
      worldScale = scale;
      this.step(raw * scale, raw);
    } else if (this.phase === 'title') {
      this.attract(raw);
    } else if (this.phase === 'paused' && HOST.pauseKeys.some((k) => this.input.consume(k))) {
      // the same key that paused resumes
      this.resume();
    }

    if (this.phase !== 'paused') {
      this.fx.update(raw);
      this.vfx.update(raw, worldScale);
      this.visorBeams.track(this.eyeWorld(this.eyeTmp));
      this.visorBeams.update(raw);
      this.visorLens.update(raw, this.visorBeams.lit);
      this.materializer.update(raw);
    }
    this.visuals(raw);
    this.updateDebugSquirrels(raw);
    this.liftToGround();
    // the end screen holds its last frame while a share card encodes (Social S1)
    if (!this.social.holdRender) {
      this.gr.render();
      this.social.afterRender(this.gr.renderer.domElement);
    }
    this.input.endFrame();
  };

  /** Visual-verification harness only (see debugApi().spawnSquirrel): animates any
   *  debug-spawned SquirrelActors so screenshots can confirm the model/clips/tint look right
   *  before the real squad system drives them. Not part of the shipped companion loop. */
  private updateDebugSquirrels(dt: number): void {
    for (const s of this.debugSquirrels) s.actor.update(dt, s.state, s.moving);
    for (const s of this.debugPakos) s.actor.update(dt, s.state, s.moving);
  }

  /** If the device cannot hold ~30 fps, step down one tier (high, medium, low) and say so. */
  private watchFrameRate(raw: number): void {
    if (this.fpsChecks >= 3 || this.gr.quality === 'low') return;
    this.fpsT += raw;
    this.fpsN++;
    if (this.fpsT < 5) return;
    const avg = this.fpsT / this.fpsN;
    this.fpsT = 0;
    this.fpsN = 0;
    this.fpsChecks++;
    if (avg > 0.034) {
      const lower = nextLowerQuality(this.gr.quality);
      this.applyQuality(lower, true);
      this.hud.toast(`GRAPHICS SET TO ${lower.toUpperCase()} FOR SMOOTHER PLAY`, 3200);
    }
  }

  private step(dt: number, raw: number): void {
    this.time += dt;
    const input = this.input;
    if (HOST.pauseKeys.some((k) => input.consume(k))) { this.pause(); return; }

    if (this.ending) {
      this.ending.t -= raw;
      if (this.ending.t <= 0) { this.showEnd(); return; }
    } else if (this.social.timedOut(this.time)) {
      this.finish(true, 'timeout');
    }
    this.social.tickHud(this.time);

    // Time Dilation slows the world (enemies, their bullets, their corpses) but never the player
    this.inst = instability(this.debt.normalized(), this.stats.powerups, this.domeUses);
    // Time Dilation and standing inside a rift both slow the world, never the player
    const wdt = (this.powers.isActive('dilation') ? dt * 0.45 : dt) * lerp(1, 0.5, this.riftIn);
    this.updateWorld(dt);
    this.updatePlayer(dt);
    this.updateEcho(dt);
    this.updateEnemies(wdt);
    this.updateRiftCages(dt);
    this.updatePakoBubble(dt);
    this.updateSquad(dt);
    this.collideVehicles();
    this.updateCorpses(wdt);
    this.updateBullets(dt, wdt);
    this.updatePickups(dt);
    this.updatePowers(dt);
    this.updateSpires(dt);
    this.updateRifts(dt);
    this.updatePizzas(dt);
    this.wreck.update(dt);
    this.dimT = Math.max(0, this.dimT - dt);
    this.arsenal.update(dt);
    this.debt.update(dt);

    this.backlashFx = Math.max(0, this.backlashFx - raw * 1.1);
    this.hurtFx = Math.max(0, this.hurtFx - raw * 2.4);
    this.glitchSpike = Math.max(0, this.glitchSpike - raw * 1.4);
    this.shakeAmt = Math.max(0, this.shakeAmt - raw * 2.2);

    // stage change feedback
    const st = this.debt.stage();
    if (st !== this.lastStage) {
      if (st > this.lastStage) {
        this.glitchSpike = 0.8;
        this.shakeAmt = Math.max(this.shakeAmt, 0.35);
        if (st >= 1) this.whisper();
      }
      this.lastStage = st;
    }
    if (st >= 1) {
      this.whisperT -= dt;
      if (this.whisperT <= 0) { this.whisper(); this.whisperT = lerp(14, 4, st / 3) + this.rng.next() * 4; }
    }
  }

  /** Title screen: CHAGY frees a Hedonistic Squirrel from a Rift Cage, then the two of them
   *  fight off a couple of Maru's scrappers together, looping. Replaces the old attract mode
   *  (CHAGY wandering with a trailing echo ghost) with a scripted preview of the game's real
   *  rescue-and-fight-alongside hook, built from the same actors as live gameplay: the real
   *  `RiftCage` state machine, the real `SquirrelActor`, and real `Enemy` instances — just
   *  driven by a timer instead of player input, and never touching `this.enemies`/`this.p`. */
  private attract(raw: number): void {
    this.titleScene ??= this.buildTitleScene();
    if (this.studioOn) { this.studioTick(raw); return; }
    const s = this.titleScene;
    s.t += raw;
    this.time += raw;

    const CAGE_X = TITLE.x - 3.5;
    const CAGE_Z = TITLE.z + 1.5;
    const FIGHT_X = TITLE.x + 2.5;
    const FIGHT_Z = TITLE.z - 1;

    // Phase lengths (seconds): approach + unbind, the free moment, the scrap, a short rest.
    const T_APPROACH = 4.2;
    const T_FREE = 1.4;
    const T_FIGHT = 8.5;
    const T_REST = 2.2;
    const CYCLE = T_APPROACH + T_FREE + T_FIGHT + T_REST;
    const ct = s.t % CYCLE;

    let x: number;
    let z: number;
    let heading: number;
    let moving = true;

    // Each branch below also "catches up" any step it should have already done by this point
    // (free the squirrel, release the enemies, reset for the next lap) rather than relying on
    // catching the exact frame a threshold is crossed. A big raf delta — a backgrounded tab, a
    // dropped frame, or a debug time-jump — can otherwise skip a one-shot transition entirely
    // and leave a stale cage or squad member stuck in the scene.
    if (ct < T_APPROACH) {
      if (s.freedThisCycle) this.titleResetCycle(s);
      // walk up to the cage and hold the unbind key the whole way once in range
      const p0 = ct / T_APPROACH;
      x = lerp(TITLE.x + 6, CAGE_X + 1.1, clamp(p0 * 1.3, 0, 1));
      z = lerp(TITLE.z + 3, CAGE_Z, clamp(p0 * 1.3, 0, 1));
      heading = Math.atan2(CAGE_X - x, CAGE_Z - z);
      const inRange = Math.hypot(x - CAGE_X, z - CAGE_Z) < 2;
      s.cage.tick(inRange, raw);
      moving = p0 < 0.95;
      if (s.cage.snapshot().state === 'FREED') this.titleFreeSquirrel(s, CAGE_X, CAGE_Z);
    } else if (ct < T_APPROACH + T_FREE) {
      if (!s.freedThisCycle) this.titleFreeSquirrel(s, CAGE_X, CAGE_Z);
      x = CAGE_X + 1.1; z = CAGE_Z; heading = Math.atan2(CAGE_X - x, CAGE_Z - z); moving = false;
    } else if (ct < T_APPROACH + T_FREE + T_FIGHT) {
      if (!s.freedThisCycle) this.titleFreeSquirrel(s, CAGE_X, CAGE_Z);
      if (!s.enemiesOut) this.titleReleaseEnemies(s, FIGHT_X, FIGHT_Z);
      const ft = ct - T_APPROACH - T_FREE;
      x = lerp(CAGE_X + 1.1, FIGHT_X, clamp(ft / 1.5, 0, 1));
      z = lerp(CAGE_Z, FIGHT_Z + 1.5, clamp(ft / 1.5, 0, 1));
      const orbit = ft * 0.7;
      x += Math.sin(orbit) * 2.1;
      z += Math.cos(orbit) * 1.4;
      heading = Math.atan2(Math.sin(orbit + 1.4), Math.cos(orbit + 1.4));
      this.titleRunFight(s, raw, FIGHT_X, FIGHT_Z);
    } else {
      // rest: enemies are gone, squirrel idles by CHAGY, everyone resets for the next loop
      if (!s.freedThisCycle) this.titleFreeSquirrel(s, CAGE_X, CAGE_Z);
      const rt = ct - T_APPROACH - T_FREE - T_FIGHT;
      x = lerp(FIGHT_X, TITLE.x + 6, clamp(rt / T_REST, 0, 1));
      z = lerp(FIGHT_Z, TITLE.z + 3, clamp(rt / T_REST, 0, 1));
      heading = Math.atan2(TITLE.x - x, TITLE.z - z);
      moving = true;
      if (rt > T_REST * 0.5) this.titleResetCycle(s);
    }

    const speed = moving ? 2.6 : 0;
    this.chagy.place(x, z, heading);
    this.chagy.animate(raw, speed, false, false);
    this.updateEchoVisual(raw, false);

    if (!s.freedThisCycle) {
      s.captive.place(CAGE_X, CAGE_Z, Math.atan2(x - CAGE_X, z - CAGE_Z));
      s.captive.setCaptiveStrain(s.cage.snapshot().progress);
      s.captive.update(raw, 'REBOOT', false);
    }

    if (s.squirrel) {
      const state: CompanionState = ct >= T_APPROACH + T_FREE && ct < T_APPROACH + T_FREE + T_FIGHT ? 'ATTACK' : 'FOLLOW';
      const sx = x + Math.sin(heading + 2.3) * 1.6;
      const sz = z + Math.cos(heading + 2.3) * 1.6;
      s.squirrel.place(sx, sz, heading);
      s.squirrel.update(raw, state, state === 'FOLLOW');
    }
  }

  /**
   * The shop's studio: CHAGY close up on the title spot, in the game's own golden-hour light, with
   * his Echo Shadow beside him and the visor beam firing now and then. What the shop shows is what
   * a run shows, because it is the same scene, light and shaders. Opened from the title screen, or
   * from the end screen (the world is put back as it was on the way out).
   */
  private setStudio(on: boolean): void {
    if (on === this.studioOn) return;
    this.studioOn = on;
    const s = this.titleScene;
    const hide = (v: boolean): void => {
      if (!s) return;
      s.mesh.obj.visible = !v;
      s.captive.root.visible = !v;
      if (s.squirrel) s.squirrel.root.visible = !v;
      for (const e of s.enemies) e.group.visible = !v;
    };
    if (on) {
      this.studioReturn = this.phase === 'ended' ? 'ended' : 'title';
      if (this.studioReturn === 'ended') { this.phase = 'title'; $('end').hidden = true; }
      this.studioSavedClock = this.dayClock;
      this.dayClock = 0; // golden hour, the game's signature light
      this.debugWeather = null;
      this.weather.rain = 0; this.weather.dust = 0; this.weather.wet = 0;
      this.stage.snapTarget(this.currentGrade());
      this.chagy.resetMotion();
      // he may be lying where the run ended: stand him up, and put him back as he was on the way out
      this.chagy.root.rotation.set(0, 0, 0);
      this.chagy.root.position.y = 0;
      hide(true);
      this.echoAlpha = 0;
    } else {
      this.dayClock = this.studioSavedClock;
      this.stage.snapTarget(this.currentGrade());
      hide(false);
      this.echo.setOpacity(0);
      if (this.studioReturn === 'ended') {
        this.phase = 'ended';
        $('end').hidden = false;
        this.chagy.setDead(this.p.dead);
        if (this.p.dead) this.chagy.root.rotation.x = Math.PI / 2 - 0.15;
        this.echo.setOpacity(0);
      }
    }
  }

  private studioTick(raw: number): void {
    this.time += raw;
    this.studioYaw += raw * 0.32;
    // a turntable: the camera circles, and CHAGY keeps his side to it, so the beam crosses the screen
    // instead of firing at the lens
    const tx = Math.cos(this.studioYaw);
    const tz = -Math.sin(this.studioYaw);
    const heading = Math.atan2(tx, tz) + Math.sin(this.clock * 0.5) * 0.18;
    this.chagy.place(TITLE.x, TITLE.z, heading);
    this.chagy.animate(raw, 0, false, false);
    // the Echo Shadow behind him, in the same skin and glow it will have in a run
    this.echo.place(TITLE.x - tx * 1.1, TITLE.z - tz * 1.1, heading);
    this.echo.animate(raw, 0, false, false);
    this.echo.setEchoTint(0);
    this.echo.setOpacity(0.5 + 0.08 * Math.sin(this.clock * 3));
    this.ghost.setOpacity(0);
    // the visor beam, every couple of seconds
    this.studioBeam -= raw;
    if (this.studioBeam <= 0) {
      this.studioBeam = 2.2;
      const a = this.eyeWorld(this.eyeTmp);
      this.visorBeams.pulse(this.beamA.copy(a), this.beamB.set(a.x + tx * 6, a.y - 0.1, a.z + tz * 6), 0.06);
    }
  }

  /**
   * Reward presentation: gold shards over CHAGY, a ring and a pooled light, in the effect system.
   * The light only exists where the tier has one to give (the pool is 4, 2 and 0); the end
   * screen's own glow is the fallback on low.
   */
  private rewardBurst(shards: number, rankUp: boolean): void {
    const p = this.p;
    const n = Math.min(70, 10 + Math.round(shards / 3) + (rankUp ? 24 : 0));
    this.fx.burst(p.x, 1.6, p.z, 0xffc857, n, 7, 1.1, 0.2, 2, 0.8);
    this.fx.ring(p.x, p.z, 0xffc857, rankUp ? 7 : 4, 0.9);
    if (rankUp) this.fx.ring(p.x, p.z, 0xffffff, 10, 1.2);
    this.rewardLight = 1;
    this.audio.waveClear();
  }

  /** Lazily builds the title screen's cage, and leaves the squirrel/enemies to spawn in as
   *  the script reaches them. Called once, the first time the title screen plays. */
  private buildTitleScene(): TitleScene {
    const cageX = TITLE.x - 3.5;
    const cageZ = TITLE.z + 1.5;
    const mesh = this.buildCageMesh(cageX, cageZ);
    this.gr.scene.add(mesh.obj);
    const cage = new RiftCage(0.9);
    cage.open();
    cage.openDone();
    const captive = new SquirrelActor(this.squirrelGltf, SQUIRREL_VARIANTS.rookie);
    captive.setCaptive(true);
    captive.place(cageX, cageZ, 0);
    this.gr.scene.add(captive.root);
    return { t: 0, cage, mesh, squirrel: null, captive, freedThisCycle: false, enemiesOut: false, enemies: [], nextStrike: 0 };
  }

  private titleFreeSquirrel(s: TitleScene, x: number, z: number): void {
    s.freedThisCycle = true;
    this.gr.scene.remove(s.mesh.obj);
    this.gr.scene.remove(s.captive.root);
    this.fx.ring(x, z, 0xffffff, 1.6, 0.5);
    this.fx.ring(x, z, 0xb24ae0, 3.4, 0.9);
    this.fx.burst(x, 1, z, 0xb24ae0, 28, 8, 0.8, 0.2);
    s.squirrel = new SquirrelActor(this.squirrelGltf, SQUIRREL_VARIANTS.rookie);
    s.squirrel.place(x, z, 0);
    this.gr.scene.add(s.squirrel.root);
  }

  private titleReleaseEnemies(s: TitleScene, fx: number, fz: number): void {
    s.enemiesOut = true;
    for (let i = 0; i < 2; i++) {
      const a = (i / 2) * Math.PI * 2;
      // close enough in that they visibly reach CHAGY and the squirrel well within the fight
      // window, instead of spending most of it drifting in from off-screen
      const e = new Enemy('scrapper', fx + Math.cos(a) * 4, fz + Math.sin(a) * 4, 1, this.rng);
      this.gr.scene.add(e.group);
      s.enemies.push(e);
    }
  }

  /** Hand-animates the two scrapper puppets closing in and flinching on a beat, and has CHAGY
   *  and the squirrel throw a scripted strike every couple of seconds — cosmetic only, no real
   *  damage or AI, so it never touches the real `enemies` array or combat resolution. */
  private titleRunFight(s: TitleScene, raw: number, fx: number, fz: number): void {
    s.nextStrike -= raw;
    const strike = s.nextStrike <= 0;
    if (strike) { s.nextStrike = 1.1 + this.rng.next() * 0.6; this.chagy.melee(); }
    for (const e of s.enemies) {
      const toward = Math.atan2(fx - e.x, fz - e.z);
      const hover = ENEMY_STATS.scrapper.hover;
      const orbitR = 1.8 + Math.sin(this.clock * 0.6 + e.x) * 0.5;
      const d = Math.hypot(e.x - fx, e.z - fz);
      // close in briskly until in striking range, then just circle rather than crowding CHAGY
      if (d > orbitR + 0.3) { e.x += Math.sin(toward) * raw * 1.8; e.z += Math.cos(toward) * raw * 1.8; }
      e.facing = toward + Math.PI;
      e.moving = 1;
      e.gait += raw * 8;
      e.group.position.set(e.x, hover, e.z);
      e.group.rotation.y = e.facing;
      e.model.animate(this.clock, 1, 0, e.gait);
      if (strike && Math.hypot(e.x - fx, e.z - fz) < orbitR + 4) {
        e.flash = 1;
        this.fx.burst(e.x, 1, e.z, 0xff3b5c, 10, 5, 0.5, 0.18);
      }
      e.flash = Math.max(0, e.flash - raw * 3);
      e.applyFlash();
    }
  }

  private titleResetCycle(s: TitleScene): void {
    if (s.squirrel) { this.gr.scene.remove(s.squirrel.root); s.squirrel = null; }
    for (const e of s.enemies) this.gr.scene.remove(e.group);
    s.enemies = [];
    s.enemiesOut = false;
    s.freedThisCycle = false;
    s.cage = new RiftCage(0.9);
    s.cage.open();
    s.cage.openDone();
    this.gr.scene.add(s.mesh.obj);
    this.gr.scene.add(s.captive.root);
  }

  /** Tears down the title vignette's actors so they stop rendering/ticking once a real run
   *  starts, and rebuilds fresh next time the title screen comes back. */
  private teardownTitleScene(): void {
    const s = this.titleScene;
    if (!s) return;
    this.gr.scene.remove(s.mesh.obj);
    this.gr.scene.remove(s.captive.root);
    s.captive.dispose();
    if (s.squirrel) this.gr.scene.remove(s.squirrel.root);
    for (const e of s.enemies) this.gr.scene.remove(e.group);
    s.mesh.shieldMat.dispose();
    s.mesh.ringMat.dispose();
    this.titleScene = null;
  }

  // =====================================================================
  // player
  // =====================================================================

  private updatePlayer(dt: number): void {
    const p = this.p;
    const input = this.input;
    p.stun = Math.max(0, p.stun - dt);
    p.invuln = Math.max(0, p.invuln - dt);
    p.dashCd = Math.max(0, p.dashCd - dt);
    p.meleeCd = Math.max(0, p.meleeCd - dt);
    p.meleeT = Math.max(0, p.meleeT - dt);
    p.punchCd = Math.max(0, p.punchCd - dt);
    p.hopCd = Math.max(0, p.hopCd - dt);
    p.hopT = Math.max(0, p.hopT - dt);
    p.visorCd = Math.max(0, p.visorCd - dt);
    const active = !p.dead && p.stun <= 0 && !this.ending;
    this.handleActions(active);
    if (this.driving) {
      // mounting a vehicle mid-charge cancels the visor charge and any hop in flight, so
      // neither can resume or fire from a stale held state the moment CHAGY steps back off
      if (p.visorCharging) { p.visorCharging = false; p.visorCharge = 0; }
      p.hopT = 0;
      this.air.reset();
      this.chagy.setAirborne(0, false);
      this.chagy.setVisorCharge(0);
      this.visorLens.setGlow(0);
      this.updateDriving(dt, active);
      return;
    }

    const mv = active ? this.screenMove() : { x: 0, z: 0 };

    // aim: the mouse on desktop, the right stick on touch
    if (input.touchMode) {
      const st = this.screenAimStick();
      if (active && st) {
        p.aim = this.assistAim(Math.atan2(st.x, st.z));
        const sx = Math.sin(p.aim);
        const sz = Math.cos(p.aim);
        this.fx.beam(p.x + sx * 1.3, p.z + sz * 1.3, p.x + sx * 6, p.z + sz * 6, 0x6ff7ff, 0.03, 0.06, 0.12);
      } else if (active && Math.hypot(mv.x, mv.z) > 0.2) {
        p.aim = lerpAngle(p.aim, Math.atan2(mv.x, mv.z), damp(12, dt));
      }
      const ax = p.x + Math.sin(p.aim) * 7;
      const az = p.z + Math.cos(p.aim) * 7;
      this.aimPoint.set(ax, groundY(ax, az) + 1, az);
    } else {
      this.gr.camera.updateMatrixWorld();
      const ndc = new THREE.Vector2((input.mouseX / window.innerWidth) * 2 - 1, -(input.mouseY / window.innerHeight) * 2 + 1);
      this.raycaster.setFromCamera(ndc, this.gr.camera);
      if (this.aimFromCursor(dt) && active) {
        p.aim = Math.atan2(this.aimRaw.x - p.x, this.aimRaw.z - p.z);
      }
    }

    // the Horizon Rail's scope: right mouse (or the aim stick on touch) slows CHAGY, pulls the
    // camera out down the line of fire and paints a laser sight to where the round will land
    this.scoped = active && this.arsenal.current === 'sniper' && input.scoping && p.dashT <= 0;
    if (this.scoped) {
      const ox = p.x + Math.sin(p.aim) * 0.95;
      const oz = p.z + Math.cos(p.aim) * 0.95;
      const oy = groundY(p.x, p.z) + this.air.y + 1.2;
      const reach = WEAPONS.sniper.speed * WEAPONS.sniper.life;
      const slope0 = this.shotSlope(ox, oy, oz, p.aim, reach, !input.touchMode);
      const my = this.clearMuzzle(ox, oy, oz, p.aim, slope0);
      const slope = my === oy ? slope0 : this.shotSlope(ox, my, oz, p.aim, reach, !input.touchMode);
      // the same trace the round uses, so the dot is where it will land
      const len = this.traceShot(ox, my, oz, p.aim, slope, reach).len;
      this.fx.beam(ox, oz, ox + Math.sin(p.aim) * len, oz + Math.cos(p.aim) * len, 0xff3b5c, 0.025, 0.05, 1.2, my, my + slope * len);
    }
    document.body.classList.toggle('scoped', this.scoped);

    // move
    if (p.dashT > 0) {
      p.dashT -= dt;
      p.vx = p.dashX * DASH_SPEED;
      p.vz = p.dashZ * DASH_SPEED;
      if (this.rng.chance(0.9)) this.fx.mote(p.x + (this.rng.next() - 0.5) * 0.5, 0.3 + this.rng.next() * 1.4, p.z + (this.rng.next() - 0.5) * 0.5, 0x6ff7ff, 0.18, 0.5);
    } else if (p.hopT > 0) {
      // boost-hop: a committed forward-and-up leap — direction is locked at launch like a
      // dash, but slower and longer, and the vertical arc is carried by the rig's lift
      // (see Character.boostHop) rather than a physics-y y-position, since the world is flat
      // and the camera/colliders all assume ground-level movement
      p.vx = p.hopX * BOOST_HOP_SPEED;
      p.vz = p.hopZ * BOOST_HOP_SPEED;
      if (this.rng.chance(0.7)) this.fx.mote(p.x + (this.rng.next() - 0.5) * 0.6, 0.2 + this.rng.next() * 0.6, p.z + (this.rng.next() - 0.5) * 0.6, 0xb7f7ff, 0.2, 0.45);
    } else {
      const k = damp(active ? 18 : 8, dt);
      const sp = PLAYER_SPEED * (this.powers.isActive('slipstream') ? 1.35 : 1) * (this.scoped ? 0.45 : 1);
      p.vx += (mv.x * sp - p.vx) * k;
      p.vz += (mv.z * sp - p.vz) * k;
    }
    const kd = Math.exp(-8 * dt);
    p.kx *= kd; p.kz *= kd;
    const glideMul = this.air.gliding ? WALK.glideSpeedMul : 1;
    const g0 = groundY(p.x, p.z);
    this.moveCircle(p, (p.vx + p.kx) * dt * glideMul, (p.vz + p.kz) * dt * glideMul, PLAYER_RADIUS, this.air.y);
    // walking off a ledge becomes a fall; flying over rising ground keeps his world height
    this.air.groundShift(groundY(p.x, p.z) - g0);

    // dash
    if (active && input.consume('Space') && p.dashCd <= 0) {
      const dl = Math.hypot(mv.x, mv.z);
      p.dashX = dl > 0 ? mv.x / dl : Math.sin(p.aim);
      p.dashZ = dl > 0 ? mv.z / dl : Math.cos(p.aim);
      const slip = this.powers.isActive('slipstream');
      p.dashT = DASH_TIME;
      this.dashCdMax = DASH_COOLDOWN * (slip ? 0.5 : 1);
      p.dashCd = this.dashCdMax;
      this.phased = false;
      p.invuln = Math.max(p.invuln, DASH_TIME + 0.1);
      this.audio.dash();
      this.fx.ring(p.x, p.z, 0x6ff7ff, 2.4, 0.35);
      if (this.powers.isActive('echo')) this.echoLog.push({ t: this.time, kind: 'dash', x: p.x, z: p.z, dir: Math.atan2(p.dashX, p.dashZ), weapon: null });
      if (!slip) this.addDebt(DASH_DEBT);
    }

    // melee strike: free, no ammo, fast and close — always available, rewards staying in the fight
    if (active && p.dashT <= 0 && input.consume('KeyF') && p.meleeCd <= 0) {
      this.meleeStrike();
    }

    // jump (tap C) and levitate (hold C): this key used to be the parry. A jump leaves the ground,
    // so slams and lunges pass underneath; holding it hovers while the levitation meter drains.
    const air = this.air;
    if (active && p.dashT <= 0 && p.hopT <= 0 && input.consume('KeyC') && air.jump()) this.onJump();
    const landing = air.step(dt, active && input.isHeld('KeyC'));
    if (landing) this.onLand(landing);
    if (air.gliding && !this.wasGliding) this.playMoment(this.moments.onGlideStart(air.y, p.x, p.z));
    if (!air.gliding && this.wasGliding) this.moments.onGlideEnd();
    this.wasGliding = air.gliding;
    if (air.grounded && !p.dead) {
      for (const sm of getTerrain().summits) {
        if (Math.hypot(p.x - sm.x, p.z - sm.z) < sm.r && groundY(p.x, p.z) > sm.y - 1.5) this.playMoment(this.moments.onSummit(sm.id, sm.name, sm.x, sm.z));
      }
    }
    if (air.levitating) this.levitateFx(dt);

    // punch: a quick jab on its own cooldown (separate from the melee swing's), alternating
    // hands. Free like melee, so the two together give a faster combined strike rate than
    // either alone: tap F for the wide swing, X for the fast jab.
    if (active && p.dashT <= 0 && p.hopT <= 0 && input.consume('KeyX') && p.punchCd <= 0) {
      this.punchStrike();
    }

    // boost-hop: a forward-and-up leap — the "fly-like" move. Locks direction at launch
    // (movement input, or aim if standing still), grants dash-style invulnerability for its
    // length so it doubles as an evasive hop, and costs a little Time Debt like a dash does.
    if (active && p.dashT <= 0 && p.hopT <= 0 && input.consume('KeyZ') && p.hopCd <= 0 && air.grounded) {
      this.startBoostHop(mv);
    }

    // visor charge shot: hold V to charge a beam from the eye-covering visor, release to fire.
    // A quick tap still fires a weak shot (minimum charge) so the button is never a dead press.
    this.updateVisorCharge(dt, active && p.dashT <= 0 && p.hopT <= 0);

    // fire
    if (active && p.dashT <= 0 && input.firing) {
      if (this.arsenal.canFire()) {
        const over = this.powers.isActive('overclock');
        const id = this.arsenal.consumeShot(over ? { rate: 0.6, free: true } : {});
        if (id) {
          this.stats.shots++;
          this.fireWeapon(id, p.x, p.z, p.aim, false);
          if (this.powers.isActive('echo')) this.echoLog.push({ t: this.time, kind: 'fire', x: p.x, z: p.z, dir: p.aim, weapon: id });
          if (this.arsenal.current === null) this.onWeaponEmpty();
        }
      } else if (this.arsenal.current === null && input.consumeClick()) {
        this.audio.empty();
        this.hud.toast(`NO WEAPON · ${this.tapWord} 1 TO 6 TO MATERIALIZE`, 1800);
      }
    }

    // record for the shadow
    const speed = Math.hypot(p.vx + p.kx, p.vz + p.kz);
    this.replay.push(this.time, { x: p.x, z: p.z, facing: p.aim, speed, dashing: p.dashT > 0 });
    this.chagy.place(p.x, p.z, p.aim, air.y);
    this.chagy.setAirborne(air.y, air.levitating);
    this.chagy.setDead(p.dead);
    this.chagy.setArmed(this.arsenal.current !== null && p.dashT <= 0);
    this.chagy.animate(dt, speed, p.dashT > 0, p.stun > 0 && !p.dead);
    if (p.dead) {
      this.chagy.root.rotation.x = Math.min(this.chagy.root.rotation.x + dt * 2.2, Math.PI / 2 - 0.15);
    }
    // the weapon is parented to the hand or visor bone (see mountWeaponHand), so it is already
    // carried by the rig's animation each frame; nothing to reposition here.
  }

  /** Touch aiming is coarse, so nudge toward an enemy that is almost in line. */
  private assistAim(ang: number): number {
    const p = this.p;
    let best = ang;
    let bestDiff = 0.24;
    for (const e of this.enemies) {
      if (e.dead || e.spawning || Math.hypot(e.x - p.x, e.z - p.z) > 16) continue;
      const a = Math.atan2(e.x - p.x, e.z - p.z);
      const diff = Math.abs(wrapAngle(a - ang));
      if (diff < bestDiff) { bestDiff = diff; best = a; }
    }
    return ang + wrapAngle(best - ang) * 0.65;
  }

  /**
   * Anchor hand-held weapons to CHAGY's real wrist bone and the visor laser to his head bone, so
   * every weapon tracks the animated rig (aim raise, per-shot recoil, draw flick, hit flinch)
   * instead of sitting at a fixed offset from the hip that ignored the pose entirely.
   */
  private mountWeaponHand(c: Character): void {
    // bones inherit the model's bind-scale (CHAGY_HEIGHT / raw GLB height), so a weapon parented
    // to one must counter-scale back to world size, or it renders that many times too big.
    const counterScale = 1 / c.modelScale;
    if (c.handBone) {
      c.handBone.add(this.hand);
      this.hand.position.copy(c.handGrip.pos);
      this.hand.quaternion.copy(c.handGrip.quat);
    } else {
      c.root.add(this.hand);
      this.hand.position.set(0.4, 1.15, 0.35);
    }
    this.hand.scale.setScalar(counterScale);
    // the visor sits just in front of the head bone, slightly low and forward like a HUD lens
    if (c.headBone) {
      c.headBone.add(this.visorMount);
      this.visorMount.position.set(0, 0.05, 0.18);
    } else {
      c.root.add(this.visorMount);
      this.visorMount.position.set(0, 1.77, 0.3);
    }
    this.visorMount.scale.setScalar(counterScale);
    // the light band sits on the model's own goggles; every visor beam starts from it
    this.visorMount.add(this.visorLens.group);
    this.visorLens.group.position.set(VISOR_LENS_OFFSET.x, VISOR_LENS_OFFSET.y, VISOR_LENS_OFFSET.z);
  }

  /** World position of the visor lens on CHAGY's goggles, where visor beams start. */
  private eyeWorld(out: THREE.Vector3): THREE.Vector3 {
    this.chagy.root.updateMatrixWorld(true);
    return this.visorLens.originWorld(out);
  }

  /** Which anchor a weapon mounts to: the hand for everything except the head-mounted laser. */
  private weaponAnchor(id: WeaponId): THREE.Group {
    return id === 'laser' ? this.visorMount : this.hand;
  }

  private moveCircle(o: { x: number; z: number }, dx: number, dz: number, r: number, above = 0): void {
    const px = o.x;
    const pz = o.z;
    o.x += dx;
    o.z += dz;
    this.grid.resolve(o, r);
    const lim = WORLD_HALF - r;
    o.x = clamp(o.x, -lim, lim);
    o.z = clamp(o.z, -lim, lim);
    this.fence(o, px, pz, WALK.maxSlope, above);
  }

  /**
   * Terrain rule for anything on foot or wheels (requirement M2): the move from (px, pz) to the
   * object's current spot is projected onto what the slope allows, so steep faces and cliffs
   * stop it or slide it along the contour. `above` is how high it is above the ground at the
   * start: something in the air passes over any ground lower than itself.
   */
  private fence(o: { x: number; z: number }, px: number, pz: number, maxSlope: number = WALK.maxSlope, above = 0): void {
    const dx = o.x - px;
    const dz = o.z - pz;
    if (dx === 0 && dz === 0) return;
    const hf = getTerrain();
    if (!hf.inPatch(o.x, o.z, 1) && !hf.inPatch(px, pz, 1)) return;
    if (above > 0 && hf.heightAt(o.x, o.z) <= hf.heightAt(px, pz) + above) return;
    const m = moveOnTerrain(hf, px, pz, dx, dz, maxSlope);
    o.x = px + m.dx;
    o.z = pz + m.dz;
  }

  /**
   * Sets every world object on the terrain (requirement M3). Game code and actors keep placing
   * things at their height above the ground; this pass adds the ground under each top-level
   * scene object. An object whose height was not reset since the last pass keeps its old base,
   * so static props are lifted once, not every frame. Objects at the origin (the stage, effect
   * pools, the crowd) are on flat ground and stay where they are.
   */
  // ---- combat in 3D (requirements C1 to C5) ----

  /** World height of CHAGY's chest, where enemy shots aim. */
  private playerChestY(): number {
    return groundY(this.p.x, this.p.z) + this.air.y + 1.1;
  }

  /** Vertical band an enemy's body fills, in world heights. */
  private enemyBand(e: Enemy): { lo: number; hi: number; mid: number } {
    const feet = groundY(e.x, e.z) + e.stats.hover;
    const lo = feet - (e.kind === 'drone' ? 0.8 : 0.3);
    const hi = feet + 1.4 + e.radius * 1.2;
    return { lo, hi, mid: (lo + hi) / 2 };
  }

  /**
   * Vertical slope (rise per horizontal metre) for a shot fired from height `oy` toward `dir`.
   * Prefers an enemy close to the line of fire within `reach`, so shooting down from a summit
   * finds bodies, not the ground in front of them; otherwise aims at the aim point (mouse) or
   * level. On flat ground the answer is 0, so the flat-world game plays exactly as before.
   */
  private shotSlope(ox: number, oy: number, oz: number, dir: number, reach: number, useAimPoint: boolean): number {
    const fx = Math.sin(dir);
    const fz = Math.cos(dir);
    let best: Enemy | null = null;
    let bestScore = Infinity;
    for (const e of this.enemies) {
      if (e.dead || e.spawning) continue;
      const dx = e.x - ox;
      const dz = e.z - oz;
      const along = dx * fx + dz * fz;
      if (along < 0.5 || along > reach) continue;
      const side = Math.abs(dx * fz - dz * fx);
      if (side > e.radius + 0.35 + along * 0.025) continue;
      const score = side + along * 0.02;
      if (score < bestScore) { bestScore = score; best = e; }
    }
    let k = 0;
    if (best) {
      const d = Math.max(1, Math.hypot(best.x - ox, best.z - oz));
      k = (this.enemyBand(best).mid - oy) / d;
    } else if (useAimPoint) {
      const d = Math.max(4, Math.hypot(this.aimPoint.x - ox, this.aimPoint.z - oz));
      k = (this.aimPoint.y - oy) / d;
    } else {
      // level with the ground ahead: a shot along a slope follows it instead of digging in
      const d = Math.min(reach, 10);
      k = (groundY(ox + fx * d, oz + fz * d) + 1.2 - oy) / d;
    }
    // flat ground still fires level; steep shots (down a cliff, up a tower) go up to ~80 degrees
    return solveSlope(k, reach);
  }

  /** The 3D world a shot flies through: props with heights, the terrain, the glass spires. */
  private readonly shotWorld: ShotWorld = {
    prop: (ox, oy, oz, dx, dz, slope, maxLen) => this.grid.rayHit3d(ox, oy, oz, dx, dz, slope, maxLen),
    terrain: (ox, oy, oz, dx, dz, slope, maxLen) => rayTerrain(getTerrain(), ox, oy, oz, dx, slope, dz, maxLen),
    spire: (ox, oz, dx, dz, maxLen) => {
      let best: { t: number; i: number } | null = null;
      this.stage.spires.forEach((sp, i) => {
        if (!sp.solid) return;
        const t = rayCircle({ x: ox, z: oz }, { x: dx, z: dz }, { x: sp.x, z: sp.z }, SPIRE_RADIUS);
        if (t !== null && t < maxLen && (!best || t < best.t)) best = { t, i };
      });
      return best;
    },
  };

  /**
   * Would the current weapon's shot stop on a prop or the terrain well short of the cursor? The
   * crosshair shows it (a red ring), the same trace the round will take.
   */
  private shotBlocked(): boolean {
    const id = this.arsenal.current;
    if (!id || id === 'hammer') return false;
    const def = WEAPONS[id];
    const drv = this.driving;
    const x = drv ? drv.st.x : this.p.x;
    const z = drv ? drv.st.z : this.p.z;
    const dir = drv ? this.rideAim : this.p.aim;
    const ox = x + Math.sin(dir) * 0.95;
    const oz = z + Math.cos(dir) * 0.95;
    const oy0 = groundY(x, z) + this.air.y + 1.2;
    const reach = def.hitscan ? def.range : def.speed * def.life;
    const slope0 = this.shotSlope(ox, oy0, oz, dir, reach, true);
    const oy = this.clearMuzzle(ox, oy0, oz, dir, slope0);
    const slope = oy === oy0 ? slope0 : this.shotSlope(ox, oy, oz, dir, reach, true);
    const want = Math.min(reach, Math.hypot(this.aimRaw.x - ox, this.aimRaw.z - oz));
    const tr = this.traceShot(ox, oy, oz, dir, slope, want, false);
    return tr.stop !== 'none' && tr.len < want - 1.5;
  }

  /** Where a shot fired from (ox, oy, oz) toward `dir` at `slope` stops within `reach`. */
  private traceShot(ox: number, oy: number, oz: number, dir: number, slope: number, reach: number, spires = true): ShotTrace {
    const w = spires ? this.shotWorld : (this.shotWorldNoSpires ??= { prop: this.shotWorld.prop, terrain: this.shotWorld.terrain });
    return traceShot(ox, oy, oz, Math.sin(dir), Math.cos(dir), slope, reach, w);
  }

  /**
   * A muzzle tucked against a ledge (CHAGY at a summit's edge, firing down) would hit the rock it
   * stands on: fire from the eye line instead. Returns the height to fire from.
   */
  private clearMuzzle(ox: number, oy: number, oz: number, dir: number, slope: number): number {
    const t = rayTerrain(getTerrain(), ox, oy, oz, Math.sin(dir), slope, Math.cos(dir), SHOT.muzzleBlockedWithin);
    return t !== null ? oy + SHOT.muzzleLift : oy;
  }

  /** Damage bonus for shooting down on a target (C5): +5% per metre above, from 3 m, up to +50%. */
  private highGround(shooterY: number, targetMid: number): number {
    return 1 + clamp((shooterY - targetMid - 3) * 0.05, 0, 0.5);
  }

  /**
   * Mouse aim (C1): the cursor ray picks an enemy body first, then the nearer of a prop (a wall,
   * a roof, a trunk, at its real height) and the terrain, then a stable point out in the sky.
   * `aimRaw` is that point; `aimPoint`, which sets how high shots go, eases toward it so sliding
   * the cursor off a ridge or past the horizon does not throw the shot up or down in one frame.
   */
  private aimFromCursor(dt = 0): boolean {
    const ray = this.raycaster.ray;
    const raw = this.aimRaw;
    let bestT = Infinity;
    const c = new THREE.Vector3();
    for (const e of this.enemies) {
      if (e.dead || e.spawning) continue;
      const b = this.enemyBand(e);
      c.set(e.x, b.mid, e.z);
      const r = e.radius + 0.35;
      const t = ray.origin.distanceTo(c);
      if (t < bestT && ray.distanceSqToPoint(c) < r * r) { bestT = t; raw.copy(c); }
    }
    if (bestT === Infinity) {
      const d = ray.direction;
      const hl = Math.hypot(d.x, d.z);
      const o = ray.origin;
      const terrainT = rayTerrain(getTerrain(), o.x, o.y, o.z, d.x, d.y, d.z, 260);
      // props: the same height-aware trace shots use (horizontal distance, so convert)
      const propH = hl > 1e-4 ? this.grid.rayHit3d(o.x, o.y, o.z, d.x / hl, d.z / hl, d.y / hl, 260 * hl) : null;
      const propT = propH !== null ? propH / hl : null;
      if (propT !== null && (terrainT === null || propT < terrainT)) {
        // a wall or roof: aim at the spot on it
        raw.copy(o).addScaledVector(d, propT);
      } else if (terrainT !== null && terrainT > 0) {
        raw.copy(o).addScaledVector(d, terrainT);
        raw.y += 1.0;
      } else {
        // the sky: a fixed distance out along the ray, so the shot height does not swing with
        // where a plane under CHAGY happens to cut it
        const t = hl > 1e-4 ? SHOT.skyDistance / hl : 120;
        raw.copy(o).addScaledVector(d, t);
        const floor = groundY(this.p.x, this.p.z) + 1;
        if (raw.y < floor) raw.y = floor;
      }
    }
    if (!Number.isFinite(raw.x) || !Number.isFinite(raw.y) || !Number.isFinite(raw.z)) return false;
    easeAim(this.aimPoint, raw, dt);
    return true;
  }

  /** Pitches and rolls a vehicle (and its rider) to sit flat on the slope under it, eased so a
   *  ridge does not snap the body. */
  private tiltToTerrain(o: THREE.Object3D, heading: number, dt: number): void {
    const hf = getTerrain();
    const x = o.position.x;
    const z = o.position.z;
    let pitch = 0;
    let roll = 0;
    if (hf.inPatch(x, z, 2)) {
      // sample over the wheelbase, not one cell, so the body follows the slope, not the gravel
      const s = 1.4;
      const fx = Math.sin(heading);
      const fz = Math.cos(heading);
      const rx = Math.cos(heading);
      const rz = -Math.sin(heading);
      pitch = -Math.atan((hf.heightAt(x + fx * s, z + fz * s) - hf.heightAt(x - fx * s, z - fz * s)) / (2 * s));
      roll = Math.atan((hf.heightAt(x + rx * s, z + rz * s) - hf.heightAt(x - rx * s, z - rz * s)) / (2 * s));
    }
    const ud = o.userData as { tp?: number; tr?: number };
    const k = damp(10, dt);
    ud.tp = (ud.tp ?? 0) + (pitch - (ud.tp ?? 0)) * k;
    ud.tr = (ud.tr ?? 0) + (roll - (ud.tr ?? 0)) * k;
    o.rotation.order = 'YXZ';
    o.rotation.set(ud.tp, heading, ud.tr);
  }

  /** Starts what a new cinematic moment asks of the HUD and audio (camera and clock read the
   *  director every frame). */
  private playMoment(m: Moment | null): void {
    if (!m) return;
    if (m.kind === 'summit') {
      this.hud.showBanner(m.title, m.sub, false, 3200);
      this.audio.pickup();
    } else if (m.kind === 'longShot') {
      this.hud.showBanner(m.title, m.sub, false, 1700);
      this.audio.kill();
      this.shakeAmt = Math.max(this.shakeAmt, 0.18);
    } else if (m.kind === 'dive') {
      this.audio.dash();
    }
  }

  private liftToGround(): void {
    const hf = getTerrain();
    for (const o of this.gr.scene.children) {
      if (o === this.stage.group || o.userData.noGround || (o as THREE.Light).isLight && !(o as THREE.PointLight).isPointLight || (o as THREE.Camera).isCamera) continue;
      const ud = o.userData as { gBase?: number; gOut?: number };
      const base = ud.gOut !== undefined && o.position.y === ud.gOut ? (ud.gBase ?? 0) : o.position.y;
      const gy = hf.inPatch(o.position.x, o.position.z) ? hf.heightAt(o.position.x, o.position.z) : 0;
      o.position.y = base + gy;
      ud.gBase = base;
      ud.gOut = o.position.y;
    }
  }

  private materialize(id: WeaponId): void {
    if (!isUnlocked(id, this.wavesCleared)) {
      this.hud.toast(`${WEAPONS[id].name} LOCKED · REACH TIER ${WEAPONS[id].unlockAfterWave} (${TIER_KILLS[WEAPONS[id].unlockAfterWave]} KILLS)`, 2200);
      this.audio.empty();
      return;
    }
    const res = this.arsenal.materialize(id, this.debt, this.wavesCleared);
    if (!res) return;
    this.removeHeld();
    const mesh = createWeaponMesh(id);
    this.weaponAnchor(id).add(mesh);
    mesh.visible = false;
    this.held = mesh;
    this.chagy.draw();
    this.audio.materialize(id);
    this.audio.swarmShimmer();
    const col = WEAPONS[id].color;
    // fragments of light stream in from the air, assemble in his hand, and the world dims for a heartbeat
    this.dimT = 0.45;
    this.arsenal.cooldown = Math.max(this.arsenal.cooldown, 0.4);
    const anchor = this.weaponAnchor(id);
    this.fx.ring(this.p.x, this.p.z, col, 2.6, 0.5);
    this.tmpV.set(this.p.x, 1.3, this.p.z);
    this.fx.swarm(46, col, this.tmpV, () => anchor.getWorldPosition(this.handPos), 0.42, 3.6, () => {
      if (this.held !== mesh) return;
      mesh.visible = true;
      this.materializer.materialize(mesh, 0.25);
      this.audio.weaponClick();
      anchor.getWorldPosition(this.handPos);
      this.fx.ring(this.handPos.x, this.handPos.z, 0xffffff, 1.8, 0.3);
      this.fx.burst(this.handPos.x, this.handPos.y, this.handPos.z, col, 16, 6, 0.4, 0.2, 0, 0.3);
    });
    if (res.backlash) this.triggerBacklash();
  }

  private removeHeld(): void {
    if (this.held) {
      this.held.parent?.remove(this.held);
      disposeWeapon(this.held);
      this.held = null;
    }
  }

  private onWeaponEmpty(): void {
    const mesh = this.held;
    this.held = null;
    if (mesh) this.materializer.dematerialize(mesh, () => { mesh.parent?.remove(mesh); disposeWeapon(mesh); }, 0.3);
    this.hud.toast('WEAPON DEMATERIALIZED', 1400);
    this.audio.empty();
  }

  private addDebt(n: number): void {
    if (this.debt.add(n * this.social.mods.debtGain)) this.triggerBacklash();
  }

  // =====================================================================
  // weapons and bullets
  // =====================================================================

  private bulletMat(color: number, echo: boolean): THREE.MeshBasicMaterial {
    const key = `${color}:${echo}`;
    let m = this.bulletMats.get(key);
    if (!m) {
      m = new THREE.MeshBasicMaterial({
        color: new THREE.Color(echo ? look.echoShotHex : color).multiplyScalar(echo ? 2.2 : 3.2),
        transparent: echo,
        opacity: echo ? 0.75 : 1,
        blending: echo ? THREE.AdditiveBlending : THREE.NormalBlending,
      });
      this.bulletMats.set(key, m);
    }
    return m;
  }

  private acquireBullet(color: number, echo: boolean, scale: number): THREE.Mesh {
    let m = this.bulletPool.pop();
    if (!m) {
      m = new THREE.Mesh(this.bulletGeo, this.bulletMat(color, echo));
      m.userData.noGround = true; // bullets carry their own world height
      this.gr.scene.add(m);
    }
    m.material = this.bulletMat(color, echo);
    m.scale.setScalar(scale);
    m.visible = true;
    return m;
  }

  private releaseBullet(b: Bullet): void {
    b.mesh.visible = false;
    this.bulletPool.push(b.mesh);
  }

  /** Spawn the shots of a weapon from (x,z) in direction dir. Used for both CHAGY and his echo. */
  private fireWeapon(id: WeaponId, x: number, z: number, dir: number, echo: boolean): void {
    const def = WEAPONS[id];
    const mult = damageDealtMultiplier(this.debt.stage()) * (echo ? ECHO_DAMAGE_MULT : 1);
    // CHAGY's own Visor Laser leaves his goggles; everything else leaves the weapon muzzle
    const fromEyes = id === 'laser' && !echo;
    const eye = fromEyes ? this.eyeWorld(this.eyeTmp) : null;
    const ox = eye ? eye.x : x + Math.sin(dir) * 0.95;
    const oz = eye ? eye.z : z + Math.cos(dir) * 0.95;
    this.audio.shoot(id, echo);
    (echo ? this.echo : this.chagy).shoot(id);
    if (!echo) {
      const k = { pistol: 0.12, scatter: 0.42, lance: 0.5, laser: 0.03, hammer: 0.08, seeker: 0.35, sniper: 0.6 }[id];
      this.kickX -= Math.sin(dir) * k;
      this.kickZ -= Math.cos(dir) * k;
    }
    // The flash, its light and the sniper's trace leave the weapon's real tip when the model is in hand.
    // Only looks move: the shots below still start at (ox, oz), so range, hits and the Daily Challenge are unchanged.
    const tip = !echo && !fromEyes && this.muzzleTipWorld(id, this.tipTmp) ? this.tipTmp : null;
    if (!fromEyes) this.fx.burst(tip ? tip.x : ox, tip ? tip.y : 1.2, tip ? tip.z : oz, echo ? look.echoShotHex : def.color, id === 'laser' ? 1 : 5, 4, 0.18, 0.14, 0, 0.1);
    if (!echo) {
      // muzzle flash lights the ground, a shell spins out, the camera kicks, nearby civilians bolt
      this.muzzleT = 1;
      this.muzzleAtOk = tip !== null;
      if (tip) this.muzzleAt.copy(tip);
      this.muzzle.color.setHex(def.color);
      if (id !== 'laser') this.fx.burst(x + Math.cos(dir) * 0.35, 1.15, z - Math.sin(dir) * 0.35, 0xffd27a, 1, 3.2, 0.7, 0.07, 14, 1.4);
      this.shakeAmt = Math.max(this.shakeAmt, id === 'scatter' ? 0.2 : id === 'lance' ? 0.28 : id === 'pistol' ? 0.05 : id === 'hammer' ? 0.45 : id === 'sniper' ? 0.34 : 0.02);
      this.alerts.push({ x, z, r: id === 'laser' ? 10 : id === 'hammer' ? 14 : id === 'sniper' ? 34 : 22 });
    }

    if (id === 'hammer') {
      this.fireHammer(x, z, dir, def.damage * mult, def.range, def.spread, echo);
      return;
    }
    // the muzzle's world height: on the ground, in the air, or on a summit
    const oy0 = eye ? eye.y : groundY(x, z) + (echo ? 0 : this.air.y) + 1.2;
    const reach = def.hitscan ? def.range : def.speed * def.life;
    const slope0 = this.shotSlope(ox, oy0, oz, dir, reach, !this.input.touchMode && !echo);
    const oy = eye ? oy0 : this.clearMuzzle(ox, oy0, oz, dir, slope0);
    const slope = oy === oy0 ? slope0 : this.shotSlope(ox, oy, oz, dir, reach, !this.input.touchMode && !echo);
    if (def.hitscan) {
      this.fireBeam(def.color, ox, oz, dir, def.damage * mult, def.range, echo, oy, slope, fromEyes);
      return;
    }
    if (id === 'sniper') this.sniperTracer(ox, oy, oz, dir, slope, reach, echo, tip);
    for (let i = 0; i < def.pellets; i++) {
      const a = dir + (def.pellets > 1 ? lerp(-def.spread / 2, def.spread / 2, i / (def.pellets - 1)) + (this.rng.next() - 0.5) * 0.06 : (this.rng.next() - 0.5) * def.spread * 2);
      const mesh = this.acquireBullet(def.color, echo, id === 'lance' ? 1.6 : id === 'scatter' ? 0.7 : id === 'seeker' ? 1.3 : id === 'sniper' ? 1.5 : 1);
      mesh.position.set(ox, oy, oz);
      mesh.rotation.order = 'YXZ';
      mesh.rotation.set(-Math.atan(slope), a, 0);
      this.bullets.push({
        mesh, x: ox, y: oy, vy: slope * def.speed, oy, z: oz, vx: Math.sin(a) * def.speed, vz: Math.cos(a) * def.speed, life: def.life,
        dmg: def.damage * mult, pierce: def.pierce, hit: new Set(), echo, hostile: false, debt: 0, r: id === 'lance' ? 0.3 : 0.18,
        homing: id === 'seeker',
        weapon: id,
      });
    }
  }

  /**
   * The Fracture Hammer: a close-range shockwave swept through an arc in front of CHAGY. Every
   * enemy caught inside both the range and the half-angle (`spread`, used as a half-angle here
   * rather than a projectile spread) takes damage and a heavy knockback, same as a brute's slam.
   */
  private fireHammer(x: number, z: number, dir: number, dmg: number, range: number, halfAngle: number, echo: boolean): void {
    this.fx.ring(x, z, echo ? look.echoShotHex : WEAPONS.hammer.color, range, 0.3);
    this.stage.grass.addBurn(x, z, range * 0.8, 0.6);
    for (const e of this.enemies) {
      if (e.dead || e.spawning) continue;
      const ddx = e.x - x;
      const ddz = e.z - z;
      const d = Math.hypot(ddx, ddz);
      if (d > range + e.radius) continue;
      // a shockwave rolls along the ground: it cannot reach up or down a cliff
      if (Math.abs(this.enemyBand(e).lo + 0.3 - groundY(x, z)) > 2.2) continue;
      const a = Math.atan2(ddx, ddz);
      if (Math.abs(wrapAngle(a - dir)) > halfAngle) continue;
      this.damageEnemy(e, dmg, d > 0.01 ? ddx / d : 0, d > 0.01 ? ddz / d : 1, echo, 2.4);
    }
    if (!echo) this.audio.slam();
  }

  private fireBeam(color: number, ox: number, oz: number, dir: number, dmg: number, range: number, echo: boolean, oy = 1.2, slope = 0, fromEyes = false): void {
    const dx = Math.sin(dir);
    const dz = Math.cos(dir);
    // props (with their heights), the terrain and the spires, in one trace
    const tr = this.traceShot(ox, oy, oz, dir, slope, range);
    const len = tr.len;
    const hitSpire: GlassSpire | null = tr.stop === 'spire' ? this.stage.spires[tr.spire] : null;
    const hitRock = tr.stop === 'terrain';
    const ex = ox + dx * len;
    const ez = oz + dz * len;
    // a laser cuts a glowing scar through the grass, where it skims the ground or lands on it
    for (const d of burnAlong(ox, oy, oz, dx, dz, slope, len, groundY, 1.4, 1.7, hitRock || tr.stop === 'none')) this.stage.grass.addBurn(ox + dx * d, oz + dz * d, 0.8, 0.92);
    if (hitSpire) this.shatterSpire(hitSpire, ex, ez, dx, dz);
    const ey = oy + slope * len;
    if (hitRock) this.fx.burst(ex, ey - groundY(ex, ez), ez, 0xffd27a, 2, 3, 0.2, 0.1);
    if (fromEyes) {
      // one unbroken cyan stream from the goggles; the impact spits sparks
      this.visorBeams.pulse(this.beamA.set(ox, oy, oz), this.beamB.set(ex, ey, ez), 0.075);
      if (this.rng.chance(0.5)) this.fx.burst(ex, ey - groundY(ex, ez), ez, 0x7ff8ff, 2, 3.5, 0.18, 0.08);
    } else {
      this.fx.beam(ox, oz, ex, ez, echo ? look.echoShotHex : color, echo ? 0.1 : 0.16, 0.09, 1.2, oy, ey);
    }
    for (const e of this.enemies) {
      if (e.dead || e.spawning) continue;
      if (distToSegment(e, { x: ox, z: oz }, { x: ex, z: ez }) < e.radius + 0.15) {
        const t = Math.hypot(e.x - ox, e.z - oz);
        const by = oy + slope * t;
        const band = this.enemyBand(e);
        if (by < band.lo || by > band.hi) continue;
        this.damageEnemy(e, dmg * this.highGround(oy, band.mid), dx, dz, echo, 0.4);
      }
    }
  }

  /** The Horizon Rail's tracer: a hot white line to wherever the round will stop, that fades. */
  private sniperTracer(ox: number, oy: number, oz: number, dir: number, slope: number, reach: number, echo: boolean, tip: THREE.Vector3 | null = null): void {
    const dx = Math.sin(dir);
    const dz = Math.cos(dir);
    const len = this.traceShot(ox, oy, oz, dir, slope, reach).len;
    const ex = ox + dx * len;
    const ez = oz + dz * len;
    const ey = oy + slope * len;
    // the trace starts at the rifle's tip, unless the target is closer than that (then it starts where the shot does)
    const along = tip ? (tip.x - ox) * dx + (tip.z - oz) * dz : 0;
    const fromTip = tip !== null && along > -0.2 && along < len - 0.3;
    const sx = fromTip ? tip!.x : ox, sz = fromTip ? tip!.z : oz, sy = fromTip ? tip!.y : oy;
    this.fx.beam(sx, sz, ex, ez, echo ? look.echoShotHex : 0xfff6d0, 0.05, 0.4, 1.2, sy, ey);
    this.fx.beam(sx, sz, ex, ez, echo ? look.echoShotHex : 0xffc860, 0.16, 0.22, 1.2, sy, ey);
  }

  /**
   * Where the held weapon's barrel ends, in the world, for the shot's flash and trace. Null when no
   * model is in hand yet (still materializing) or the tip is somewhere implausible (a half-built
   * pose), so the old fixed spot is used instead.
   */
  private muzzleTipWorld(id: WeaponId, out: THREE.Vector3): boolean {
    const h = this.held;
    if (!h || !h.visible || h.name !== `weapon-${id}`) return false;
    h.updateWorldMatrix(true, false);
    out.copy(weaponMuzzle(id)).applyMatrix4(h.matrixWorld);
    return Math.hypot(out.x - this.p.x, out.z - this.p.z) < 3.2 && out.y > 0.3 && out.y < 4;
  }

  /**
   * Compiles the weapon shader once while the title screen is idle, so the first weapon drawn in a
   * run does not stall a frame on a slow phone. Every weapon material shares one program (same
   * parameters and cache key), so a single model covers all six.
   */
  private warmWeaponShaders(): void {
    if (this.weaponsWarm || this.weaponWarmProbe || this.phase !== 'title') return;
    this.weaponsWarm = true;
    const probe = buildWeapon('pistol', false);
    probe.position.set(0, -200, 0);
    this.weaponWarmProbe = probe;
    this.gr.scene.add(probe);
    try { this.gr.warmCompile(); } catch { /* a failed warm-up only means the first weapon compiles when it is drawn, as before */ }
    // out of the scene again once compiled, but never disposed (see weaponWarmProbe)
    this.gr.scene.remove(probe);
  }

  /** Rift Seeker: bend velocity gently toward the nearest live enemy within range, each tick. */
  private steerSeeker(b: Bullet, dt: number): void {
    let best: Enemy | null = null;
    let bestD = 11;
    for (const e of this.enemies) {
      if (e.dead || e.spawning || b.hit.has(e)) continue;
      const d = Math.hypot(e.x - b.x, e.z - b.z);
      if (d < bestD) { bestD = d; best = e; }
    }
    if (!best) return;
    const speed = Math.hypot(b.vx, b.vz) || 1;
    const wantX = (best.x - b.x) / (bestD || 1);
    const wantZ = (best.z - b.z) / (bestD || 1);
    const turn = Math.min(1, dt * 5.5);
    const nx = b.vx / speed + (wantX - b.vx / speed) * turn;
    const nz = b.vz / speed + (wantZ - b.vz / speed) * turn;
    const l = Math.hypot(nx, nz) || 1;
    b.vx = (nx / l) * speed;
    b.vz = (nz / l) * speed;
    // and up or down the slope toward the body
    const wantVy = ((this.enemyBand(best).mid - b.y) / Math.max(1, bestD)) * speed;
    b.vy += (wantVy - b.vy) * turn;
  }

  private updateBullets(dt: number, wdt: number): void {
    const p = this.p;
    const remaining: Bullet[] = [];
    for (const b of this.bullets) {
      let alive = true;
      const bdt = b.hostile ? wdt : dt;
      if (b.homing) this.steerSeeker(b, bdt);
      const dist = Math.hypot(b.vx, b.vz) * bdt;
      const steps = Math.max(1, Math.ceil(dist / 0.45));
      const sdt = bdt / steps;
      for (let s = 0; s < steps && alive; s++) {
        b.x += b.vx * sdt;
        b.z += b.vz * sdt;
        b.y += b.vy * sdt;
        // the terrain stops shots: a ridge is cover (C2)
        const gy = groundY(b.x, b.z);
        if (b.y < gy + 0.05) {
          alive = false;
          this.fx.burst(b.x, 0.15, b.z, 0xc9a27a, 5, 3.5, 0.35, 0.14);
          if (gy < 0.05 && !b.hostile && this.rng.chance(0.5)) this.decals.add('pit', b.x, b.z, this.rng.next() * 3, 0.45);
          break;
        }
        // props have heights: a shot over a rock or a roof flies on
        if (this.grid.blockedAt(b.x, b.y, b.z, 0.05)) {
          alive = false;
          this.fx.burst(b.x, 1.1, b.z, 0xaadddd, 4, 4, 0.25, 0.12);
          if (!b.hostile && this.rng.chance(0.5)) this.decals.add('pit', b.x, b.z, this.rng.next() * 3, 0.45);
          break;
        }
        if (!alive) break;
        for (const sp of this.stage.spires) {
          if (sp.solid && Math.hypot(b.x - sp.x, b.z - sp.z) < SPIRE_RADIUS * 0.95) {
            if (!b.hostile) {
              const l = Math.hypot(b.vx, b.vz) || 1;
              this.shatterSpire(sp, b.x, b.z, b.vx / l, b.vz / l);
            } else this.fx.burst(b.x, 1.2, b.z, 0xffd27a, 4, 4, 0.25, 0.12);
            alive = false;
            break;
          }
        }
        if (!alive) break;
        if (!inWorld(b.x, b.z, -3)) { alive = false; break; }
        if (b.hostile && this.shield > 0 && !p.dead && Math.hypot(b.x - p.x, b.z - p.z) < 1.75) {
          // Aegis throws it back, harder
          b.hostile = false;
          b.vx *= -1.25;
          b.vz *= -1.25;
          b.vy *= -1.25;
          b.oy = b.y;
          b.dmg *= 1.6;
          b.echo = false;
          b.life = 1.4;
          b.pierce = 0;
          b.r = 0.3;
          b.hit.clear();
          b.mesh.material = this.bulletMat(0x4da3ff, false);
          b.mesh.rotation.y = Math.atan2(b.vx, b.vz);
          this.shield = Math.max(0, this.shield - 3);
          this.shieldFx.flare();
          this.audio.shieldHit();
          this.stats.reflected++;
          this.fx.burst(b.x, 1.2, b.z, 0x4da3ff, 8, 5, 0.3, 0.16);
          continue;
        }
        if (b.hostile && b.atAlly) {
          // a shot at a taunting PAKO: it can hit him (his shield first)
          const pos = this.tauntTarget(b.atAlly);
          if (pos && Math.hypot(b.x - pos.x, b.z - pos.z) < 0.7 + b.r && b.y > groundY(pos.x, pos.z) - 0.4 && b.y < groundY(pos.x, pos.z) + 2.4) {
            this.hurtAlly(b.atAlly, b.dmg, b.x - b.vx, b.z - b.vz);
            alive = false;
            continue;
          }
        }
        if (b.hostile) {
          const feet = groundY(p.x, p.z) + this.air.y;
          if (!p.dead && b.y > feet - 0.4 && b.y < feet + 2.1 && Math.hypot(b.x - p.x, b.z - p.z) < PLAYER_RADIUS + b.r) {
            this.hurtPlayer(b.dmg, b.debt, b.x - b.vx, b.z - b.vz, 3);
            alive = false;
          }
        } else {
          for (const e of this.enemies) {
            if (e.dead || e.spawning || b.hit.has(e)) continue;
            if (Math.hypot(b.x - e.x, b.z - e.z) < e.radius + b.r) {
              const band = this.enemyBand(e);
              if (b.y < band.lo - b.r || b.y > band.hi + b.r) continue;
              b.hit.add(e);
              const l = Math.hypot(b.vx, b.vz) || 1;
              const hg = this.highGround(b.oy, band.mid);
              if (hg > 1.05) this.fx.burst(e.x, band.mid - groundY(e.x, e.z) + 0.4, e.z, 0xffd27a, 4, 3, 0.3, 0.12);
              this.damageEnemy(e, b.dmg * hg, b.vx / l, b.vz / l, b.echo, b.pierce > 5 ? 0.5 : 1);
              if (e.dead && b.weapon === 'sniper' && !b.echo) this.playMoment(this.moments.onSniperKill(Math.hypot(e.x - p.x, e.z - p.z), b.oy - band.mid, e.x, e.z));
              if (b.pierce <= 0) { alive = false; break; }
              b.pierce--;
            }
          }
        }
      }
      b.life -= bdt;
      if (alive && b.life > 0) {
        b.mesh.position.set(b.x, b.y, b.z);
        remaining.push(b);
      } else {
        this.releaseBullet(b);
      }
    }
    this.bullets = remaining;
  }

  // =====================================================================
  // Echo Shadow
  // =====================================================================

  private updateEcho(dt: number): void {
    // replay recorded actions that have come due
    for (const ev of this.echoLog.drainDue(this.time)) this.playEcho(ev);

    // echo strike: while an echoed dash is active the shadow cuts through anything it touches
    const pose = this.replay.readDelayed(ECHO_DELAY);
    if (pose && this.strikeT > 0) {
      this.strikeT -= dt;
      const mult = damageDealtMultiplier(this.debt.stage()) * ECHO_DAMAGE_MULT;
      for (const e of this.enemies) {
        if (e.dead || e.spawning || this.strikeHit.has(e)) continue;
        if (Math.hypot(pose.x - e.x, pose.z - e.z) < ECHO_STRIKE_RADIUS + e.radius) {
          this.strikeHit.add(e);
          if (e.invuln > 0) continue;
          this.stats.echoStrikes++;
          const l = Math.hypot(e.x - pose.x, e.z - pose.z) || 1;
          this.damageEnemy(e, ECHO_STRIKE_DAMAGE * mult, (e.x - pose.x) / l, (e.z - pose.z) / l, true, 1.8);
          e.stun = Math.max(e.stun, e.kind === 'maru' ? 0 : 0.5);
          this.fx.ring(e.x, e.z, look.echoFxHex, 3, 0.4);
          this.fx.burst(e.x, 1, e.z, look.echoFxHex, 18, 7, 0.5, 0.2);
          this.audio.echoPing();
          this.hitstop = Math.max(this.hitstop, 0.05);
        }
      }
    }
    this.updateEchoVisual(dt, this.powers.isActive('echo'));
  }

  private playEcho(ev: EchoEvent): void {
    if (ev.kind === 'dash') {
      this.strikeT = ECHO_STRIKE_WINDOW;
      this.strikeHit.clear();
      this.fx.ring(ev.x, ev.z, look.echoFxHex, 2.4, 0.35);
      this.audio.dash();
      this.addDebt(ECHO_DASH_DEBT);
      return;
    }
    if (!ev.weapon) return;
    this.stats.echoShots++;
    this.fireWeapon(ev.weapon, ev.x, ev.z, ev.dir, true);
    if (ev.weapon !== 'laser' && this.time - this.lastEchoPing > 0.12) { this.audio.echoPing(); this.lastEchoPing = this.time; }
    this.addDebt(WEAPONS[ev.weapon].echoDebt);
  }

  private updateEchoVisual(dt: number, visible: boolean): void {
    // the shadow only exists while the Echo Shadow power-up runs (and on the title screen)
    this.echoAlpha += ((visible ? 1 : 0) - this.echoAlpha) * damp(visible ? 8 : 5, dt);
    if (this.echoAlpha < 0.03) {
      this.echo.setOpacity(0);
      this.ghost.setOpacity(0);
      return;
    }
    const pose: Pose | null = this.replay.readDelayed(ECHO_DELAY);
    if (!pose) return;
    const d01 = this.debt.normalized();
    const stage = this.debt.stage();
    this.echo.place(pose.x, pose.z, pose.facing);
    this.echo.animate(dt, pose.speed, pose.dashing, false);
    this.echo.setEchoTint(d01);
    this.echo.setOpacity((0.38 + 0.1 * Math.sin(this.clock * 6) + (pose.dashing ? 0.25 : 0)) * this.echoAlpha);
    if (pose.dashing && this.rng.chance(0.8)) this.fx.mote(pose.x, 0.4 + this.rng.next() * 1.3, pose.z, look.echoFxHex, 0.2, 0.6);
    // from FRACTURE onwards a second, older ghost shows up, a full second behind
    const g = this.replay.readDelayed(ECHO_DELAY * 2);
    if (g && stage >= 2 && visible && this.gr.quality === 'high') {
      this.ghost.place(g.x, g.z, g.facing);
      this.ghost.animate(dt, g.speed, g.dashing, false);
      this.ghost.setOpacity((stage === 2 ? 0.16 : 0.28) * (0.7 + 0.3 * Math.sin(this.clock * 17)) * this.echoAlpha);
    } else {
      this.ghost.setOpacity(0);
    }
  }

  // =====================================================================
  // enemies
  // =====================================================================

  private readonly ctx: EnemyContext = {
    player: this.p,
    time: 0,
    rng: this.rng,
    fx: this.fx,
    audio: this.audio,
    fireBullet: (x, z, dir, speed, damage, debt, color = 0xff3b5c) => {
      // aimed at CHAGY's chest, wherever he stands (or at PAKO's, while he taunts this robot);
      // a robot with no line of sight holds fire (C3)
      const oy = groundY(x, z) + 1.3;
      const ally = this.ctxAlly;
      const tgt = ally ? this.ctxAllyPos : this.p;
      const ty = ally ? groundY(tgt.x, tgt.z) + 1.2 : this.playerChestY();
      if (!lineOfSight(getTerrain(), x, oy, z, tgt.x, ty, tgt.z)) return;
      const d = Math.max(1, Math.hypot(tgt.x - x, tgt.z - z));
      const slope = clamp((ty - oy) / d, -SHOT.slopeMax, SHOT.slopeMax);
      // a wall or a tree between them is cover too: hold fire rather than shoot the prop
      const wall = this.grid.rayHit3d(x, oy, z, (tgt.x - x) / d, (tgt.z - z) / d, slope, d - 0.8);
      if (wall !== null) return;
      const mesh = this.acquireBullet(color, false, 0.9);
      mesh.position.set(x, oy, z);
      mesh.rotation.order = 'YXZ';
      mesh.rotation.set(-Math.atan(slope), dir, 0);
      this.bullets.push({ mesh, x, y: oy, vy: slope * speed, oy, z, vx: Math.sin(dir) * speed, vz: Math.cos(dir) * speed, life: 4, dmg: damage, pierce: 0, hit: new Set(), echo: false, hostile: true, debt, r: 0.28, atAlly: ally ?? undefined });
    },
    // slams and lunges are ground attacks: they pass underneath a player who is clear of the ground
    // (bullets are not, they go through hurtPlayer directly and still hit)
    damagePlayer: (damage, debt, fx, fz, knock) => {
      // a taunted robot's slams and lunges land on PAKO
      if (this.ctxAlly === MISSION_TARGET) return; // a point on the ground feels nothing
      if (this.ctxAlly) { this.hurtAlly(this.ctxAlly, damage, fx, fz); return; }
      if (this.air.clearsGround && !this.p.dead) { this.onAirDodge(); return; }
      // a slam or lunge cannot reach up or down a cliff face
      if (Math.abs(groundY(fx, fz) - groundY(this.p.x, this.p.z)) > 2.2) return;
      this.hurtPlayer(damage, debt, fx, fz, knock);
    },
    spawn: (kind, x, z) => this.spawnEnemy(kind, x, z),
    announce: (title, sub) => {
      this.hud.showBanner(title, sub, true, 2200);
      if (title.startsWith('MARU') && title !== 'MARU CALLS') this.earnPower('BOSS PHASE');
    },
    shake: (a) => { this.shakeAmt = Math.max(this.shakeAmt, a); },
    playerDistanceTo: (x, z) => (this.ctxAlly ? Math.hypot(this.ctxAllyPos.x - x, this.ctxAllyPos.z - z) : Math.hypot(this.p.x - x, this.p.z - z)),
    blocked: (x, z, r) => this.grid.blocked(x, z, r),
    nav: null,
    navBudget: undefined,
  };

  private spawnEnemy(kind: EnemyKind, x?: number, z?: number, mode: 'patrol' | 'hunt' = 'hunt', hpMul = 1): Enemy {
    let sx = x;
    let sz = z;
    const p = this.p;
    if (sx === undefined || sz === undefined) {
      // out of sight: on a ring around the player, on open ground
      for (let tries = 0; tries < 20; tries++) {
        const a = this.rng.next() * Math.PI * 2;
        const r = 30 + this.rng.next() * 12;
        sx = p.x + Math.cos(a) * r;
        sz = p.z + Math.sin(a) * r;
        if (inWorld(sx, sz, 4) && !this.grid.blocked(sx, sz, 1.6) && standable(getTerrain(), sx, sz)) break;
      }
    }
    const pos = { x: clamp(sx ?? 0, -WORLD_HALF + 2, WORLD_HALF - 2), z: clamp(sz ?? 0, -WORLD_HALF + 2, WORLD_HALF - 2) };
    if (kind !== 'drone') this.grid.resolve(pos, ENEMY_RADIUS[kind]);
    const hpScale = (1 + 0.08 * this.tier) * hpMul;
    const e = new Enemy(kind, pos.x, pos.z, hpScale, this.rng, this.social.mods.bossHp);
    e.mode = mode;
    this.enemies.push(e);
    this.gr.scene.add(e.group);
    if (Math.hypot(e.x - p.x, e.z - p.z) < 40) {
      this.fx.ring(e.x, e.z, 0xff3b5c, kind === 'maru' ? 6 : 2.2, 0.8);
      this.fx.burst(e.x, 0.3, e.z, 0xff3b5c, kind === 'maru' ? 40 : 8, 5, 0.7, 0.2, -1);
      this.audio.spawn();
    }
    return e;
  }

  private updateEnemies(dt: number): void {
    this.ctx.time = this.time;
    this.ctx.nav = this.debugNavOff ? null : this.navSvc.navigator;
    this.ctx.navBudget = this.navSvc.budget;
    const live = this.enemies;
    const prev = this.enemyPrev;
    prev.length = 0;
    this.ctxAlly = null;
    this.ctx.player = this.p;
    for (const e of live) {
      prev.push(e.x, e.z);
      if (!e.dead) {
        // taunted by PAKO: for this robot, PAKO is the one to chase, shoot and hit
        const t = this.taunted.get(e);
        const ally = t && t.until > this.time ? this.tauntTarget(t.by) : null;
        if (ally) {
          this.ctxAlly = t!.by;
          this.ctxAllyPos.x = ally.x;
          this.ctxAllyPos.z = ally.z;
          this.ctx.player = this.ctxAllyPos;
          e.mode = 'hunt';
        } else if (t) this.taunted.delete(e);
        else if (e.script?.target && Math.hypot(e.x - this.p.x, e.z - this.p.z) > 8) {
          // a contract's enemy heads for its point (the line, the convoy) until CHAGY is close
          this.ctxAlly = MISSION_TARGET;
          this.ctxAllyPos.x = e.script.target.x;
          this.ctxAllyPos.z = e.script.target.z;
          this.ctx.player = this.ctxAllyPos;
          e.mode = 'hunt';
        }
        try {
          updateEnemy(e, this.ctx, insideAny(e.x, e.z, this.riftZones) ? dt * 0.6 : dt);
        } finally {
          // always hand CHAGY back, or one throw would point every robot at PAKO from then on
          this.ctxAlly = null;
          this.ctx.player = this.p;
        }
      }
    }
    // separation so crowds do not stack into one body
    for (let i = 0; i < live.length; i++) {
      const a = live[i];
      if (a.dead) continue;
      for (let j = i + 1; j < live.length; j++) {
        const b = live[j];
        if (b.dead) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        const min = (a.radius + b.radius) * 0.85;
        if (d < min && d > 0.0001) {
          const push = ((min - d) / 2) * Math.min(1, dt * 10);
          const wa = a.kind === 'maru' ? 0 : isHeavy(a.kind) ? 0.3 : 1;
          const wb = b.kind === 'maru' ? 0 : isHeavy(b.kind) ? 0.3 : 1;
          a.x -= (dx / d) * push * wa; a.z -= (dz / d) * push * wa;
          b.x += (dx / d) * push * wb; b.z += (dz / d) * push * wb;
        }
      }
      if (a.kind !== 'drone' && a.kind !== 'maru') {
        this.grid.resolve(a, a.radius);
      }
      // walkers keep to slopes they can climb; drones fly over everything
      if (a.kind !== 'drone') this.fence(a, prev[i * 2], prev[i * 2 + 1]);
    }
    // patrols left far behind are folded away so the world stays cheap
    const p = this.p;
    for (const e of live) {
      if (!e.dead && e.kind !== 'maru' && e.mode === 'patrol' && Math.hypot(e.x - p.x, e.z - p.z) > 115) {
        e.dead = true;
        this.retire(e);
      }
    }
    this.enemies = live.filter((e) => !e.dead);
  }

  /** Remove an enemy from the scene and free its GPU resources. */
  private retire(e: Enemy): void {
    this.gr.scene.remove(e.group);
    e.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      // GLB enemies share one geometry between all their clones, so only their own materials are freed
      if (!m.userData.sharedGeometry) m.geometry.dispose();
      // skinned box robots own a bone texture each (render/enemyRig.ts)
      if ((m as THREE.SkinnedMesh).isSkinnedMesh) (m as THREE.SkinnedMesh).skeleton.dispose();
      const mat = m.material as THREE.Material | THREE.Material[];
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat.dispose();
    });
  }

  /** Defeated enemies do not vanish: they fall, tumble or break apart first. */
  private updateCorpses(dt: number): void {
    const keep: { e: Enemy; t: number; dur: number }[] = [];
    for (const c of this.corpses) {
      c.t += dt;
      const k = Math.min(1, c.t / c.dur);
      const e = c.e;
      const ease = 1 - (1 - k) * (1 - k);
      const m = e.model.group;
      if (e.kind === 'drone') {
        m.rotation.z = k * 5.5;
        m.rotation.x = k * 2.4;
        e.group.position.y = Math.max(0.15, e.stats.hover * (1 - k * k));
      } else if (e.kind === 'maru') {
        m.rotation.y += dt * (3 + 12 * k);
        e.group.position.y = e.stats.hover + k * 0.8;
        e.group.position.x = e.x + (Math.random() - 0.5) * 0.25 * (1 - k);
      } else {
        m.rotation.x = -ease * 1.35;
        e.group.position.y = -ease * 0.12;
        e.group.position.x = e.x + e.kx * 0.04 * ease;
        e.group.position.z = e.z + e.kz * 0.04 * ease;
      }
      e.group.scale.setScalar(1 - smoothstep(0.72, 1, k));
      e.flash = 1 - k;
      e.applyFlash();
      if (k >= 1) this.retire(e);
      else keep.push(c);
    }
    this.corpses = keep;
  }

  private damageEnemy(e: Enemy, dmg: number, dirX: number, dirZ: number, echo: boolean, knock: number, source: 'player' | string = 'player'): void {
    if (e.dead || e.spawning || e.invuln > 0) return;
    const r = applyDamage(e.hp, dmg * this.social.mods.damageDealt);
    e.hp = r.hp;
    e.flash = 1;
    e.stagger = 1;
    const heavy = isHeavy(e.kind);
    if (!heavy) { e.kx += dirX * 5 * knock; e.kz += dirZ * 5 * knock; }
    this.fx.spray(e.x, 1.1, e.z, dirX, dirZ, echo ? look.echoFxHex : 0xffe0a0, 4);
    if (this.time - this.lastHitSound > 0.04) { this.audio.hit(); this.lastHitSound = this.time; }
    if (e.hp <= 0) this.killEnemy(e, echo, source);
  }

  /** `source` is `'player'` for the player's own weapons/melee/echo, or a squad roster id
   *  (e.g. `sq-2`) when a Squirrel's Dash Slash or Zap Drone landed the kill. Squirrel kills
   *  are tallied separately (`squirrelKills`) and do not touch the player's score or Flow
   *  combo — they are the squad's own tally, not credited to CHAGY. */
  private killEnemy(e: Enemy, echo: boolean, source: 'player' | string = 'player'): void {
    e.dead = true;
    this.corpses.push({ e, t: 0, dur: e.kind === 'maru' ? 1.4 : isHeavy(e.kind) ? 0.8 : 0.55 });
    const bySquirrel = source !== 'player';
    if (bySquirrel) this.stats.squirrelKills++;
    this.stats.kills++;
    if (echo) this.stats.echoKills++;
    if (!bySquirrel) {
      this.awardFlow();
      const mult = scoreMultiplier(this.debt.stage()) * this.flow.multiplier();
      this.stats.score += Math.round(e.stats.score * mult * (echo ? 1.25 : 1));
    }
    this.audio.kill();
    const big = isHeavy(e.kind);
    this.wreck.add(e.x, e.z, e.kind === 'maru' ? 4 : isHeavy(e.kind) ? 2 : 1);
    if (big) this.stage.grass.addBurn(e.x, e.z, e.kind === 'maru' ? 3 : 1.8, 1);
    this.director2.onKill();
    this.missions.onKill(e.kind);
    this.missionRt.onKill(e);
    this.bumpTier();
    this.alerts.push({ x: e.x, z: e.z, r: 14 });
    this.decals.add('scorch', e.x, e.z, this.rng.next() * 3, big ? 3 : 1.4);
    if (big) {
      this.finisherT = Math.max(this.finisherT, 0.32);
      this.audio.duck(0.55, 0.8);
    }
    if (big) {
      this.finisherT = Math.max(this.finisherT, big ? 0.32 : 0.4);
      this.audio.finisher();
    }
    this.fx.burst(e.x, 1, e.z, e.kind === 'maru' ? 0xff3b5c : 0xffb347, big ? 50 : 18, big ? 11 : 7, 0.7, big ? 0.34 : 0.22);
    this.fx.burst(e.x, 1, e.z, echo ? look.echoFxHex : 0xffffff, 8, 5, 0.5, 0.16);
    this.fx.ring(e.x, e.z, echo ? look.echoFxHex : 0xffb347, big ? 5 : 2.4, 0.45);
    // a kill in the plunge pool throws up a crown of water (the pool's own pooled splash)
    if (this.stage.water.inPool(e.x, e.z)) {
      this.stage.water.splash(e.x, e.z, big ? 70 : 36, big ? 2.2 : 1.3);
      this.audio.splash(big ? 0.9 : 0.55);
    }
    if (big) { this.shakeAmt = Math.max(this.shakeAmt, 0.5); this.hitstop = Math.max(this.hitstop, 0.08); }

    // drops: shards pay the debt down, repair cells heal
    const shardChance = e.kind === 'brute' || e.kind === 'colossus' ? 1 : e.kind === 'drone' ? 0.4 : e.kind === 'sentinel' || e.kind === 'tracker' ? 0.3 : 0.22;
    if (this.rng.chance(shardChance)) this.dropPickup('shard', e.x, e.z);
    if (this.rng.chance(e.kind === 'brute' || e.kind === 'colossus' ? 0.7 : 0.08)) this.dropPickup('heal', e.x + 0.6, e.z);
    const power = this.director.onKill(e.kind, this.time, this.tier + 1, this.orbCount());
    if (power) this.dropPower(power, e.x, e.z, true);

    if (e.kind === 'maru') {
      this.stats.score += 5000;
      this.stats.maruDown = true;
      this.bossState = 'down';
      if (this.social.daily) this.finish(true, 'victory');
      this.bossRearm = 300;
      for (const o of this.enemies) {
        if (o !== e && !o.dead && o.mode === 'hunt' && Math.hypot(o.x - e.x, o.z - e.z) < 30) {
          o.hp = 0;
          o.dead = true;
          this.corpses.push({ e: o, t: 0, dur: 0.5 });
          this.fx.burst(o.x, 1, o.z, 0xff3b5c, 16, 8, 0.6, 0.25);
        }
      }
      this.bullets.forEach((b) => { if (b.hostile) b.life = 0; });
      this.shakeAmt = 1;
      this.audio.backlash();
      this.hud.showBanner('MARU FALLS SILENT', 'The red signal gutters out. +5000', false, 4200);
      this.earnPower('MARU');
      this.earnPower('MARU');
      this.debt.reduce(40);
      this.p.hp = PLAYER_MAX_HP;
    }
  }

  // =====================================================================
  // pickups
  // =====================================================================

  private dropPickup(kind: 'shard' | 'heal', x: number, z: number): void {
    const mesh = new THREE.Mesh(
      kind === 'shard' ? this.shardGeo : this.healGeo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(kind === 'shard' ? 0x6ff7ff : 0x6dff9c).multiplyScalar(2.4), transparent: true, opacity: 0.95 }),
    );
    mesh.position.set(x, 0.8, z);
    this.gr.scene.add(mesh);
    this.pickups.push({ obj: mesh, kind, x, z, life: 14, age: 0 });
  }

  private orbCount(): number {
    let n = 0;
    for (const k of this.pickups) if (k.kind === 'power') n++;
    return n;
  }

  private dropPower(id: PowerUpId, x: number, z: number, announce = false): void {
    const orb = buildOrb(id);
    orb.group.position.set(x, 0.9, z);
    this.gr.scene.add(orb.group);
    this.pickups.push({ obj: orb.group, kind: 'power', power: id, orb, x, z, life: 18, age: 0 });
    const def = POWERUPS[id];
    this.fx.ring(x, z, def.color, 3, 0.6);
    this.fx.burst(x, 0.9, z, def.color, 16, 5, 0.6, 0.2, -1);
    if (announce) this.audio.pickup();
  }

  /** A reward drop placed a few steps from the player, away from pillars. */
  private earnPower(reason: string): void {
    const id = this.director.reward(this.time);
    const p = this.p;
    let x = p.x;
    let z = p.z;
    for (let i = 0; i < 12; i++) {
      const a = this.rng.next() * Math.PI * 2;
      const r = 3.5 + this.rng.next() * 2.5;
      x = p.x + Math.cos(a) * r;
      z = p.z + Math.sin(a) * r;
      if (inWorld(x, z, 3) && !this.grid.blocked(x, z, 1.2)) break;
    }
    if (this.orbCount() >= 4) return;
    this.dropPower(id, x, z);
    this.hud.toast(`${reason} · ${POWERUPS[id].name} DROPPED`, 2200);
  }

  private disposePickup(k: Pickup): void {
    this.gr.scene.remove(k.obj);
    if (k.orb) k.orb.dispose();
    else ((k.obj as THREE.Mesh).material as THREE.Material).dispose();
  }

  private updatePickups(dt: number): void {
    const p = this.p;
    const keep: Pickup[] = [];
    for (const k of this.pickups) {
      k.life -= dt;
      k.age += dt;
      const power = k.kind === 'power';
      const d = Math.hypot(p.x - k.x, p.z - k.z);
      const reach = power ? 6.5 : 5;
      if (d < reach && !p.dead) {
        const pull = (1 - d / reach) * (power ? 16 : 14) * dt;
        k.x += ((p.x - k.x) / (d || 1)) * pull;
        k.z += ((p.z - k.z) / (d || 1)) * pull;
      }
      if (d < (power ? 1.5 : 1.1) && !p.dead) {
        if (k.kind === 'shard') {
          this.debt.reduce(10);
          this.hud.toast('TIME SHARD · DEBT −10', 1200);
        } else if (k.kind === 'heal') {
          p.hp = Math.min(PLAYER_MAX_HP, p.hp + 15);
          this.hud.toast('REPAIR CELL · +15 HP', 1200);
        } else if (k.power) {
          this.grantPower(k.power, k.x, k.z);
        }
        if (!power) {
          this.audio.pickup();
          this.fx.burst(k.x, 0.8, k.z, k.kind === 'shard' ? 0x6ff7ff : 0x6dff9c, 14, 5, 0.5, 0.18);
        }
        this.disposePickup(k);
        continue;
      }
      if (k.life <= 0) {
        this.disposePickup(k);
        continue;
      }
      if (k.orb) {
        k.obj.position.set(k.x, 0.95 + Math.sin(k.age * 3) * 0.18, k.z);
        k.orb.update(k.age, k.life);
      } else {
        const m = k.obj as THREE.Mesh;
        m.position.set(k.x, 0.8 + Math.sin(this.time * 4 + k.x) * 0.15, k.z);
        m.rotation.y += dt * 3;
        (m.material as THREE.MeshBasicMaterial).opacity = k.life < 3 ? 0.4 + 0.5 * Math.sin(k.life * 14) : 0.95;
      }
      keep.push(k);
    }
    this.pickups = keep;
  }

  // =====================================================================
  // power-ups and flow
  // =====================================================================

  private grantPower(id: PowerUpId, x: number, z: number): void {
    const def = POWERUPS[id];
    const state = this.powers.activate(id);
    this.stats.powerups++;
    this.audio.powerUp(id);
    this.fx.ring(x, z, def.color, 4.5, 0.6);
    this.fx.burst(x, 1, z, def.color, 34, 9, 0.8, 0.26);
    this.hud.toast(`${def.name} · ${def.blurb}`, 3200);
    this.glitchSpike = Math.max(this.glitchSpike, 0.25);
    switch (id) {
      case 'echo':
        if (state === 'started') this.onEchoStart();
        break;
      case 'aegis':
        this.shield = Math.min(SHIELD_HP * 1.4, this.shield + SHIELD_HP);
        this.shieldFx.flare();
        break;
      case 'nova':
        this.nova();
        break;
      default:
        break;
    }
  }

  /** The shadow steps out of the recent past. */
  private onEchoStart(): void {
    this.echoLog.clear();
    this.strikeT = 0;
    const pose = this.replay.readDelayed(ECHO_DELAY);
    if (pose) {
      this.fx.ring(pose.x, pose.z, 0x6ff7ff, 3.2, 0.7);
      this.fx.burst(pose.x, 1, pose.z, 0x6ff7ff, 26, 6, 0.8, 0.22);
    }
    this.audio.echoPing();
  }

  /** Chrono Nova: a shockwave that damages, hurls back and stuns everything near, and erases bullets. */
  private nova(): void {
    const p = this.p;
    const dmg = 70 * damageDealtMultiplier(this.debt.stage());
    this.fx.ring(p.x, p.z, 0xff6a4d, 16, 0.7);
    this.fx.ring(p.x, p.z, 0xffffff, 11, 0.5);
    this.fx.burst(p.x, 1, p.z, 0xff6a4d, 70, 14, 0.9, 0.36);
    this.audio.nova();
    this.shakeAmt = Math.max(this.shakeAmt, 0.9);
    this.hitstop = Math.max(this.hitstop, 0.07);
    for (const e of [...this.enemies]) {
      if (e.dead || e.spawning) continue;
      const dx = e.x - p.x;
      const dz = e.z - p.z;
      const d = Math.hypot(dx, dz) || 1;
      if (d > 12) continue;
      const falloff = 1 - d / 16;
      if (e.kind !== 'maru' && e.kind !== 'brute') { e.kx += (dx / d) * 22 * falloff; e.kz += (dz / d) * 22 * falloff; }
      e.stun = Math.max(e.stun, e.kind === 'maru' ? 0 : 1.1);
      this.damageEnemy(e, dmg * falloff + 15, dx / d, dz / d, false, 0.2);
    }
    for (const b of this.bullets) if (b.hostile && Math.hypot(b.x - p.x, b.z - p.z) < 13) b.life = 0;
  }

  private updatePowers(dt: number): void {
    const p = this.p;
    for (const id of this.powers.update(dt)) {
      this.audio.powerDown();
      this.hud.toast(`${POWERUPS[id].name} FADES`, 1400);
      if (id === 'aegis') this.shield = 0;
      this.fx.ring(p.x, p.z, POWERUPS[id].color, 2.5, 0.4);
    }
    if (this.shield <= 0 && this.powers.isActive('aegis')) this.powers.deactivate('aegis');
    this.flow.update(dt);

    // ambient flavour while a power-up runs
    if (this.powers.isActive('overclock') && this.rng.chance(0.55)) this.fx.mote(p.x + (this.rng.next() - 0.5) * 0.9, 0.3 + this.rng.next() * 1.6, p.z + (this.rng.next() - 0.5) * 0.9, 0xffb347, 0.14, 0.6);
    if (this.powers.isActive('slipstream') && Math.hypot(p.vx, p.vz) > 2 && this.rng.chance(0.8)) this.fx.mote(p.x - p.vx * 0.04, 0.15 + this.rng.next() * 0.5, p.z - p.vz * 0.04, 0x6dff9c, 0.2, 0.5);
    if (this.powers.isActive('dilation') && this.rng.chance(0.3)) this.fx.mote(p.x + (this.rng.next() - 0.5) * 9, 0.4 + this.rng.next() * 3, p.z + (this.rng.next() - 0.5) * 9, 0xb18cff, 0.1, 1.4);
  }

  /** One point of Flow: a kill or a Phase dodge. Every sixth point earns a power-up. */
  private awardFlow(): void {
    const r = this.flow.hit();
    if (r.count >= 2) this.audio.flowTick(r.count);
    if (r.award) {
      this.hud.showBanner(`FLOW x${r.count}`, 'Power-up earned', false, 1400);
      this.earnPower(`FLOW x${r.count}`);
    }
  }

  /** Dashed through something that would have hurt. */
  private onPhase(): void {
    this.phased = true;
    this.stats.phases++;
    this.stats.score += 50;
    this.audio.phase();
    this.fx.ring(this.p.x, this.p.z, 0xffffff, 3.2, 0.4);
    this.hud.toast('PHASE · +50', 900);
    this.awardFlow();
  }

  /** Took off: a small burst at the feet. */
  private onJump(): void {
    const p = this.p;
    this.phased = false; // a fresh jump can dodge a fresh attack
    this.audio.jumpUp();
    this.fx.ring(p.x, p.z, 0xb7f7ff, 1.8, 0.3);
    this.fx.burst(p.x, 0.2, p.z, 0xdff8ff, 8, 4, 0.3, 0.16);
  }

  /** Touched down. A fall from levitation height is a ground-pound: a shockwave that damages and
   *  shoves back everything close; a plain jump just kicks up dust. */
  private onLand(landing: LandingEvent): void {
    const p = this.p;
    const water = this.stage.water;
    if (water.inPool(p.x, p.z)) {
      // into the plunge pool: a crown of water instead of a shockwave, and a splash, not a thud
      water.splash(p.x, p.z, Math.round(30 + Math.min(1, landing.apex / 12) * 60), 1 + Math.min(1.5, landing.apex / 8));
      this.audio.splash(Math.min(1, 0.3 + landing.apex / 12));
      this.playMoment(this.moments.onLand(true, landing.apex, p.x, p.z));
      this.shakeAmt = Math.max(this.shakeAmt, 0.12);
      return;
    }
    this.audio.land();
    this.moments.onLand(false, landing.apex, p.x, p.z);
    if (!landing.pound) {
      this.fx.ring(p.x, p.z, 0xdff8ff, 1.6, 0.25);
      this.shakeAmt = Math.max(this.shakeAmt, 0.04);
      return;
    }
    const mult = damageDealtMultiplier(this.debt.stage());
    this.fx.ring(p.x, p.z, 0xffd27a, POUND_RADIUS, 0.4);
    this.fx.ring(p.x, p.z, 0xffffff, POUND_RADIUS * 0.6, 0.25);
    this.fx.burst(p.x, 0.3, p.z, 0xffd27a, 24, 8, 0.5, 0.24);
    this.stage.grass.addBurn(p.x, p.z, POUND_RADIUS * 0.7, 0.5);
    this.audio.slam();
    this.shakeAmt = Math.max(this.shakeAmt, 0.3);
    this.kickCamera(2.5, 0);
    let hit = false;
    for (const e of this.enemies) {
      if (e.dead || e.spawning) continue;
      const dx = e.x - p.x;
      const dz = e.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > POUND_RADIUS + e.radius) continue;
      this.damageEnemy(e, POUND_DAMAGE * mult, d > 0.01 ? dx / d : 0, d > 0.01 ? dz / d : 1, false, 2.2);
      hit = true;
    }
    if (hit) this.hitstop = Math.max(this.hitstop, 0.05);
    this.hud.toast('GROUND POUND', 700);
  }

  /** A ground attack (slam or lunge) passed underneath a jump: scores like a Phase, once per jump. */
  private onAirDodge(): void {
    if (this.phased) return;
    this.phased = true;
    this.stats.phases++;
    this.stats.score += 50;
    this.audio.phase();
    this.fx.ring(this.p.x, this.p.z, 0xffffff, 3, 0.4);
    this.hud.toast('AIR DODGE · +50', 900);
    this.awardFlow();
  }

  /** Light trail under CHAGY while he hovers. */
  private levitateFx(dt: number): void {
    const p = this.p;
    this.levFxT -= dt;
    if (this.rng.chance(0.6)) this.fx.mote(p.x + (this.rng.next() - 0.5) * 0.6, 0.1 + this.rng.next() * 0.5, p.z + (this.rng.next() - 0.5) * 0.6, 0xb7f7ff, 0.14, 0.4);
    if (this.levFxT <= 0) { this.levFxT = 0.28; this.fx.ring(p.x, p.z, 0x6ff7ff, 1.5, 0.35); }
  }

  /**
   * Free melee swing: short arc in front of CHAGY, no ammo, fast cooldown. The skill-expression
   * option that costs nothing but position and timing, so running dry on ammo is never a dead end.
   */
  private meleeStrike(): void {
    const p = this.p;
    p.meleeCd = MELEE_COOLDOWN;
    p.meleeT = MELEE_ANIM_TIME;
    this.chagy.melee();
    this.audio.melee();
    const aerial = this.air.y > 0.4;
    const mult = damageDealtMultiplier(this.debt.stage()) * (aerial ? AIR_MELEE_DAMAGE_MULT : 1);
    const reach = MELEE_RANGE + (aerial ? AIR_MELEE_RANGE_BONUS : 0);
    const ox = p.x + Math.sin(p.aim) * 0.6;
    const oz = p.z + Math.cos(p.aim) * 0.6;
    this.fx.ring(ox, oz, aerial ? 0xffd27a : 0x6ff7ff, reach, 0.22);
    let landed = false;
    for (const e of this.enemies) {
      if (e.dead || e.spawning) continue;
      const dx = e.x - p.x;
      const dz = e.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > reach + e.radius) continue;
      const a = Math.atan2(dx, dz);
      if (Math.abs(wrapAngle(a - p.aim)) > MELEE_HALF_ANGLE) continue;
      this.damageEnemy(e, MELEE_DAMAGE * mult, d > 0.01 ? dx / d : 0, d > 0.01 ? dz / d : 1, false, 1.6);
      landed = true;
    }
    // a landed swing pushes the camera in a hair, leaning toward the side it was thrown to
    if (landed) this.kickCamera(aerial ? -3 : -2, Math.sign(wrapAngle(p.aim)) * 0.01);
    this.shakeAmt = Math.max(this.shakeAmt, 0.12);
  }

  /**
   * Punch: a quick jab with a tighter arc and shorter reach than the melee swing, but a
   * faster cooldown, and it steps CHAGY slightly into the hit so a flurry of jabs closes
   * distance on a retreating enemy instead of whiffing at the edge of reach.
   */
  private punchStrike(): void {
    const p = this.p;
    p.punchCd = PUNCH_COOLDOWN;
    this.chagy.punch();
    this.audio.melee();
    const mult = damageDealtMultiplier(this.debt.stage());
    // lunge a step into the jab along the aim direction (small, so it is a nudge not a dash)
    this.moveCircle(p, Math.sin(p.aim) * 0.35, Math.cos(p.aim) * 0.35, PLAYER_RADIUS);
    const ox = p.x + Math.sin(p.aim) * 0.5;
    const oz = p.z + Math.cos(p.aim) * 0.5;
    this.fx.ring(ox, oz, 0xffd27a, PUNCH_RANGE, PUNCH_ANIM_TIME);
    let landed = false;
    for (const e of this.enemies) {
      if (e.dead || e.spawning) continue;
      const dx = e.x - p.x;
      const dz = e.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > PUNCH_RANGE + e.radius) continue;
      const a = Math.atan2(dx, dz);
      if (Math.abs(wrapAngle(a - p.aim)) > PUNCH_HALF_ANGLE) continue;
      this.damageEnemy(e, PUNCH_DAMAGE * mult, d > 0.01 ? dx / d : 0, d > 0.01 ? dz / d : 1, false, 1.1);
      landed = true;
    }
    this.shakeAmt = Math.max(this.shakeAmt, landed ? 0.14 : 0.05);
    if (landed) this.hitstop = Math.max(this.hitstop, 0.025);
  }

  /**
   * Boost-hop: lock a direction (movement input, or aim if standing still) and commit to a
   * short, fast leap. Invulnerable for its length like a dash, so a well-timed hop out of a
   * telegraphed hit lands a Phase the same way a dash does. The vertical arc is carried by the
   * rig's lift (Character.boostHop), not by a physical y position, since the world is flat
   * and the camera and colliders all assume ground-level movement.
   */
  private startBoostHop(mv: { x: number; z: number }): void {
    const p = this.p;
    const ml = Math.hypot(mv.x, mv.z);
    p.hopX = ml > 0.1 ? mv.x / ml : Math.sin(p.aim);
    p.hopZ = ml > 0.1 ? mv.z / ml : Math.cos(p.aim);
    p.hopT = BOOST_HOP_TIME;
    p.hopCd = BOOST_HOP_COOLDOWN;
    this.phased = false;
    p.invuln = Math.max(p.invuln, BOOST_HOP_TIME * 0.85);
    this.chagy.boostHop(BOOST_HOP_TIME, BOOST_HOP_HEIGHT * 0.35);
    this.audio.dash();
    this.fx.ring(p.x, p.z, 0xb7f7ff, 2.8, 0.4);
    this.fx.burst(p.x, 0.4, p.z, 0xb7f7ff, 14, 5, 0.4, 0.2);
    this.addDebt(BOOST_HOP_DEBT);
  }

  /**
   * Visor charge shot. While V is held, charge builds toward `VISOR_CHARGE_TIME`; the visor's
   * slit glows brighter and the lead arm raises as it climbs. On release, a beam fires with
   * damage interpolated between `VISOR_MIN_DAMAGE` (a quick tap) and `VISOR_MAX_DAMAGE`
   * (fully charged), at a width that also scales with charge. The shot has its own cooldown
   * and costs Time Debt on release, independent of whatever weapon is equipped.
   */
  private updateVisorCharge(dt: number, canAct: boolean): void {
    const p = this.p;
    const held = canAct && this.input.isHeld('KeyV') && p.visorCd <= 0;
    if (held) {
      if (!p.visorCharging) {
        p.visorCharging = true;
        p.visorCharge = 0;
        this.audio.telegraph();
      }
      p.visorCharge = Math.min(1, p.visorCharge + dt / VISOR_CHARGE_TIME);
      // a rising glint at the eyes as the charge climbs, and a ground ring that tightens
      // toward the player so the charge level reads from a distance, not only on the visor
      if (this.rng.chance(0.3 + p.visorCharge * 0.5)) {
        const eye = this.eyeWorld(this.eyeTmp);
        const s = 0.12 + p.visorCharge * 0.1;
        this.fx.mote(eye.x + (this.rng.next() - 0.5) * s, eye.y - groundY(eye.x, eye.z) + (this.rng.next() - 0.5) * s, eye.z + (this.rng.next() - 0.5) * s, 0x7ff8ff, 0.08 + p.visorCharge * 0.06, 0.3);
      }
    } else if (p.visorCharging) {
      // released (or interrupted): fire if we were actually able to act, otherwise fizzle
      const charge = p.visorCharge;
      p.visorCharging = false;
      p.visorCharge = 0;
      if (canAct) this.fireVisorShot(charge);
    }
    this.chagy.setVisorCharge(p.visorCharging ? p.visorCharge : 0);
    this.visorLens.setGlow(p.visorCharging ? 0.25 + p.visorCharge * 0.75 : 0);
  }

  private fireVisorShot(charge01: number): void {
    const p = this.p;
    p.visorCd = VISOR_COOLDOWN;
    const mult = damageDealtMultiplier(this.debt.stage());
    const dmg = lerp(VISOR_MIN_DAMAGE, VISOR_MAX_DAMAGE, charge01) * mult;
    const width = lerp(0.16, 0.55, charge01);
    // straight out of the goggles on CHAGY's face
    const eye = this.eyeWorld(this.eyeTmp);
    const ox = eye.x;
    const oy = eye.y;
    const oz = eye.z;
    const dx = Math.sin(p.aim);
    const dz = Math.cos(p.aim);
    const slope = this.shotSlope(ox, oy, oz, p.aim, VISOR_RANGE, !this.input.touchMode);
    const tr = this.traceShot(ox, oy, oz, p.aim, slope, VISOR_RANGE);
    const len = tr.len;
    const hitSpire: GlassSpire | null = tr.stop === 'spire' ? this.stage.spires[tr.spire] : null;
    const ex = ox + dx * len;
    const ez = oz + dz * len;
    const ey = oy + slope * len;
    // a white-hot cyan beam from the goggles: wider, hotter and longer-lived the more it charged
    this.visorBeams.blast(this.beamA.set(ox, oy, oz), this.beamB.set(ex, ey, ez), width * 0.4, 0.28 + charge01 * 0.22, charge01);
    this.visorLens.fire(0.5 + charge01 * 0.5);
    for (const d of burnAlong(ox, oy, oz, dx, dz, slope, len, groundY, 1.4, 1.4, tr.stop === 'terrain' || tr.stop === 'none')) this.stage.grass.addBurn(ox + dx * d, oz + dz * d, 0.6 + charge01 * 0.6, 0.92);
    // sparks off the lens and a splash where the beam lands (fx heights are above the ground)
    this.fx.burst(ox, oy - groundY(ox, oz), oz, 0x7ff8ff, 4 + Math.round(charge01 * 8), 4, 0.22, 0.12, 0, 0.1);
    this.fx.burst(ex, ey - groundY(ex, ez), ez, 0x7ff8ff, 6 + Math.round(charge01 * 14), 6, 0.3, 0.2, 0, 0.1);
    if (hitSpire) this.shatterSpire(hitSpire, ex, ez, dx, dz);
    // wider than the weapon beams' ~0.15 m skin, scaled by charge so a full-power shot is
    // forgiving to land, while a tap still needs decent aim
    let hits = 0;
    for (const e of this.enemies) {
      if (e.dead || e.spawning) continue;
      if (distToSegment(e, { x: ox, z: oz }, { x: ex, z: ez }) < e.radius + width * 0.5) {
        const by = oy + slope * Math.hypot(e.x - ox, e.z - oz);
        const band = this.enemyBand(e);
        if (by < band.lo - width * 0.5 || by > band.hi + width * 0.5) continue;
        this.damageEnemy(e, dmg, dx, dz, false, 0.6 + charge01);
        hits++;
      }
    }
    this.chagy.shoot('laser');
    this.audio.shoot('laser', false);
    this.kickX -= dx * (0.1 + charge01 * 0.5);
    this.kickZ -= dz * (0.1 + charge01 * 0.5);
    this.shakeAmt = Math.max(this.shakeAmt, 0.05 + charge01 * 0.35);
    this.kickCamera(charge01 * 3.5, 0);
    this.alerts.push({ x: p.x, z: p.z, r: 16 });
    if (hits > 0) this.hitstop = Math.max(this.hitstop, 0.02 + charge01 * 0.04);
    // fully-charged shots cost more debt than a weak tap — the power is not free
    this.addDebt(VISOR_DEBT * (0.4 + charge01 * 0.6));
  }

  // =====================================================================
  // damage, backlash, waves
  // =====================================================================

  private hurtPlayer(raw: number, debtGain: number, fromX: number, fromZ: number, knock: number): void {
    const p = this.p;
    if (p.dead || this.ending) return;
    if (p.invuln > 0) {
      // dashing through a hit that would have landed is a Phase
      if (p.dashT > 0 && !this.phased) this.onPhase();
      return;
    }
    let dmg = raw * damageTakenMultiplier(this.debt.stage()) * this.social.mods.damageTaken;
    // standing inside PAKO's Stasis Shield: the dome soaks the hit first
    dmg = this.coverAbsorb(p.x, p.z, dmg, null, fromX, fromZ);
    if (dmg <= 0.01) { p.invuln = 0.25; return; }
    if (this.shield > 0) {
      const soak = Math.min(this.shield, dmg);
      this.shield -= soak;
      dmg -= soak;
      p.invuln = 0.25;
      this.shieldFx.flare();
      this.audio.shieldHit();
      this.fx.ring(p.x, p.z, 0x4da3ff, 2.8, 0.3);
      this.fx.burst(p.x, 1.2, p.z, 0x4da3ff, 12, 6, 0.35, 0.16);
      if (dmg <= 0.01) return;
      debtGain = 0;
    }
    this.flow.breakStreak();
    const r = applyDamage(p.hp, dmg);
    p.hp = r.hp;
    p.invuln = 0.45;
    const l = Math.hypot(p.x - fromX, p.z - fromZ) || 1;
    p.kx += ((p.x - fromX) / l) * knock * 2;
    p.kz += ((p.z - fromZ) / l) * knock * 2;
    this.hurtFx = 1;
    this.chagy.flash = 1;
    this.chagy.hit();
    this.shakeAmt = Math.max(this.shakeAmt, 0.4);
    this.audio.hurt();
    this.fx.burst(p.x, 1.2, p.z, 0xff3b5c, 10, 5, 0.4, 0.2);
    if (debtGain > 0) { this.addDebt(debtGain); }
    if (p.hp <= 0) this.finish(false, 'robots');
  }

  private triggerBacklash(): void {
    const p = this.p;
    if (this.ending) return;
    this.backlashFx = 1;
    this.glitchSpike = 1;
    this.shakeAmt = 1.2;
    this.slowT = 1.0;
    this.audio.backlash();
    this.hud.showBanner('TEMPORAL BACKLASH', 'Time tampers back.', true, 2200);
    this.fx.ring(p.x, p.z, 0xffffff, 20, 0.9);
    this.fx.ring(p.x, p.z, 0xff3b5c, 28, 1.2);
    this.fx.burst(p.x, 1.2, p.z, 0xffffff, 60, 14, 1, 0.4);
    p.stun = 1.1;
    p.dashT = 0;
    for (const e of this.enemies) {
      const dx = e.x - p.x;
      const dz = e.z - p.z;
      const d = Math.hypot(dx, dz) || 1;
      if (d < 15) {
        if (e.kind !== 'maru') { e.kx += (dx / d) * 20; e.kz += (dz / d) * 20; }
        e.stun = Math.max(e.stun, e.kind === 'maru' ? 0.6 : 1.5);
      }
    }
    for (const b of this.bullets) if (b.hostile) b.life = 0;
    this.flow.breakStreak();
    // time bites back, but not while we are already counting down to a loss
    const dmg = BACKLASH_DAMAGE;
    const r = applyDamage(p.hp, dmg);
    p.hp = r.hp;
    this.hurtFx = 1;
    if (p.hp <= 0) this.finish(false, 'collapse');
  }

  private whisper(): void {
    this.hud.whisper(this.rng.pick(WHISPERS), this.debt.stage());
    this.audio.whisper(this.debt.stage() / 3);
  }

  // =====================================================================
  // the open world: day and night, districts, patrols, camps, the boss
  // =====================================================================

  private buildWorldEntities(): void {
    const L = this.layout;
    // every blocker carries its height above the ground it stands on, so shots pass over rocks
    // and roofs and come down onto them (movement still treats them as walls)
    // (the scattered GLB buildings are solid at every quality tier, so the world plays the same
    // everywhere; core/nav/navWorld.ts is shared with the navigation bake)
    populateColliders(this.grid, L, groundY);
    this.gr.scene.add(this.landmarks.group);

    const colors = [0xffb347, 0x19e3c9, 0xff4da6, 0xbfefff, 0xb18cff, 0x6dff9c];
    L.vehicles.forEach((v, i) => {
      const color = colors[i % colors.length];
      const mesh: RidableMesh = v.kind === 'hoverbike' ? new Hoverbike(color) : v.kind === 'crab' ? new CrabVehicle(QUALITY_TIERS[this.gr.quality].modelLod) : new Buggy(color);
      this.gr.scene.add(mesh.group);
      this.vehicles.push({ st: newVehicle(v.x, v.z, v.heading), mesh, kind: v.kind, occupied: false, skidT: 0, home: { ...v } });
    });

    const rar = [0xffd27a, 0x6ff7ff, 0xff4da6];
    for (const c of L.caches) {
      const obj = new THREE.Group();
      const col = new THREE.Color(rar[c.rarity]).multiplyScalar(2.3);
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.42 + c.rarity * 0.08, 0), new THREE.MeshBasicMaterial({ color: col }));
      core.position.y = 1.1;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.05, 6, 24).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: col }));
      ring.position.y = 0.1;
      const beamMat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.18 + c.rarity * 0.07, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.34, 26, 8, 1, true), beamMat);
      beam.position.y = 13;
      obj.add(core, ring, beam);
      obj.position.set(c.x, 0, c.z);
      this.gr.scene.add(obj);
      this.caches.push({ x: c.x, z: c.z, rarity: c.rarity, obj, beam: beamMat, respawn: 0 });
    }

    this.camps = L.camps.map((c) => ({ x: c.x, z: c.z, region: c.region, cool: 0, garrison: [] }));

    const rng = new Rng(55);
    const cityHome = { cx: (CITY_BOX.x0 + CITY_BOX.x1) / 2, cz: (CITY_BOX.z0 + CITY_BOX.z1) / 2, hw: (CITY_BOX.x1 - CITY_BOX.x0) / 2 - 2, hd: (CITY_BOX.z1 - CITY_BOX.z0) / 2 - 2 };
    const campusHome = { cx: CAMPUS.x, cz: CAMPUS.z, hw: 24, hd: 24 };
    L.pedSpawns.forEach((sp, i) => this.peds.push(newPed(sp.x, sp.z, i < 34 ? cityHome : campusHome, rng)));
  }

  private resetWorldEntities(): void {
    this.driving = null;
    this.nearVehicle = null;
    for (const v of this.vehicles) {
      v.occupied = false;
      v.st = newVehicle(v.home.x, v.home.z, v.home.heading);
      v.mesh.place(v.st.x, v.st.z, v.st.heading, 0, 0, 0, false);
    }
    for (const c of this.caches) { c.respawn = 0; c.obj.visible = true; }
    for (const c of this.camps) { c.cool = 0; c.garrison = []; }
    const spawns = this.layout.pedSpawns;
    this.peds.forEach((q, i) => { q.x = q.tx = spawns[i].x; q.z = q.tz = spawns[i].z; q.fleeT = 0; });
    this.audio.engine(false, 0, false);
    this.resetSquadAndCages();
  }

  // =====================================================================
  // the Hedonistic Squirrel arc: rift cages, unbinding, and the squad fighting with CHAGY
  // =====================================================================

  /** Builds one cage's visuals at an anchor: bars, a hex-ish shield shell, and a ground ring
   *  that will show unbind progress once the player holds interact in range. Violet/magenta,
   *  never cyan, so it never reads as CHAGY's own colour language. */
  private buildCageMesh(x: number, z: number): { obj: THREE.Group; bars: THREE.Mesh[]; shield: THREE.Mesh; shieldMat: THREE.MeshBasicMaterial; ring: THREE.Mesh; ringMat: THREE.MeshBasicMaterial } {
    const obj = new THREE.Group();
    const col = 0xb24ae0;
    const bars: THREE.Mesh[] = [];
    const barMat = new THREE.MeshBasicMaterial({ color: col });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 6), barMat);
      bar.position.set(Math.cos(a) * 0.9, 1.1, Math.sin(a) * 0.9);
      obj.add(bar);
      bars.push(bar);
    }
    // transparent sci-fi containment: a hex prism of faint energy glass whose glowing edges run
    // between the bars, capped by a floor and ceiling emitter plate. Aligned to the bars (which
    // stand on its corners) so it reads as one cage, with the squirrel visible through the glass.
    const glassMat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 2.3, 6, 1, true), glassMat);
    glass.rotation.y = Math.PI / 2;
    glass.position.y = 1.15;
    obj.add(glass);
    const edgeMat = new THREE.LineBasicMaterial({ color: 0xe6b3ff, transparent: true, opacity: 0.85, fog: false });
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.CylinderGeometry(0.9, 0.9, 2.3, 6, 1, false)), edgeMat);
    edges.rotation.y = Math.PI / 2;
    edges.position.y = 1.15;
    obj.add(edges);
    const plateMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(0.55), fog: false });
    for (const py of [0.04, 2.3]) {
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.08, 6), plateMat);
      plate.rotation.y = Math.PI / 2;
      plate.position.y = py;
      obj.add(plate);
    }
    const shieldMat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const shield = new THREE.Mesh(new THREE.IcosahedronGeometry(1.15, 1), shieldMat);
    shield.position.y = 1.1;
    obj.add(shield);
    const ringMat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85, depthWrite: false, fog: false });
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.3, 1.5, 32, 1, 0, 0.001), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05;
    obj.add(ring);
    obj.position.set(x, 0, z);
    return { obj, bars, shield, shieldMat, ring, ringMat };
  }

  /** Places a new cage from a `SpawnedCage` decision and adds it to the scene. */
  private spawnCageAt(anchorId: string, variantId: SquirrelVariantId): void {
    const anchor = RIFT_CAGE_ANCHORS.find((a) => a.id === anchorId);
    if (!anchor) return;
    this.placeCage(anchorId, variantId, anchor.x, anchor.z);
  }

  /** Builds a cage with a cuffed squirrel at (x, z): a Spawn Director anchor, or the spot where
   *  a downed ally was recaptured. */
  private placeCage(anchorId: string, variantId: SquirrelVariantId, x: number, z: number): void {
    // Anchors are hand-picked map coordinates, not generated from the layout, so a procedural
    // building could in principle land on top of one. Nudge clear of any blocker before placing
    // the mesh so the cage never spawns inside a wall.
    const spot = { x, z };
    this.grid.resolve(spot, 1.8);
    const { obj, bars, shield, shieldMat, ring, ringMat } = this.buildCageMesh(spot.x, spot.z);
    this.gr.scene.add(obj);
    const cage = new RiftCage(variantId === 'prime' ? 2.4 : 1.6);
    cage.open();
    cage.openDone();
    const captive = new SquirrelActor(this.squirrelGltf, SQUIRREL_VARIANTS[variantId]);
    captive.setCaptive(true);
    captive.place(spot.x, spot.z, 0);
    this.gr.scene.add(captive.root);
    this.cages.push({ anchorId, variantId, cage, x: spot.x, z: spot.z, obj, bars, shield, shieldMat, ring, ringMat, captive });
    this.fx.ring(spot.x, spot.z, 0xb24ae0, 3, 0.8);
  }

  /** Runs the Spawn Director, animates every active cage, drives the hold-to-unbind ring from
   *  player input, and frees the squirrel into the squad the instant a cage's progress hits 1. */
  private updateRiftCages(dt: number): void {
    const p = this.p;
    const spawned = this.spawnDirector.update(dt, p);
    if (spawned) this.spawnCageAt(spawned.anchorId, spawned.variantId);

    this.nearCage = null;
    let bestD = 3.2;
    for (const c of this.cages) {
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      if (c.cage.snapshot().state !== 'FREED' && d < bestD) { bestD = d; this.nearCage = c; }
    }

    const active = !this.p.dead && this.p.stun <= 0 && !this.ending && !this.driving;
    for (const c of this.cages) {
      const snap = c.cage.snapshot();
      if (snap.state === 'FREED') continue;
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      // Unbinding has its own key (G), so it never has to "win" a shared press against
      // vehicle entry (KeyE) — the two actions no longer compete for the same input at all.
      const heldInRange = active && c === this.nearCage && d < bestD + 0.001 && this.input.isHeld('KeyG');
      c.cage.tick(heldInRange, dt);
      const next = c.cage.snapshot();

      // the captive turns to watch the player and strains harder the closer it is to release
      c.captive.place(c.x, c.z, Math.atan2(p.x - c.x, p.z - c.z));
      c.captive.setCaptiveStrain(next.progress);
      c.captive.update(dt, 'REBOOT', false);

      c.obj.rotation.y += dt * 0.4;
      c.shield.rotation.y -= dt * 0.6;
      c.shieldMat.opacity = 0.14 + next.progress * 0.1 + Math.sin(this.clock * 3) * 0.03;
      c.ringMat.opacity = next.progress > 0 ? 0.95 : 0.55 + Math.sin(this.clock * 2) * 0.15;
      (c.ring.geometry as THREE.RingGeometry).dispose();
      c.ring.geometry = new THREE.RingGeometry(1.3, 1.5, 32, 1, 0, Math.max(0.001, next.progress * Math.PI * 2));

      if (next.state === 'FREED') this.onCageFreed(c);
    }
  }

  /** The Unbinding: a trimmed but real version (dissolve + shockwave + one burst of motes),
   *  shorter for Paradox copies than it would be for a full cinematic Prime sequence, per
   *  Addendum A.3 — the squirrel then actually joins the fight as a squad member. */
  private onCageFreed(c: CageEnt): void {
    this.gr.scene.remove(c.obj);
    c.shieldMat.dispose();
    c.ringMat.dispose();
    // the cuffs and cage vanish in the burst below; the freed squirrel is built fresh as a
    // squad member, so the captive copy is retired here
    this.gr.scene.remove(c.captive.root);
    c.captive.dispose();
    this.spawnDirector.markFreed(c.anchorId);
    this.freedCount++;

    this.fx.ring(c.x, c.z, 0xffffff, 1.6, 0.5);
    this.fx.ring(c.x, c.z, 0xb24ae0, 3.4, 0.9);
    this.fx.burst(c.x, 1, c.z, 0xb24ae0, 36, 9, 0.9, 0.22);
    this.audio.cache(2);

    const member = this.squad.free(c.variantId, { x: c.x, z: c.z });
    const actor = new SquirrelActor(this.squirrelGltf, SQUIRREL_VARIANTS[c.variantId]);
    actor.place(c.x, c.z, 0);
    this.gr.scene.add(actor.root);
    this.squadActors.set(member.rosterId, actor);
    this.squadMotion.set(member.rosterId, new AllyMotion(c.x, c.z, this.squadHeading));

    const label = SQUIRREL_VARIANTS[c.variantId].label;
    this.hud.toast(`RIFT CAGE UNBOUND · ${label.toUpperCase()} JOINED THE SQUAD`, 2600);
    this.hud.showBanner('THE UNBINDING', `${label} is free.`, false, 2200);
  }

  /** One frame of the whole squad: steps every roster member's state machine (leash, engage,
   *  reboot), resolves Zap Drone / Hack Pulse hits against real enemies, and keeps each
   *  `SquirrelActor` in formation and animated to match. Runs on the gameplay `dt` (not
   *  `raw`), so the squad pauses and slows with the rest of the world, same as enemies. */
  private updateSquad(dt: number): void {
    const p = this.p;
    this.hackCd.t = Math.max(0, this.hackCd.t - dt);
    // every live, non-spawning enemy within engage range of the player, in the {x,z,id} shape
    // Companion needs — each companion picks its own nearest out of this shared list, so the
    // squad spreads across different targets instead of every member dog-piling one enemy
    const nearby = this.enemiesNear(p.x, p.z, 20);
    // one active Hacker-capable member casts Hack Pulse automatically when off cooldown and
    // something is in range; keeps the ability alive without needing a dedicated keybind yet
    let hackCasterId: string | null = null;
    if (this.hackCd.t <= 0 && nearby.length) {
      const caster = this.squad.getActiveFollowers().find((m) => ALLIES[m.variantId].abilities.includes('hackPulse'));
      if (caster) hackCasterId = caster.rosterId;
    }

    // focus fire: every ally prefers the enemy nearest the player, so the squad piles onto one
    // target instead of spreading thin (each still picks its own if the focus is out of reach)
    let focusId: string | null = null;
    let focusD = Infinity;
    for (const e of nearby) {
      const d = Math.hypot(e.x - p.x, e.z - p.z);
      if (d < focusD) { focusD = d; focusId = e.id; }
    }
    const hf = getTerrain();
    const outputs = this.squad.step(p, nearby, hackCasterId, dt, focusId, {
      // a clear line from the ally's chest to the robot's body: no shots through a mountain
      canSee: (m, id) => {
        const t = this.enemyById(id);
        if (!t) return false;
        const mp = m.companion.getPosition();
        return lineOfSight(hf, mp.x, groundY(mp.x, mp.z) + 1.1, mp.z, t.x, this.enemyBand(t).mid, t.z);
      },
    });
    if (hackCasterId && outputs.get(hackCasterId)?.hackAt) this.hackCd.t = 6;

    // Dash Slash strikes land a beat after the lunge starts, when the blow connects
    for (let i = this.allyStrikes.length - 1; i >= 0; i--) {
      const k = this.allyStrikes[i];
      k.t -= dt;
      if (k.t > 0) continue;
      this.allyStrikes.splice(i, 1);
      const mo = this.squadMotion.get(k.rosterId);
      if (!mo || k.target.dead || Math.hypot(k.target.x - mo.x, k.target.z - mo.z) > k.target.radius + 2.4) continue;
      const dx = k.target.x - mo.x;
      const dz = k.target.z - mo.z;
      const d = Math.hypot(dx, dz) || 1;
      this.damageEnemy(k.target, k.dmg, dx / d, dz / d, false, 1.4, k.rosterId);
      this.fx.spray(k.target.x, 1.1, k.target.z, dx / d, dz / d, 0xe04ab2, 7);
      this.fx.ring(k.target.x, k.target.z, 0xe04ab2, 1.3, 0.2);
      this.audio.melee();
    }

    // the squad lines up on the way CHAGY (or his vehicle) is travelling, not on his aim, so the
    // formation does not whip round every time the mouse moves
    const drv = this.driving;
    const lvx = drv ? drv.st.vx : p.vx;
    const lvz = drv ? drv.st.vz : p.vz;
    if (Math.hypot(lvx, lvz) > 1.2) this.squadHeading = lerpAngle(this.squadHeading, Math.atan2(lvx, lvz), damp(3, dt));
    const leaderY = groundY(p.x, p.z);

    const roster = this.squad.getRoster();
    for (const member of roster) {
      const out = outputs.get(member.rosterId);
      const actor = this.squadActors.get(member.rosterId);
      if (!actor) continue;
      const variant = ALLIES[member.variantId];
      const motion = this.motionFor(member);
      const isPako = actor instanceof PakoActor;
      if (isPako) this.tickPakoShield(member, actor, dt);
      const state = out?.state ?? member.companion.getState();
      const target = out?.targetId ? this.enemyById(out.targetId) : null;
      const engaged = !!target && member.active && (state === 'CHASE' || state === 'ATTACK' || state === 'MELEE' || state === 'HACK');
      // PAKO may take a free buggy or hoverbike while CHAGY drives (src/game/allies/PakoRide.ts)
      const ride = actor instanceof PakoActor ? this.pakoRide.update(dt, member.active && state !== 'REBOOT', motion, actor) : null;
      const seated = ride?.mode === 'riding';
      const chest = groundY(motion.x, motion.z) + (seated ? 1.75 : 1.2);
      if (actor instanceof PakoActor) this.tickPakoAbilities(member, actor, motion, seated, state, dt);

      if (out?.fireAt) {
        const t = this.enemyById(out.fireAt);
        if (t) {
          const dx = t.x - motion.x;
          const dz = t.z - motion.z;
          const d = Math.hypot(dx, dz) || 1;
          this.damageEnemy(t, variant.zapDamage * this.highGround(chest, this.enemyBand(t).mid), dx / d, dz / d, false, 0.35, member.rosterId);
          // PAKO's Merc Barrage is a gold tracer; the squirrels' Zap Drone stays violet
          this.fx.beam(motion.x, motion.z, t.x, t.z, isPako ? 0xffc857 : 0xb24ae0, 0.05, 0.15, 1.2, chest, this.enemyBand(t).mid);
          this.fx.burst(motion.x + (dx / d) * 0.5, 1.2, motion.z + (dz / d) * 0.5, isPako ? 0xffc857 : 0xb24ae0, 3, 3, 0.15, 0.1, 0);
          if (actor instanceof PakoActor) actor.fire(Math.atan2(dx, dz));
          else actor.strike('zap');
        }
      }
      if (out?.meleeAt) {
        const t = this.enemyById(out.meleeAt);
        if (t) {
          // the Dash Slash: a burst forward, and the blow lands as it arrives
          motion.lunge(t.x, t.z, t.radius + 0.7);
          if (!(actor instanceof PakoActor)) actor.strike('melee');
          this.fx.burst(motion.x, 0.4, motion.z, 0xe04ab2, 5, 3, 0.25, 0.12);
          this.allyStrikes.push({ rosterId: member.rosterId, target: t, dmg: variant.meleeDamage, t: 0.12 });
        }
      }
      if (out?.hackAt) {
        const t = this.enemyById(out.hackAt);
        if (t) {
          t.stun = Math.max(t.stun, t.kind === 'maru' || isHeavy(t.kind) ? 1.2 : 3);
          this.fx.ring(t.x, t.z, 0x9a5be0, 1.6, 0.6);
          this.fx.beam(motion.x, motion.z, t.x, t.z, 0x9a5be0, 0.08, 0.3, 1.2, chest, this.enemyBand(t).mid);
          if (!(actor instanceof PakoActor)) actor.strike('hack');
        }
      }

      // seated: the ride already moved him and his vehicle; he only aims and fires from the seat
      if (seated && actor instanceof PakoActor) {
        member.companion.setPosition({ x: motion.x, z: motion.z });
        actor.update(dt, state, false, 0);
        continue;
      }

      // where to be: a fighting position round the target, or the formation slot
      const dPlayer = Math.hypot(motion.x - p.x, motion.z - p.z);
      let goal: MotionGoal;
      if (ride?.mode === 'approach') {
        // heading for a free vehicle to climb on
        goal = { x: ride.goal.x, z: ride.goal.z, speed: variant.moveSpeed * 1.7, arrive: 0.5 };
      } else if (state === 'REBOOT' || !member.active) {
        goal = { x: motion.x, z: motion.z, speed: 0, arrive: 1 };
      } else if (engaged && target && dPlayer < 24 && !drv) {
        const ranged = hasRanged(variant);
        const melee = hasMelee(variant);
        goal = planCombat({
          self: motion,
          target: { x: target.x, z: target.z, r: target.radius },
          // strikers close in when the slash is ready; shooters hold a band (PAKO stands further back)
          style: melee ? { near: 3.5, far: 8, melee: true } : isPako ? { near: 7, far: 12, melee: false } : { near: 5.5, far: 11, melee: false },
          side: this.allySide(member),
          strikeReady: melee && (state === 'CHASE' || state === 'MELEE') && (!ranged || Math.hypot(target.x - motion.x, target.z - motion.z) < 7),
          sees: lineOfSight(hf, motion.x, chest - 0.1, motion.z, target.x, this.enemyBand(target).mid, target.z),
          time: this.time,
          speed: variant.moveSpeed,
        });
      } else {
        const slot = this.squad.formationSlot(member);
        // riding: fall in further back and sprint to keep up
        const sl = drv ? { x: slot.x * 1.3, z: Math.abs(slot.z) + 4 } : slot;
        const at = slotWorld(p, this.squadHeading, sl);
        // match CHAGY's pace, and sprint the further it has fallen off its slot
        const dSlot = Math.hypot(at.x - motion.x, at.z - motion.z);
        const pace = Math.max(variant.moveSpeed, Math.hypot(lvx, lvz) * 1.08);
        const sprint = clamp(1 + (dSlot - 2) * 0.15, 1, drv ? 2.6 : 1.7);
        goal = { x: at.x, z: at.z, speed: pace * sprint, arrive: 2.4 };
        // standing about: turn to look where CHAGY looks
        if (dPlayer < 6 && motion.speed < 0.5) goal.face = { x: motion.x + Math.sin(p.aim) * 6, z: motion.z + Math.cos(p.aim) * 6 };
      }

      // left behind (a cliff between them, a vehicle at speed): step through a rift to CHAGY
      const apart = (this.allyApart.get(member.rosterId) ?? 0) + (member.active && state !== 'REBOOT' && !engaged && (Math.abs(groundY(motion.x, motion.z) - leaderY) > 4 || motion.detouring) && dPlayer > 9 ? dt : -dt);
      this.allyApart.set(member.rosterId, Math.max(0, apart));
      if (member.active && state !== 'REBOOT' && !(ride?.mode === 'approach' && dPlayer < 40) && (dPlayer > (drv ? 22 : 28) || apart > 2.5)) this.riftStepToPlayer(member, motion);

      const radius = this.squad.radiusOf(member) * (isPako ? 1.15 : 1);
      const neighbours: Neighbour[] = [{ x: p.x, z: p.z, clear: drv ? 3.2 : 1.4 }];
      for (const other of roster) {
        if (other === member || !other.active) continue;
        const om = this.squadMotion.get(other.rosterId);
        if (om) neighbours.push({ x: om.x, z: om.z, clear: 1.6 });
      }
      for (const e of this.enemies) {
        if (e.dead || Math.abs(e.x - motion.x) > 4 || Math.abs(e.z - motion.z) > 4) continue;
        neighbours.push({ x: e.x, z: e.z, clear: e.radius + 0.7 });
      }
      const walker: MotionWorld = {
        walk: (x, z, dx, dz) => {
          const o = { x: x + dx, z: z + dz };
          this.grid.resolve(o, radius);
          const lim = WORLD_HALF - radius;
          o.x = clamp(o.x, -lim, lim);
          o.z = clamp(o.z, -lim, lim);
          this.fence(o, x, z);
          return { dx: o.x - x, dz: o.z - z };
        },
      };
      motion.step(this.navGoal(member.rosterId, motion, goal, dt), neighbours, walker, dt);
      member.companion.setPosition({ x: motion.x, z: motion.z });
      // a sprint leaves a faint rift trail at the heels
      if (motion.speed > variant.moveSpeed * 1.25 && this.rng.chance(0.35)) this.fx.mote(motion.x, 0.2, motion.z, isPako ? 0xffc857 : 0xb24ae0, 0.12, 0.5);

      // let nearby hunting enemies actually threaten an engaged ally: the same lunge-style
      // melee exposure the player risks, scaled down for a 40-140 HP companion
      if (engaged) this.strikeSquirrelFromNearbyEnemies(member, motion, radius, dt);

      actor.place(motion.x, motion.z, motion.heading, motion.turn, motion.speed);
      if (actor instanceof PakoActor) actor.update(dt, state, motion.speed > 0.35, motion.speed);
      else actor.update(dt, state, motion.speed > 0.35, motion.speed, engaged);
    }
  }

  /** The motion body for a squad member, created where its companion stands. */
  private motionFor(member: RosterMember): AllyMotion {
    let m = this.squadMotion.get(member.rosterId);
    if (!m) {
      const c = member.companion.getPosition();
      m = new AllyMotion(c.x, c.z, this.squadHeading);
      this.squadMotion.set(member.rosterId, m);
    }
    return m;
  }

  /** Per-ally route steering, so squad members and PAKO go round cliffs and buildings instead of grinding against them. */
  private readonly allySteer = new Map<string, NavSteer>();

  /** Where the ally should head this frame: its goal in the open, the next waypoint of a route when blocked. */
  private navGoal(id: string, motion: AllyMotion, goal: MotionGoal, dt: number): MotionGoal {
    const nav = this.navSvc.navigator;
    if (!nav || goal.speed <= 0) return goal;
    let steer = this.allySteer.get(id);
    if (!steer) { steer = new NavSteer({ repathEvery: 1.2 }, this.allySteer.size * 0.37 % 1); this.allySteer.set(id, steer); }
    const aim = steer.aim(dt, nav, motion.x, motion.z, goal.x, goal.z, this.navSvc.budget);
    return aim.routed ? { ...goal, x: aim.x, z: aim.z, arrive: Math.min(goal.arrive, 1) } : goal;
  }

  /** Which way a member circles its target: alternating through the roster, so they spread. */
  private allySide(member: RosterMember): number {
    return this.squad.getRoster().indexOf(member) % 2 === 0 ? 1 : -1;
  }

  /**
   * An ally that cannot reach CHAGY (the far side of a cliff, outpaced by a vehicle) folds out of
   * where it is and steps out of a rift a few metres behind him, on open walkable ground.
   */
  private riftStepToPlayer(member: RosterMember, motion: AllyMotion): void {
    const p = this.p;
    const hf = getTerrain();
    const back = this.squadHeading + Math.PI;
    let tx = p.x;
    let tz = p.z;
    for (const r of [3.2, 4.5, 2.4, 6]) {
      let found = false;
      for (const a of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9]) {
        const x = p.x + Math.sin(back + a) * r;
        const z = p.z + Math.cos(back + a) * r;
        if (!inWorld(x, z, 2) || this.grid.blocked(x, z, 0.9) || !standable(hf, x, z)) continue;
        if (Math.abs(hf.heightAt(x, z) - hf.heightAt(p.x, p.z)) > 1.2) continue;
        tx = x; tz = z; found = true;
        break;
      }
      if (found) break;
    }
    const col = ALLIES[member.variantId].introSequence === 'thaw' ? 0xffc857 : 0xb24ae0;
    this.fx.ring(motion.x, motion.z, col, 1.8, 0.35);
    this.fx.burst(motion.x, 1, motion.z, col, 12, 4, 0.4, 0.14, -1);
    motion.warp(tx, tz, Math.atan2(p.x - tx, p.z - tz));
    member.companion.setPosition({ x: tx, z: tz });
    this.allyApart.set(member.rosterId, 0);
    this.fx.ring(tx, tz, col, 2.2, 0.4);
    this.fx.burst(tx, 1, tz, col, 16, 5, 0.5, 0.16, -1);
  }

  /** Every live, non-spawning enemy within `maxD` of a point, in the `{x,z,id}` shape
   *  `Companion` needs. Enemies have no stable id of their own, so one is derived from the
   *  array index each call and resolved back through `enemyById` the same frame. */
  private enemiesNear(x: number, z: number, maxD: number): (Vec2 & { id: string })[] {
    const out: (Vec2 & { id: string })[] = [];
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.dead || e.spawning) continue;
      if (Math.hypot(e.x - x, e.z - z) <= maxD) out.push({ x: e.x, z: e.z, id: `e${i}` });
    }
    return out;
  }

  /** Any live, non-spawning, hunting enemy standing close enough to an engaged Squirrel gets a
   *  simple proximity strike against it — the same close-range exposure the player risks in
   *  melee, but scaled down so it is a fair trade against a companion's smaller health pool
   *  rather than a one-shot. Throttled per-enemy (`squirrelStrikeCd`) so a crowd cannot shred
   *  a squirrel every single frame. */
  private strikeSquirrelFromNearbyEnemies(member: RosterMember, pos: Vec2, radius: number, dt: number): void {
    void dt;
    const STRIKE_RANGE = 1.5;
    const STRIKE_DAMAGE = 9;
    const STRIKE_INTERVAL = 0.5;
    for (const e of this.enemies) {
      if (e.dead || e.spawning || e.mode !== 'hunt' || e.stun > 0) continue;
      const d = Math.hypot(e.x - pos.x, e.z - pos.z);
      if (d > STRIKE_RANGE + radius + e.radius) continue;
      const until = this.squirrelStrikeCd.get(e) ?? 0;
      if (this.time < until) continue;
      this.squirrelStrikeCd.set(e, this.time + STRIKE_INTERVAL);
      const dmg = this.coverAbsorb(pos.x, pos.z, STRIKE_DAMAGE, e, e.x, e.z);
      if (dmg <= 0.01) continue;
      member.companion.takeDamage(dmg);
      this.squadActors.get(member.rosterId)?.flashHit();
      this.fx.spray(pos.x, 1.1, pos.z, (pos.x - e.x) / (d || 1), (pos.z - e.z) / (d || 1), 0xff6a80, 4);
      if (member.companion.getState() === 'REBOOT') {
        this.onAllyDowned(member, pos);
        return;
      }
    }
  }

  /**
   * An ally just hit zero health. On its own it goes down for the long reboot. With two or more
   * robots standing over it, they drag it back: a squirrel into a new Rift Cage on the spot, PAKO
   * back into stasis. Either way CHAGY has to fight his way over and free it again.
   */
  private onAllyDowned(member: RosterMember, pos: Vec2): void {
    let around = 0;
    for (const e of this.enemies) {
      if (!e.dead && !e.spawning && Math.hypot(e.x - pos.x, e.z - pos.z) <= RECAPTURE_RADIUS + e.radius) around++;
    }
    const label = ALLIES[member.variantId].label;
    if (around >= RECAPTURE_MIN_ENEMIES) {
      this.recaptureAlly(member, pos);
      return;
    }
    this.fx.ring(pos.x, pos.z, 0xff6a80, 1.8, 0.5);
    this.fx.burst(pos.x, 0.8, pos.z, 0xff6a80, 10, 3, 0.5, 0.14);
    this.hud.toast(`${label.toUpperCase()} IS DOWN · BACK IN ${Math.ceil(member.companion.getRebootRemaining())}s · KEEP THE ROBOTS OFF THEM`, 2600);
  }

  private recaptureAlly(member: RosterMember, pos: Vec2): void {
    const id = member.rosterId;
    const variant = member.variantId;
    const actor = this.squadActors.get(id);
    // a recaptured PAKO lets go of any vehicle he was riding
    if (actor instanceof PakoActor) this.pakoRide.release(actor);
    if (actor) {
      this.gr.scene.remove(actor.root);
      actor.dispose();
    }
    this.squadActors.delete(id);
    this.squadMotion.delete(id);
    this.allyApart.delete(id);
    this.pakoShields.delete(id);
    this.pakoAbilities.delete(id);
    for (const [e, t] of this.taunted) if (t.by === id) this.taunted.delete(e);
    for (let i = this.allyStrikes.length - 1; i >= 0; i--) if (this.allyStrikes[i].rosterId === id) this.allyStrikes.splice(i, 1);
    this.squad.remove(id);

    // the rift snaps shut round them
    this.fx.ring(pos.x, pos.z, 0xffffff, 1.2, 0.3);
    this.fx.ring(pos.x, pos.z, 0xb24ae0, 4, 0.7);
    this.fx.burst(pos.x, 1, pos.z, 0xb24ae0, 30, 6, 0.8, 0.2, -2);
    this.shakeAmt = Math.max(this.shakeAmt, 0.25);
    this.audio.hurt();
    if (variant === 'pako') {
      // a thaw still playing out belongs to the PAKO who just went down
      if (this.pako?.rosterId === id) { this.removePakoBubbleMesh(this.pako); this.pako = null; this.hud.setDialogue(null); }
      if (!this.pako) this.spawnPakoBubble({ x: pos.x, z: pos.z }, true);
      this.hud.showBanner('RECAPTURED', 'PAKO is frozen in stasis again. Hold G beside him to thaw him.', true, 3200);
    } else {
      this.placeCage(`recapture-${this.recaptures++}`, variant as SquirrelVariantId, pos.x, pos.z);
      this.hud.showBanner('RECAPTURED', `${ALLIES[variant].label} was dragged back into a Rift Cage. Free them again.`, true, 3200);
    }
  }

  private enemyById(id: string): Enemy | null {
    const i = Number(id.slice(1));
    const e = this.enemies[i];
    return e && !e.dead ? e : null;
  }

  private resetSquadAndCages(): void {
    this.pakoRide.release();
    for (const c of this.cages) {
      this.gr.scene.remove(c.obj);
      c.shieldMat.dispose();
      c.ringMat.dispose();
      this.gr.scene.remove(c.captive.root);
      c.captive.dispose();
    }
    this.cages = [];
    for (const actor of this.squadActors.values()) this.gr.scene.remove(actor.root);
    this.squadActors.clear();
    this.squadMotion.clear();
    this.allyApart.clear();
    this.allyStrikes.length = 0;
    this.squirrelStrikeCd.clear();
    this.squad.clear();
    this.freedCount = 0;
    this.nearCage = null;
    this.removePakoBubble();
    this.pakoShields.clear();
    this.pakoAbilities.clear();
    this.taunted.clear();
    this.spawnPakoBubble();
  }

  // =====================================================================
  // PAKO: frozen in the Yawa Zone, thawed by CHAGY, then fighting behind his Stasis Shield
  // =====================================================================

  /** Builds the stasis bubble with PAKO frozen inside it, mid-reach, wrapped in the BIGBANG blast
   *  his machine's failsafe froze (a ring of hot shards that hang still in the air). */
  /** Freezes PAKO in a stasis bubble: at the story spot, or (`at`) where robots recaptured him.
   *  A recapture bubble thaws quickly and without the story lines (`quick`). */
  private spawnPakoBubble(at?: { x: number; z: number }, quick = false): void {
    const spot = at ? { ...at } : this.openSpotNear(PAKO_BUBBLE_SPOT.x, PAKO_BUBBLE_SPOT.z, 7, 30);
    if (at) this.grid.resolve(spot, 2.2);
    const obj = new THREE.Group();
    obj.position.set(spot.x, 0, spot.z);
    const mats: THREE.Material[] = [];

    const shellMat = new THREE.MeshBasicMaterial({ color: 0xffc857, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false });
    const shell = new THREE.Mesh(new THREE.SphereGeometry(1.9, 40, 20), shellMat);
    shell.position.y = 1.15;
    obj.add(shell);
    const latticeMat = new THREE.MeshBasicMaterial({ color: 0x3ee08a, wireframe: true, transparent: true, opacity: 0.28, depthWrite: false, fog: false });
    const lattice = new THREE.Mesh(new THREE.IcosahedronGeometry(1.95, 2), latticeMat);
    lattice.position.y = 1.15;
    lattice.name = 'lattice';
    obj.add(lattice);
    mats.push(shellMat, latticeMat);

    // the frozen detonation: shards stopped mid-flight on a shell around him
    const shardMat = new THREE.MeshBasicMaterial({ color: 0xff8a3c, toneMapped: false, fog: false });
    mats.push(shardMat);
    const N = 46;
    const shards = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.07, 0), shardMat, N);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const col = new THREE.Color();
    for (let i = 0; i < N; i++) {
      const u = this.rng.next() * 2 - 1;
      const th = this.rng.next() * Math.PI * 2;
      const r = 1.0 + this.rng.next() * 0.75;
      const sx = Math.sqrt(1 - u * u) * Math.cos(th) * r;
      const sz = Math.sqrt(1 - u * u) * Math.sin(th) * r;
      const sy = 1.15 + u * r * 0.85;
      e.set(this.rng.next() * 3, this.rng.next() * 3, this.rng.next() * 3);
      q.setFromEuler(e);
      const len = 1 + this.rng.next() * 3;
      m.compose(new THREE.Vector3(sx, Math.max(0.1, sy), sz), q, new THREE.Vector3(1, len, 1));
      shards.setMatrixAt(i, m);
      shards.setColorAt(i, col.setHSL(0.06 + this.rng.next() * 0.08, 1, 0.55 + this.rng.next() * 0.2));
    }
    obj.add(shards);

    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffc857, transparent: true, opacity: 0.6, depthWrite: false, fog: false });
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.2, 2.45, 48, 1, 0, 0.001), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05;
    obj.add(ring);
    mats.push(ringMat);
    this.gr.scene.add(obj);

    const actor = new PakoActor(this.pakoAsset);
    actor.place(spot.x, spot.z, 0); // facing south, towards the dome
    actor.setFrozen(true);
    this.gr.scene.add(actor.root);

    // BIGBANG's temporal anchors are not built yet, so nothing holds the bubble shut: the
    // anchor count is zero and the thaw is open as soon as CHAGY reaches him
    const bubble = new StasisBubble(THAW_HOLD_SECONDS, () => 0);
    bubble.open();
    bubble.openDone();
    this.pako = { bubble, x: spot.x, z: spot.z, obj, mats, shards, ring, ringMat, actor, thawT: null, rosterId: null, quick };
  }

  /** Nearest point to (x, z), still inside the Yawa Zone, with nothing solid within `clear`
   *  metres and an open view to the south, searched on rings out to `maxR`; falls back to a
   *  plain push-out. Keeps the thaw out in the open where the
   *  gameplay camera can actually see it, instead of wedged against a tower. */
  private openSpotNear(x: number, z: number, clear: number, maxR: number): { x: number; z: number } {
    for (let r = 0; r <= maxR; r += 2) {
      const n = r === 0 ? 1 : Math.ceil((Math.PI * 2 * r) / 2);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const cx = x + Math.cos(a) * r;
        const cz = z + Math.sin(a) * r;
        if (regionAt(cx, cz) !== 'city' || this.grid.blocked(cx, cz, clear)) continue;
        // the gameplay camera sits behind and above CHAGY to the south (+z): keep that line of
        // sight open so the thaw is never played out behind a tower
        if ([-2.5, 0, 2.5].some((ox) => (this.grid.rayHit(cx + ox, cz, 0, 1, 20) ?? Infinity) < 20)) continue;
        return { x: cx, z: cz };
      }
    }
    const spot = { x, z };
    this.grid.resolve(spot, 3);
    return spot;
  }

  private removePakoBubble(): void {
    const k = this.pako;
    this.pako = null;
    this.nearPako = false;
    this.hud.setDialogue(null);
    if (!k) return;
    this.removePakoBubbleMesh(k);
    // once he has joined, his actor belongs to the squad and is removed with it
    if (!k.rosterId) { this.gr.scene.remove(k.actor.root); k.actor.dispose(); }
  }

  private removePakoBubbleMesh(k: PakoEnt): void {
    if (!k.obj.parent) return;
    this.gr.scene.remove(k.obj);
    k.obj.traverse((o) => { const g = (o as THREE.Mesh).geometry; if (g) g.dispose(); });
    for (const m of k.mats) m.dispose();
  }

  /** Drives the hold-to-thaw ring while PAKO is frozen, then the thaw beats once it breaks. */
  private updatePakoBubble(dt: number): void {
    const k = this.pako;
    this.nearPako = false;
    if (!k) return;
    const p = this.p;

    if (k.thawT === null) {
      const d = Math.hypot(k.x - p.x, k.z - p.z);
      const active = !p.dead && p.stun <= 0 && !this.ending && !this.driving;
      this.nearPako = active && d < PAKO_THAW_REACH;
      k.bubble.tick(this.nearPako && this.input.isHeld('KeyG'), dt);
      const snap = k.bubble.snapshot();
      const lattice = k.obj.getObjectByName('lattice');
      if (lattice) { lattice.rotation.y += dt * 0.25; lattice.rotation.x = Math.sin(this.clock * 0.4) * 0.08; }
      k.shards.rotation.y = Math.sin(this.clock * 0.3) * 0.02; // barely moving: time is stopped in there
      k.ringMat.opacity = snap.progress > 0 ? 0.95 : 0.45 + Math.sin(this.clock * 2) * 0.15;
      (k.ring.geometry as THREE.RingGeometry).dispose();
      k.ring.geometry = new THREE.RingGeometry(2.2, 2.45, 48, 1, 0, Math.max(0.001, snap.progress * Math.PI * 2));
      // the shell strains and brightens as the thaw climbs
      (k.mats[0] as THREE.MeshBasicMaterial).opacity = 0.13 + snap.progress * 0.25 + Math.sin(this.clock * (3 + snap.progress * 14)) * 0.03 * (snap.progress > 0 ? 1 : 0.3);
      k.actor.update(dt, 'IDLE', false);
      if (snap.state === 'FREED') this.breakPakoBubble(k);
      return;
    }

    k.thawT += dt;
    if (k.quick) {
      // freed again after a recapture: he shakes it off and falls straight back in
      if (!k.rosterId && k.thawT >= 0.7) this.pakoJoins(k);
      if (!k.rosterId) { k.actor.place(k.x, k.z, k.actor.root.rotation.y); k.actor.update(dt, 'IDLE', false); }
      if (k.thawT >= 1.2) this.pako = null;
      return;
    }
    this.hud.setDialogue(thawLineAt(k.thawT));
    if (!k.rosterId && k.thawT >= THAW_JOIN_AT) this.pakoJoins(k);
    if (!k.rosterId) {
      // between the break and joining he is on his own: the startled hop plays out in place
      k.actor.place(k.x, k.z, k.actor.root.rotation.y);
      k.actor.update(dt, 'IDLE', false);
    }
    if (k.thawT >= THAW_DURATION) { this.hud.setDialogue(null); this.pako = null; }
  }

  /** The bubble shatters: the frozen blast finally lets go, harmlessly, in a gold-emerald flash. */
  private breakPakoBubble(k: PakoEnt): void {
    this.removePakoBubbleMesh(k);
    k.thawT = 0;
    this.nearPako = false;
    k.actor.thaw();
    this.fx.ring(k.x, k.z, 0xffffff, 1.8, 0.45);
    this.fx.ring(k.x, k.z, 0xffc857, 4.2, 0.9);
    this.fx.ring(k.x, k.z, 0x3ee08a, 6, 1.2);
    this.fx.burst(k.x, 1.2, k.z, 0xff8a3c, 48, 11, 0.9, 0.24);
    this.fx.burst(k.x, 1.2, k.z, 0x3ee08a, 28, 7, 1.1, 0.2);
    this.shakeAmt = Math.max(this.shakeAmt, 0.5);
    this.audio.cache(3);
    this.hud.showBanner(k.quick ? 'PAKO IS BACK' : 'THE THAW', k.quick ? 'Out of stasis again, shield up.' : 'PAKO is free.', false, 2600);
  }

  /** PAKO joins the squad with his Stasis Shield already up. The same actor carries on, so
   *  there is no swap or pop between the thaw and the fight. */
  private pakoJoins(k: PakoEnt): void {
    const member = this.squad.free('pako', { x: k.x, z: k.z });
    k.rosterId = member.rosterId;
    this.squadActors.set(member.rosterId, k.actor);
    this.squadMotion.set(member.rosterId, new AllyMotion(k.x, k.z, this.squadHeading));
    const shield = new StasisShield();
    shield.raise();
    this.pakoShields.set(member.rosterId, shield);
    k.actor.setShield(true, 1);
    this.fx.ring(k.x, k.z, 0x3ee08a, STASIS_DOME_RADIUS, 0.6);
    this.hud.toast('PAKO JOINED THE SQUAD · STASIS SHIELD ONLINE', 3200);
  }

  /** Where a taunting ally stands (on foot or in his seat), or null if he is gone. */
  private tauntTarget(rosterId: string): { x: number; z: number } | null {
    const m = this.squad.getRoster().find((r) => r.rosterId === rosterId);
    if (!m || !m.active || m.companion.getState() === 'REBOOT') return null;
    const mo = this.squadMotion.get(rosterId);
    return mo ? { x: mo.x, z: mo.z } : m.companion.getPosition();
  }

  /** Enemy damage aimed at an ally (a taunted robot's shot or blow): his shield first, then him. */
  private hurtAlly(rosterId: string, raw: number, fromX: number, fromZ: number): void {
    const m = this.squad.getRoster().find((r) => r.rosterId === rosterId);
    if (!m || !m.active || m.companion.getState() === 'REBOOT') return;
    const pos = this.squadMotion.get(rosterId) ?? m.companion.getPosition();
    const dmg = this.coverAbsorb(pos.x, pos.z, raw, null, fromX, fromZ);
    if (dmg <= 0.01) return;
    m.companion.takeDamage(dmg);
    this.squadActors.get(rosterId)?.flashHit();
    this.fx.burst(pos.x, 1.1, pos.z, 0xff3b5c, 6, 4, 0.3, 0.14);
    if (m.companion.getState() === 'REBOOT') this.onAllyDowned(m, { x: pos.x, z: pos.z });
  }

  /** PAKO's chip line: what his abilities are doing. */
  private pakoNote(rosterId: string): string | undefined {
    const a = this.pakoAbilities.get(rosterId);
    if (!a) return undefined;
    if (a.windup01 > 0) return 'RELEASE!';
    if (a.taunting || a.gesturing) return 'TAUNT FIRE';
    if (a.charge01 >= 1) return 'RELEASE READY';
    return a.charge01 > 0.05 ? `CHARGE ${Math.round(a.charge01 * 100)}%` : undefined;
  }

  /** Per frame for each PAKO: decide and play Taunt Fire, Last Present, Absorb and Release and the kick. */
  private tickPakoAbilities(member: RosterMember, actor: PakoActor, motion: AllyMotion, seated: boolean, state: string, dt: number): void {
    let ab = this.pakoAbilities.get(member.rosterId);
    if (!ab) { ab = new PakoAbilities(); this.pakoAbilities.set(member.rosterId, ab); }
    const A = PAKO_ABILITIES;
    const p = this.p;
    let near = 0;
    let blast = 0;
    let nearest = Infinity;
    for (const e of this.enemies) {
      if (e.dead || e.spawning) continue;
      const d = Math.hypot(e.x - motion.x, e.z - motion.z) - e.radius;
      if (d < nearest) nearest = d;
      if (d <= A.taunt.radius) near++;
      if (d <= A.release.radius) blast++;
    }
    const events = ab.step({
      dt, active: member.active && state !== 'REBOOT', seated, enemiesNear: near, enemiesInBlast: blast, nearestEnemy: nearest,
      chagyHp01: p.hp / PLAYER_MAX_HP, chagyDistance: Math.hypot(p.x - motion.x, p.z - motion.z), chagyDead: p.dead,
    });
    actor.setWindup(ab.windup01);
    for (const ev of events) this.pakoAbility(member, actor, motion, ev);
  }

  private pakoAbility(member: RosterMember, actor: PakoActor, motion: AllyMotion, ev: AbilityEvent): void {
    const id = member.rosterId;
    const x = motion.x;
    const z = motion.z;
    const p = this.p;
    if (ev.kind === 'tauntGesture') {
      actor.perform('taunt', PAKO_ABILITIES.taunt.gesture);
      this.fx.ring(x, z, 0xffc857, 2.2, 0.5);
    } else if (ev.kind === 'taunt') {
      // every robot close by turns on PAKO for a while; his dome takes it
      let n = 0;
      for (const e of this.enemies) {
        if (e.dead || e.spawning || e.kind === 'maru') continue;
        if (Math.hypot(e.x - x, e.z - z) - e.radius > ev.radius) continue;
        this.taunted.set(e, { until: this.time + ev.duration, by: id });
        this.fx.beam(x, z, e.x, e.z, 0xffc857, 0.04, 0.25, 1.4);
        n++;
      }
      this.fx.ring(x, z, 0xffc857, ev.radius, 0.7);
      if (n) this.hud.toast(`PAKO · TAUNT FIRE · ${n} ON HIM`, 1600);
      this.audio.telegraph();
    } else if (ev.kind === 'tauntEnd') {
      for (const [e, t] of this.taunted) if (t.by === id) this.taunted.delete(e);
    } else if (ev.kind === 'presentThrow') {
      actor.perform('throw', 0.7);
      actor.fire(Math.atan2(p.x - x, p.z - z));
      this.fx.beam(x, z, p.x, p.z, 0xffc857, 0.08, ev.flight, 1.8, groundY(x, z) + 1.6, groundY(p.x, p.z) + 1.4);
      for (let i = 0; i < 6; i++) {
        const t = (i + 1) / 7;
        this.fx.mote(x + (p.x - x) * t, 1.6 + Math.sin(t * Math.PI) * 2.2, z + (p.z - z) * t, 0xffc857, 0.28, ev.flight + 0.2);
      }
    } else if (ev.kind === 'presentLand') {
      if (p.dead) return;
      p.hp = Math.min(PLAYER_MAX_HP, p.hp + ev.heal);
      for (const e of this.enemies) {
        if (e.dead || e.spawning) continue;
        if (Math.hypot(e.x - p.x, e.z - p.z) - e.radius > ev.stunRadius) continue;
        e.stun = Math.max(e.stun, e.kind === 'maru' ? 0.6 : isHeavy(e.kind) ? 1.2 : ev.stun);
      }
      this.fx.ring(p.x, p.z, 0xffc857, ev.stunRadius, 0.6);
      this.fx.burst(p.x, 1.3, p.z, 0xffc857, 26, 6, 0.7, 0.2);
      this.audio.pickup();
      this.hud.toast(`PAKO · LAST PRESENT · +${ev.heal}`, 1800);
    } else if (ev.kind === 'windup') {
      this.fx.telegraph(x, z, PAKO_ABILITIES.release.radius, ev.duration, 0x3ee08a);
    } else if (ev.kind === 'release') {
      actor.perform('sweep', 1.1);
      this.fx.ring(x, z, 0x3ee08a, ev.radius, 0.6);
      this.fx.ring(x, z, 0xffc857, ev.radius * 0.6, 0.45);
      this.fx.burst(x, 1, z, 0x3ee08a, 40, 10, 0.7, 0.22);
      this.shakeAmt = Math.max(this.shakeAmt, 0.35);
      this.audio.nova();
      for (const e of [...this.enemies]) {
        if (e.dead || e.spawning) continue;
        const dx = e.x - x;
        const dz = e.z - z;
        const d = Math.hypot(dx, dz);
        const dmg = capAllyDamage(e.hp, releaseDamage(Math.max(0, d - e.radius)));
        if (dmg <= 0) continue;
        this.damageEnemy(e, dmg, d > 0.01 ? dx / d : 0, d > 0.01 ? dz / d : 1, false, 2.2, id);
      }
    } else if (ev.kind === 'kick') {
      let best: Enemy | null = null;
      let bd = ev.range;
      for (const e of this.enemies) {
        if (e.dead || e.spawning) continue;
        const d = Math.hypot(e.x - x, e.z - z) - e.radius;
        if (d <= bd) { bd = d; best = e; }
      }
      if (!best) return;
      actor.perform('kick', 0.9);
      const dx = best.x - x;
      const dz = best.z - z;
      const d = Math.hypot(dx, dz) || 1;
      const dmg = capAllyDamage(best.hp, ev.damage);
      if (dmg > 0) this.damageEnemy(best, dmg, dx / d, dz / d, false, 1.6, id);
      this.fx.burst(best.x, 1, best.z, 0xffc857, 8, 5, 0.3, 0.14);
    }
  }

  /** Per frame for each PAKO: tick the shield, drop it while he is down, and raise it again the
   *  moment it is off cooldown, so the shield is up whenever he is fighting. */
  private tickPakoShield(member: RosterMember, actor: PakoActor, dt: number): void {
    let shield = this.pakoShields.get(member.rosterId);
    if (!shield) { shield = new StasisShield(); this.pakoShields.set(member.rosterId, shield); }
    shield.tick(dt);
    const down = member.companion.getState() === 'REBOOT';
    if (down) shield.lower();
    else if (shield.ready && shield.raise()) this.fx.ring(member.companion.getPosition().x, member.companion.getPosition().z, 0x3ee08a, STASIS_DOME_RADIUS, 0.5);
    actor.setShield(shield.active, shield.value / shield.capacity);
  }

  /**
   * Damage aimed at a point inside a raised Stasis Shield dome is soaked by the shield first,
   * and a small pulse is reflected at the attacker (the given enemy, or whoever is nearest the
   * hit's origin). Returns the damage that got through.
   */
  private coverAbsorb(x: number, z: number, dmg: number, attacker: Enemy | null, fromX: number, fromZ: number): number {
    if (!(dmg > 0)) return dmg;
    for (const member of this.squad.getActiveFollowers()) {
      const shield = this.pakoShields.get(member.rosterId);
      if (!shield?.active) continue;
      const c = member.companion.getPosition();
      if (Math.hypot(x - c.x, z - c.z) > STASIS_DOME_RADIUS) continue;
      const r = shield.absorb(dmg);
      if (r.absorbed <= 0) continue;
      // Absorb and Release: what the dome soaks charges PAKO's shockwave
      this.pakoAbilities.get(member.rosterId)?.absorb(r.absorbed);
      const actor = this.squadActors.get(member.rosterId);
      if (actor instanceof PakoActor) actor.shieldHit();
      this.fx.burst(x, 1.2, z, 0x3ee08a, 8, 5, 0.3, 0.14);
      const target = attacker && !attacker.dead ? attacker : this.nearestEnemyTo(fromX, fromZ, 5);
      if (target && r.reflected > 0) {
        const dx = target.x - c.x;
        const dz = target.z - c.z;
        const d = Math.hypot(dx, dz) || 1;
        this.damageEnemy(target, r.reflected, dx / d, dz / d, false, 0.8, member.rosterId);
        this.fx.beam(c.x, c.z, target.x, target.z, 0x3ee08a, 0.06, 0.18);
      }
      if (!shield.active) this.hud.toast('STASIS SHIELD BROKEN · RECHARGING', 1600);
      dmg = r.remaining;
      if (dmg <= 0.01) return 0;
    }
    return dmg;
  }

  private nearestEnemyTo(x: number, z: number, maxD: number): Enemy | null {
    let best: Enemy | null = null;
    let bd = maxD;
    for (const e of this.enemies) {
      if (e.dead || e.spawning) continue;
      const d = Math.hypot(e.x - x, e.z - z);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  /** Time of day blended with the district you stand in. */
  private currentGrade(): Grade {
    const p = this.p;
    const w = regionWeights(p.x, p.z);
    let g = gradeAtPhase(phaseAt(this.dayClock));
    g = mixGrade(g, GRADES[3], w.city * 0.3);
    g = mixGrade(g, GRADES[2], w.coast * 0.45);
    g = mixGrade(g, GRADES[4], w.dome * 0.22);
    g = mixGrade(g, GRADES[1], w.desert * 0.4);
    g = mixGrade(g, GRADES[5], w.industrial * 0.22);
    return g;
  }

  private gradeT = 0;

  private updateWorld(dt: number): void {
    const p = this.p;
    if (!this.debugTimeLock) this.dayClock += dt;
    const region = regionAt(p.x, p.z);
    if (region !== this.region) {
      this.region = region;
      this.hud.showBanner(REGION_NAMES[region], REGION_BLURBS[region], false, 2800);
      this.audio.pickup();
    }
    this.gradeT -= dt;
    if (this.gradeT <= 0) {
      this.gradeT = 0.2;
      this.stage.setTarget(this.currentGrade());
    }
    const rw = regionWeights(p.x, p.z);
    this.updateStorm(dt, rw.dome);
    this.weather.update(dt, this.dayClock, rw, this.storm.intensity);
    if (this.debugWeather) { this.weather.rain = this.debugWeather.rain; this.weather.dust = this.debugWeather.dust; this.weather.wet = this.debugWeather.wet; }
    else if (this.social.mods.forceRain) { this.weather.rain = 1; this.weather.wet = 1; this.weather.dust = 0; }
    this.audio.openness = region === 'savanna' || region === 'coast' || region === 'desert' ? 1 : region === 'city' || region === 'industrial' ? 0.15 : 0.5;
    this.scrubCd = Math.max(0, this.scrubCd - dt);
    this.scrubT = Math.max(0, this.scrubT - dt);

    const patrol = this.director2.update(dt, this.enemies.length, this.tier, region, region === 'dome' || !!this.ending || p.dead);
    if (patrol) this.spawnPatrol(this.social.mods.enemyScale < 1 ? patrol.slice(0, scaledCount(patrol.length, this.social.mods.enemyScale)) : patrol);
    this.updateCamps(dt);
    this.updateMissions(dt, region);
    this.updateBoss(dt);
    this.updateDome(dt);
    this.updateGunship(dt);
    this.updateCaches(dt);
    this.updatePeds(dt);
    this.updateVehicles(dt);
    this.decals.update(dt);
  }

  private bumpTier(): void {
    const t = tierFor(this.stats.kills);
    if (t <= this.tier) return;
    this.tier = t;
    const unlocked = WEAPON_ORDER.find((id) => WEAPONS[id].unlockAfterWave === t && t > 0);
    this.hud.showBanner(`TIER ${t}`, unlocked ? `${WEAPONS[unlocked].name} ONLINE · ${this.tapWord} ${WEAPONS[unlocked].key}` : 'The world takes notice.', false, 3000);
    this.audio.waveClear();
    this.p.hp = Math.min(PLAYER_MAX_HP, this.p.hp + 20);
    this.debt.reduce(10);
    this.earnPower(`TIER ${t}`);
    if (t === 3 && this.bossState === 'sleeping') window.setTimeout(() => this.hud.toast('A RED SIGNAL BURNS ON THE EASTERN COAST', 4200), 3200);
  }

  /** A roaming patrol that wanders toward where the player is. */
  private spawnPatrol(kinds: EnemyKind[]): void {
    const p = this.p;
    const a = this.rng.next() * Math.PI * 2;
    const r = 42 + this.rng.next() * 10;
    const cx = p.x + Math.cos(a) * r;
    const cz = p.z + Math.sin(a) * r;
    if (!inWorld(cx, cz, 8)) return;
    for (const k of kinds) {
      const e = this.spawnEnemy(k, cx + this.rng.range(-4, 4), cz + this.rng.range(-4, 4), 'patrol');
      e.homeX = e.wx = p.x + this.rng.range(-8, 8);
      e.homeZ = e.wz = p.z + this.rng.range(-8, 8);
    }
  }

  private updateCamps(dt: number): void {
    const p = this.p;
    this.camps.forEach((c, i) => {
      const hadGarrison = c.garrison.length > 0;
      c.garrison = c.garrison.filter((e) => !e.dead && this.enemies.includes(e));
      if (hadGarrison && c.garrison.length === 0) this.missions.onCampCleared(i);
      c.cool = Math.max(0, c.cool - dt);
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      if (c.garrison.length === 0 && c.cool <= 0 && d < 58 && d > 26 && !this.ending && this.enemies.length < maxAlive(this.tier) + 4) {
        const kinds = composeGroup(this.rng, this.tier, c.region, campSize(this.rng, this.tier));
        c.garrison = kinds.map((k) => this.spawnEnemy(k, c.x + this.rng.range(-4, 4), c.z + this.rng.range(-4, 4), 'patrol'));
        c.cool = 150;
        this.decals.add('scorch', c.x, c.z, 0, 5);
        this.stage.grass.addBurn(c.x, c.z, 2.4, 0.55);
      }
    });
  }

  /** What a navigation contract sees of the game (src/game/missions/world.ts). Built once; values are read live. */
  private missionWorld(): MissionWorld {
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- the getters below belong to the returned object, so they reach the game through this alias
    const game = this;
    return (this.missionWorldObj ??= {
      get player() { return game.p; },
      get nav() { return game.navSvc.navigator; },
      get tier() { return game.tier; },
      get region() { return game.missionRegion; },
      get time() { return game.time; },
      get rng() { return game.rng; },
      enemies: () => this.enemies,
      spawn: (kind, x, z, mode, hpMul) => this.spawnEnemy(kind, x, z, mode, hpMul),
      compose: (count) => composeGroup(this.rng, this.tier, this.missionRegion, count),
      groundY: (x, z) => groundY(x, z),
      cages: () => this.cages.filter((c) => c.cage.snapshot().state !== 'FREED').map((c) => ({ id: c.anchorId, x: c.x, z: c.z })),
      sight: (ax, az, bx, bz) => {
        const ay = groundY(ax, az) + 1.5;
        const by = groundY(bx, bz) + 1.2;
        if (!lineOfSight(getTerrain(), ax, ay, az, bx, by, bz)) return false;
        const d = Math.max(1, Math.hypot(bx - ax, bz - az));
        return this.grid.rayHit3d(ax, ay, az, (bx - ax) / d, (bz - az) / d, (by - ay) / d, d - 0.5) === null;
      },
      fx: { ring: (x, z, c, r, d) => this.fx.ring(x, z, c, r, d), beam: (ax, az, bx, bz, c, wd, d, y, ay, by) => this.fx.beam(ax, az, bx, bz, c, wd, d, y, ay, by) },
      light: (req) => this.gr.lights.request(req),
      vfx: this.vfx,
      toast: (t, ms) => this.hud.toast(t, ms),
      banner: (t, sub, ms) => this.hud.showBanner(t, sub, true, ms ?? 2400),
      scene: this.gr.scene,
    });
  }

  private updateMissions(dt: number, region: Region): void {
    const p = this.p;
    if (this.ending || p.dead) return;
    this.missionRegion = region;
    // the navigation contracts need a route finder; the grid navigator is enough, the navigation mesh only makes it faster
    const navReady = this.navSvc.navigator !== null;
    // effects: the built-in cues always exist, but the effect contracts are offered only where the player can draw them well (not low, not ?safe)
    const vfxReady = !SAFE_MODE && this.gr.quality !== 'low';
    // Rescue needs a Rift Cage that is spawned and still shut
    const cagesReady = this.cages.some((c) => c.cage.snapshot().state !== 'FREED');
    if (navReady !== this.missionNavCap || vfxReady !== this.missionVfxCap || cagesReady !== this.missionCageCap) {
      this.missionNavCap = navReady;
      this.missionVfxCap = vfxReady;
      this.missionCageCap = cagesReady;
      this.missions.setCapabilities({ navmesh: navReady, vfx: vfxReady, cosmeticPhysics: false, cages: cagesReady });
    }
    this.missions.update(dt, this.tier, region, p.x, p.z, this.camps.length);
    this.missionRt.sync(this.missions, dt, this.missionWorld());
    const m = this.missions.current;
    if (m?.def.kind === 'survive' && m.anchor) {
      this.missions.tickSurvive(dt, Math.hypot(p.x - m.anchor.x, p.z - m.anchor.z));
    }
    const reward = this.missions.claim();
    if (reward) {
      this.stats.score += reward.scoreAward;
      this.debt.reduce(reward.debtRelief);
      this.audio.waveClear();
      this.economy.noteContract(this.missions.lastRuleId);
      this.hud.toast(reward.debtRelief > 0 ? `CONTRACT CLEAR · +${reward.scoreAward} · -${reward.debtRelief} DEBT` : `CONTRACT CLEAR · +${reward.scoreAward}`, 2600);
      this.fx.ring(p.x, p.z, 0xffd27a, 3, 0.5);
      if (this.missions.completedCount % 3 === 0) this.earnPower('CONTRACT STREAK');
    }
  }

  private updateBoss(dt: number): void {
    const p = this.p;
    const dl = Math.hypot(p.x - LAIR.x, p.z - LAIR.z);
    if (this.bossState === 'down') {
      this.bossRearm -= dt;
      if (this.bossRearm <= 0) this.bossState = 'sleeping';
    }
    if (this.bossState === 'sleeping' && dl < 42) {
      if (this.tier >= 3) {
        const e = this.spawnEnemy('maru', LAIR.x, LAIR.z, 'hunt');
        e.cd = 2;
        this.bossState = 'alive';
        this.hud.showBanner('MARU', 'The signal answers.', true, 3000);
        this.audio.waveStart(true);
      } else if (this.time > this.bossHint) {
        this.bossHint = this.time + 20;
        this.hud.toast(`THE SIGNAL IS TOO STRONG · REACH TIER 3 (${TIER_KILLS[3]} KILLS)`, 3200);
      }
    }
  }

  private updateDome(dt: number): void {
    const p = this.p;
    this.domeCd = Math.max(0, this.domeCd - dt);
    const inside = !p.dead && Math.hypot(p.x - DOME.x, p.z - DOME.z) < DOME.r;
    if (inside) {
      p.hp = Math.min(PLAYER_MAX_HP, p.hp + 7 * dt);
      this.debt.reduce(3 * dt);
      if (this.domeCd <= 0) {
        this.domeCd = 120;
        this.mendDome();
        this.hud.toast('THE DOME BREATHES · SAFE GROUND', 2800);
      }
    }
    // hostiles cannot stand under the Dome
    for (const e of this.enemies) {
      const dx = e.x - DOME.x;
      const dz = e.z - DOME.z;
      const d = Math.hypot(dx, dz) || 1;
      if (d < DOME.r + 1) {
        e.x += (dx / d) * 9 * dt;
        e.z += (dz / d) * 9 * dt;
        if (d < DOME.r - 4) { e.x = DOME.x + (dx / d) * (DOME.r - 4); e.z = DOME.z + (dz / d) * (DOME.r - 4); }
      }
    }
  }

  /** Set piece one: MARU's gunship crosses the glass skyline and rakes the street. */
  private updateGunship(dt: number): void {
    const p = this.p;
    this.gunshipCd = Math.max(0, this.gunshipCd - dt);
    if (this.gunshipT < 0 && this.region === 'city' && this.gunshipCd <= 0 && !this.ending && !p.dead && this.tier >= 1) {
      this.gunshipT = 0;
      this.gunshipStrikes = 0;
      this.gunshipDropped = false;
      this.gunshipFrom.set(p.x - 65, 8, p.z - 11);
      this.gunshipTo.set(p.x + 65, 7.5, p.z - 13);
      this.gunshipCd = 240;
      this.hud.showBanner('MARU GUNSHIP', 'It has seen you. Keep moving.', true, 3200);
      this.audio.gunship();
    }
    if (this.gunshipT >= 0) {
      this.gunshipT += dt / 17;
      const t = Math.min(1, this.gunshipT);
      // it keeps pace with the player's position so it stays in frame
      this.gunshipFrom.z += (p.z - 11 - this.gunshipFrom.z) * dt;
      this.gunshipTo.z += (p.z - 13 - this.gunshipTo.z) * dt;
      this.gunship.fly(t, this.gunshipFrom, this.gunshipTo, this.clock);
      if (t > 0.2 && t < 0.8) this.shakeAmt = Math.max(this.shakeAmt, 0.1);
      const sched = [0.4, 0.46, 0.52, 0.58, 0.64];
      while (this.gunshipStrikes < sched.length && t >= sched[this.gunshipStrikes]) {
        const tx = p.x + p.vx * 0.9 + this.rng.range(-1.5, 1.5);
        const tz = p.z + p.vz * 0.9 + this.rng.range(-1.5, 1.5);
        this.strikes.push({ x: tx, z: tz, t: 1.0 });
        this.fx.telegraph(tx, tz, 3, 1.0);
        this.audio.telegraph();
        this.gunshipStrikes++;
      }
      if (t >= 0.6 && !this.gunshipDropped) {
        this.gunshipDropped = true;
        for (let i = 0; i < 2; i++) this.spawnEnemy('drone', p.x + this.rng.range(-14, 14), p.z - 18 + this.rng.range(-4, 4), 'hunt');
      }
      if (this.gunshipT >= 1) { this.gunshipT = -1; this.gunship.group.visible = false; this.gunship.light.intensity = 0; }
    }
    for (const s of this.strikes) s.t -= dt;
    for (const s of this.strikes) {
      if (s.t > 0) continue;
      this.fx.burst(s.x, 0.6, s.z, 0xffb347, 40, 12, 0.7, 0.32);
      this.fx.ring(s.x, s.z, 0xff6a4d, 7, 0.5);
      this.audio.slam();
      this.audio.duck(0.4, 0.5);
      this.shakeAmt = Math.max(this.shakeAmt, 0.5);
      this.decals.add('scorch', s.x, s.z, this.rng.next() * 3, 3.4);
      this.stage.grass.addBurn(s.x, s.z, 2.2, 1);
      if (!p.dead && Math.hypot(p.x - s.x, p.z - s.z) < 3.1) this.hurtPlayer(18, 0, s.x, s.z, 8);
    }
    this.strikes = this.strikes.filter((s) => s.t > 0);
  }

  private updateCaches(dt: number): void {
    const p = this.p;
    for (const c of this.caches) {
      if (c.respawn > 0) {
        c.respawn -= dt;
        if (c.respawn <= 0) c.obj.visible = true;
        else continue;
      }
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      c.obj.visible = d < 95;
      if (!c.obj.visible) continue;
      c.obj.rotation.y += dt * 1.6;
      c.obj.children[0].position.y = 1.1 + Math.sin(this.clock * 2.4 + c.x) * 0.15;
      if (d < 1.8 && !p.dead) this.openCache(c);
    }
  }

  private openCache(c: CacheEnt): void {
    const p = this.p;
    c.respawn = 150;
    c.obj.visible = false;
    this.stats.caches++;
    this.stats.score += 100 * (c.rarity + 1);
    this.audio.cache(c.rarity);
    const col = [0xffd27a, 0x6ff7ff, 0xff4da6][c.rarity];
    this.fx.ring(c.x, c.z, col, 4 + c.rarity, 0.6);
    this.fx.burst(c.x, 1, c.z, col, 24 + c.rarity * 10, 8, 0.8, 0.22);
    if (c.rarity === 0) {
      this.debt.reduce(25);
      p.hp = Math.min(PLAYER_MAX_HP, p.hp + 12);
      this.hud.toast('TIME BATTERY · DEBT −25 · +12 HP', 2200);
    } else {
      const id = c.rarity === 1 ? this.rng.pick<PowerUpId>(['aegis', 'slipstream', 'overclock']) : this.director.reward(this.time);
      this.grantPower(id, c.x, c.z);
      if (c.rarity === 2) {
        const w = this.arsenal.current;
        if (w) this.arsenal.ammo = WEAPONS[w].maxAmmo;
        this.hud.toast(`RARE CACHE · ${POWERUPS[id].name} · AMMO REFILLED`, 2600);
      }
    }
  }

  private updatePeds(dt: number): void {
    const p = this.p;
    for (const q of this.peds) {
      if (Math.abs(q.x - p.x) > 90 || Math.abs(q.z - p.z) > 90) continue;
      stepPed(q, dt, this.rng, this.alerts);
      this.grid.resolve(q, 0.35);
    }
    this.alerts.length = 0;
  }

  private updateVehicles(dt: number): void {
    for (const v of this.vehicles) {
      if (v.occupied) continue;
      const st = v.st;
      st.speed *= Math.exp(-2.2 * dt);
      st.vx *= Math.exp(-2.2 * dt);
      st.vz *= Math.exp(-2.2 * dt);
      st.slip *= Math.exp(-2.2 * dt);
      // a coasting or shoved vehicle collides like a driven one (footprint, slope, cliff edges)
      if (Math.hypot(st.vx, st.vz) > 0.02) {
        const cx0 = st.x;
        const cz0 = st.z;
        st.x += st.vx * dt;
        st.z += st.vz * dt;
        const m = moveVehicle(st, v.kind, cx0, cz0, this.vehicleWorld);
        const pl = Math.hypot(m.pushX, m.pushZ);
        if (pl > 0.001) crash(st, m.pushX / pl, m.pushZ / pl);
      } else st.vx = st.vz = st.speed = st.slip = 0;
      v.mesh.place(st.x, st.z, st.heading, st.speed, 0, this.clock, false);
      this.tiltToTerrain(v.mesh.group, st.heading, dt);
    }
  }

  // ---- vehicles ----

  /** Movement input rotated to the camera's current orbit, so up is always up the screen. */
  private screenMove(): { x: number; z: number } {
    const m = this.input.move();
    // the waterfall shot's own turn is kept out of a held input, so it never steers CHAGY
    return screenToWorld(m.x, m.z, this.scenic.inputYaw(this.cam.yaw, Math.hypot(m.x, m.z) > 0.05));
  }

  /** Aim-stick direction rotated the same way (touch aiming). Null when the stick is idle. */
  private screenAimStick(): { x: number; z: number } | null {
    const st = this.input.aimStick();
    return st ? screenToWorld(st.x, st.z, this.cam.yaw) : null;
  }

  /** A short camera kick (field of view and roll). Skipped entirely under reduced motion. */
  private kickCamera(fov: number, roll: number): void {
    if (!this.reducedMotion) this.cam.impulse(fov, roll);
  }

  private static readonly SIDE_NAMES: Record<CameraSide, string> = { left: 'LEFT SHOULDER', center: 'CENTER', right: 'RIGHT SHOULDER' };

  private handleActions(active: boolean): void {
    const input = this.input;
    const p = this.p;
    if (!this.driving) {
      let best: VehicleEnt | null = null;
      let bd = 3.8;
      for (const v of this.vehicles) {
        const d = Math.hypot(v.st.x - p.x, v.st.z - p.z);
        if (!v.occupied && d < bd) { bd = d; best = v; }
      }
      this.nearVehicle = best;
    } else this.nearVehicle = null;
    // camera: B swaps shoulders (works on foot and while riding), N recenters, the wheel zooms
    // (any hand turn also hands the view over from the waterfall shot at once)
    if (input.consume('KeyB')) { this.scenic.manual(); this.hud.toast(`CAMERA · ${Game.SIDE_NAMES[this.cam.swap()]}`, 800); }
    if (input.consume('KeyN')) { this.scenic.manual(); this.cam.recenter(); this.hud.toast('CAMERA · CENTER', 800); }
    // free 360-degree orbit: middle- or right-drag (right only when the scope does not need it),
    // the , and . keys, or dragging the CAM button on touch
    input.rightTurnsCamera = this.arsenal.current !== 'sniper';
    const orbitDt = this.lastRaw;
    const handTurn = -input.consumeOrbit() * CAMERA.orbitPerPixel + ((input.isHeld('Period') ? 1 : 0) - (input.isHeld('Comma') ? 1 : 0)) * CAMERA.orbitKeyRate * orbitDt;
    if (handTurn !== 0 && Number.isFinite(handTurn)) this.scenic.manual();
    this.cam.turn(handTurn);
    const wheel = input.consumeWheel();
    if (wheel !== 0) this.cam.nudgeZoom(wheel * 0.0007);
    if (!active) return;
    // E is vehicle enter/exit only now — Unbinding has its own key (G, see updateRiftCages),
    // so a nearby cage no longer needs to "win" the press against a nearby vehicle.
    if (input.consume('KeyE')) {
      if (this.driving) this.exitVehicle();
      else if (this.nearVehicle) this.enterVehicle(this.nearVehicle);
    }
    if (input.consume('KeyR')) this.scrub();
    if (input.consume('KeyQ')) {
      if (this.driving) this.setStation((this.station + 1) % STATION_NAMES.length);
      else this.hud.toast('GET IN A BUGGY TO TUNE THE RADIO', 1600);
    }
    // materialize a weapon: available on foot and mounted alike, so CHAGY can draw a gun
    // without having to stop and dismount first
    for (const [i, id] of WEAPON_ORDER.entries()) {
      if (input.consume(`Digit${i + 1}`) || input.consume(`Numpad${i + 1}`)) this.materialize(id);
    }
  }

  private enterVehicle(v: VehicleEnt): void {
    const p = this.p;
    this.driving = v;
    v.occupied = true;
    p.vx = p.vz = p.kx = p.kz = 0;
    p.dashT = 0;
    this.phased = false;
    this.audio.enterVehicle();
    this.fx.ring(v.st.x, v.st.z, 0xffb347, 3, 0.4);
    if (this.station === 0) this.setStation(1);
    this.hud.toast(this.input.touchMode ? 'STEER WITH THE LEFT STICK · AIM STICK TO SHOOT · DASH BOOSTS' : 'WASD STEER · AIM/FIRE WITH MOUSE · F STRIKE · SPACE BOOST · SHIFT DRIFT · B CAMERA · E EXIT', 4200);
  }

  private exitVehicle(): void {
    const v = this.driving;
    if (!v) return;
    const sp = Math.hypot(v.st.vx, v.st.vz);
    if (sp > 10) { this.hud.toast('SLOW DOWN TO GET OUT', 1200); return; }
    const p = this.p;
    const spot = this.safeExitSpot(v);
    if (!spot) { this.hud.toast('NO SAFE SPOT TO GET OUT · MOVE CLEAR', 1400); return; }
    p.x = spot.x;
    p.z = spot.z;
    this.driving = null;
    v.occupied = false;
    this.chagy.root.position.y = 0;
    this.chagy.root.rotation.x = 0;
    this.chagy.root.rotation.z = 0;
    this.setStation(0);
    this.audio.engine(false, 0, false);
  }

  /**
   * Somewhere CHAGY can stand beside vehicle `v`: not in a collider or another vehicle, on
   * walkable ground, out of the water, inside the world, and not over a drop (so getting out on
   * the Mesa lip does not leave him at the foot of the wall).
   */
  private safeExitSpot(v: VehicleEnt): { x: number; z: number } | null {
    const hf = getTerrain();
    const base = groundY(v.st.x, v.st.z);
    const water = (this.waterMap ??= waterLayout(hf));
    const clear = (x: number, z: number): boolean => {
      if (!inWorld(x, z, 3)) return false;
      if (this.grid.blocked(x, z, PLAYER_RADIUS)) return false;
      for (const o of this.vehicles) {
        if (o !== v && distanceToFootprint(o.kind, o.st.x, o.st.z, o.st.heading, x, z) < PLAYER_RADIUS + 0.2) return false;
      }
      return true;
    };
    const ideal = exitSpot(v.st, v.kind, (x, z) => clear(x, z) && standable(hf, x, z) && Math.abs(groundY(x, z) - base) <= 1.6 && !waterAt(water, hf, x, z));
    if (ideal) return ideal;
    // nowhere ideal (wedged in a gap, parked in the stream, on a steep bank): wading or a short
    // drop beats being stuck in the seat, as long as it is not inside something
    return exitSpot(v.st, v.kind, (x, z) => clear(x, z) && Math.abs(groundY(x, z) - base) <= 4);
  }

  /**
   * After everything has moved this frame: vehicles shove each other apart by mass (parked,
   * driven or ridden by PAKO), and bodies under a vehicle are eased out from beneath it. A slow
   * vehicle never hurts anyone; ramming damage stays with `updateDriving` above 6 m/s.
   */
  private collideVehicles(): void {
    const vs = this.vehicles;
    if (!vs.length) return;
    const before = this.vehiclePrev;
    before.length = 0;
    for (const v of vs) before.push(v.st.x, v.st.z);
    const contacts = separateVehicles(vs, this.vehicleWorld);
    // a shove is a move like any other: it stops at cliff lips, slopes and the world edge
    for (let i = 0; i < vs.length; i++) {
      const v = vs[i];
      const x0 = before[i * 2];
      const z0 = before[i * 2 + 1];
      if (v.st.x === x0 && v.st.z === z0) continue;
      moveVehicle(v.st, v.kind, x0, z0, this.vehicleWorld);
      if (v !== this.driving) v.mesh.place(v.st.x, v.st.z, v.st.heading, v.st.speed, 0, this.clock, false);
    }
    for (const c of contacts) {
      if (c.impact < 3) continue;
      const mine = this.driving && (vs[c.a] === this.driving || vs[c.b] === this.driving);
      this.fx.burst(c.x, 0.7, c.z, 0xffd27a, Math.min(16, 4 + Math.round(c.impact)), 6, 0.35, 0.12, 8);
      if (mine) {
        this.audio.crash(Math.min(1, c.impact / 18));
        this.shakeAmt = Math.max(this.shakeAmt, Math.min(0.5, c.impact / 30));
        if (c.impact > 16) this.hurtPlayer((c.impact - 16) * 1.2, 0, c.x, c.z, 2);
      }
    }
    for (const v of vs) {
      const st = v.st;
      const bound = FOOTPRINTS[v.kind].bound;
      for (const e of this.enemies) {
        if (e.dead || e.spawning || e.kind === 'drone' || e.kind === 'maru') continue;
        if (Math.abs(e.x - st.x) > bound + e.radius || Math.abs(e.z - st.z) > bound + e.radius) continue;
        if (pushOutOfFootprint(st, v.kind, e, e.radius * 0.9) > 0) this.grid.resolve(e, e.radius);
      }
      for (const m of this.squad.getRoster()) {
        const mo = this.squadMotion.get(m.rosterId);
        if (!mo || (this.pakoRide.vehicle === v && this.squadActors.get(m.rosterId) instanceof PakoActor)) continue;
        if (Math.abs(mo.x - st.x) > bound + 1 || Math.abs(mo.z - st.z) > bound + 1) continue;
        if (pushOutOfFootprint(st, v.kind, mo, 0.45) > 0) this.grid.resolve(mo, 0.45);
      }
      if (!this.driving && !this.p.dead && Math.abs(this.p.x - st.x) < bound + 1 && Math.abs(this.p.z - st.z) < bound + 1 && this.air.y < 0.6) {
        if (pushOutOfFootprint(st, v.kind, this.p, PLAYER_RADIUS) > 0) this.grid.resolve(this.p, PLAYER_RADIUS);
      }
    }
    // CHAGY rides where his vehicle ended up
    if (this.driving) { this.p.x = this.driving.st.x; this.p.z = this.driving.st.z; }
  }

  private updateDriving(dt: number, active: boolean): void {
    const v = this.driving!;
    const st = v.st;
    const p = this.p;
    const input = this.input;
    const mv = active ? this.screenMove() : { x: 0, z: 0 };
    p.aim = this.rideAim; // the real aim from last frame (p.aim is reset to the heading below)

    // aim: same mouse/aim-stick input as on foot, but kept independent of the vehicle's
    // heading so CHAGY can track and shoot a target while steering somewhere else entirely.
    // falls back to facing straight ahead when there is no active aim input.
    if (input.touchMode) {
      const stick = this.screenAimStick();
      if (active && stick) p.aim = Math.atan2(stick.x, stick.z);
      else if (active) p.aim = lerpAngle(p.aim, st.heading, damp(6, dt));
    } else if (active) {
      this.gr.camera.updateMatrixWorld();
      const ndc = new THREE.Vector2((input.mouseX / window.innerWidth) * 2 - 1, -(input.mouseY / window.innerHeight) * 2 + 1);
      this.raycaster.setFromCamera(ndc, this.gr.camera);
      if (this.aimFromCursor(dt)) {
        p.aim = Math.atan2(this.aimRaw.x - st.x, this.aimRaw.z - st.z);
      }
    }

    // fire: same gating as on foot (arsenal state, ammo, cooldown); materialize is handled
    // in handleActions for both on-foot and mounted, since it reads number keys either way.
    if (v.kind === 'crab') this.updateCrabGuns(v, dt, active && input.firing);
    else if (active && input.firing) {
      if (this.arsenal.canFire()) {
        const over = this.powers.isActive('overclock');
        const id = this.arsenal.consumeShot(over ? { rate: 0.6, free: true } : {});
        if (id) {
          this.stats.shots++;
          this.fireWeapon(id, st.x, st.z, p.aim, false);
          if (this.powers.isActive('echo')) this.echoLog.push({ t: this.time, kind: 'fire', x: st.x, z: st.z, dir: p.aim, weapon: id });
          if (this.arsenal.current === null) this.onWeaponEmpty();
        }
      } else if (this.arsenal.current === null && input.consumeClick()) {
        this.audio.empty();
        this.hud.toast(`NO WEAPON · ${this.tapWord} 1 TO 6 TO MATERIALIZE`, 1800);
      }
    }

    // seated melee: F throws a swing from the saddle at whatever is on that side of the bike
    if (active && p.meleeCd <= 0 && input.consume('KeyF')) this.rideStrike(v);
    if (this.rideHitIn >= 0) {
      this.rideHitIn -= dt;
      if (this.rideHitIn < 0) this.landRideStrike(v);
    }

    let boost = false;
    if (active && p.dashCd <= 0 && input.consume('Space')) {
      boost = true;
      this.dashCdMax = 4;
      p.dashCd = 4;
      this.audio.dash();
      this.fx.ring(st.x, st.z, 0x6ff7ff, 3.4, 0.4);
      // on touch there is no handbrake key, so boosting into a sharp turn drifts
      if (Math.hypot(mv.x, mv.z) > 0.3 && Math.abs(wrapAngle(Math.atan2(mv.x, mv.z) - st.heading)) > 0.8) this.driftHold = 0.8;
    }
    this.driftHold = Math.max(0, this.driftHold - dt);
    const hand = this.input.isHeld('ShiftLeft') || this.input.isHeld('ShiftRight') || this.driftHold > 0;
    // ice: Pure Winter cuts grip and acceleration, so tracks slide and braking takes room
    const traction = 1 - (1 - ICE_TRACTION) * smoothstep(0.15, 0.7, regionWeights(st.x, st.z).winter);
    const sx0 = st.x;
    const sz0 = st.z;
    const r = stepVehicle(st, { dx: mv.x, dz: mv.z, boost, handbrake: hand, traction }, dt);

    // collisions: the whole footprint against colliders, the world edge, slopes too steep for
    // wheels and cliff edges, in short sub-steps so a boost cannot skip through a tree
    const moved = moveVehicle(st, v.kind, sx0, sz0, this.vehicleWorld);
    const px = moved.pushX;
    const pz = moved.pushZ;
    const pl = Math.hypot(px, pz);
    if (pl > 0.001) {
      const into = crash(st, px / pl, pz / pl);
      if (into > 5) {
        this.audio.crash(Math.min(1, into / 18));
        this.shakeAmt = Math.max(this.shakeAmt, Math.min(0.6, into / 28));
        this.fx.burst(st.x + (px / pl) * -1.3, 0.7, st.z + (pz / pl) * -1.3, 0xffd27a, 14, 8, 0.4, 0.12, 8);
        if (into > 13) this.hurtPlayer((into - 13) * 1.4, 0, st.x - px / pl, st.z - pz / pl, 2);
      }
    }
    const sp = Math.hypot(st.vx, st.vz);
    const hl = sp || 1;
    // ram the glass
    for (const sq of this.stage.spires) {
      if (sq.solid && sp > 8 && distanceToFootprint(v.kind, st.x, st.z, st.heading, sq.x, sq.z) < SPIRE_RADIUS + 0.45) this.shatterSpire(sq, sq.x, sq.z, st.vx / hl, st.vz / hl);
    }
    // ram the robots
    if (sp > 6) {
      for (const e of this.enemies) {
        if (e.dead || e.spawning) continue;
        if (distanceToFootprint(v.kind, st.x, st.z, st.heading, e.x, e.z) < e.radius + 0.25 && (this.ramCd.get(e) ?? 0) <= this.time) {
          this.ramCd.set(e, this.time + 0.45);
          const heavy = isHeavy(e.kind);
          this.stats.rammed++;
          this.damageEnemy(e, sp * (heavy ? 2.2 : 4.2), st.vx / hl, st.vz / hl, false, heavy ? 0.5 : 3);
          this.fx.burst(e.x, 0.9, e.z, 0xffd27a, 12, 8, 0.4, 0.14);
          this.hitstop = Math.max(this.hitstop, 0.035);
          this.audio.crash(0.4);
        }
      }
    }
    if (sp > 4) this.alerts.push({ x: st.x, z: st.z, r: 6 + sp * 0.4 });

    // marks and smoke
    v.skidT -= dt;
    const skidding = r.drift || Math.abs(st.slip) > 2.4 || (hand && sp > 5);
    if ((skidding || st.boost > 0) && sp > 4) {
      const fx = Math.sin(st.heading);
      const fz = Math.cos(st.heading);
      if (skidding && v.skidT <= 0) {
        v.skidT = 0.045;
        const rot = -Math.atan2(st.vx, st.vz);
        for (const sd of [-1, 1]) this.decals.add('skid', st.x - fx * 1.1 + fz * 0.95 * sd, st.z - fz * 1.1 - fx * 0.95 * sd, rot, 0.9 + sp * 0.03);
      }
      if (skidding) {
        for (let i = 0; i < 2; i++) this.fx.mote(st.x - fx * 1.3 + (this.rng.next() - 0.5) * 1.6, 0.25 + this.rng.next() * 0.5, st.z - fz * 1.3 + (this.rng.next() - 0.5) * 1.6, 0x8c7f70, 0.5 + this.rng.next() * 0.3, 0.9);
      }
      if (st.boost > 0) this.fx.mote(st.x - fx * 1.7, 0.45, st.z - fz * 1.7, 0x6ff7ff, 0.32, 0.45);
    }

    this.rideAim = p.aim;
    // CHAGY rides along: the world sees him where the buggy is
    p.x = st.x; p.z = st.z; p.vx = st.vx; p.vz = st.vz; p.aim = st.heading;
    // the camera leads toward the REAL aim point (mouse), not the vehicle's heading
    if (input.touchMode) this.aimPoint.set(st.x + Math.sin(this.rideAim) * 8, groundY(st.x + Math.sin(this.rideAim) * 8, st.z + Math.cos(this.rideAim) * 8) + 1, st.z + Math.cos(this.rideAim) * 8);
    this.replay.push(this.time, { x: p.x, z: p.z, facing: p.aim, speed: sp, dashing: st.boost > 0 });
    this.chagy.place(st.x, st.z, st.heading);
    // the hoverbike's seat sits lower than the buggy's bucket seat (see Hoverbike/Buggy place());
    // animateRiding additionally sinks the hips down onto the seat itself
    this.chagy.root.position.y = v.kind === 'hoverbike' ? 0.23 : v.kind === 'crab' ? 1.2 : v.mesh instanceof Buggy ? v.mesh.seat.y + v.mesh.lift() - BUGGY_SEAT_DROP : 0.5;
    this.chagy.setDead(p.dead);
    const armed = this.arsenal.current !== null;
    this.chagy.setArmed(armed);
    // aim yaw relative to the vehicle's own heading, so the torso/arm swing is measured from
    // "straight ahead on the bike", not from world zero
    const aimYaw = wrapAngle(this.rideAim - st.heading);
    this.chagy.animateRiding(dt, st.speed, st.slip, st.boost > 0, v.kind === 'hoverbike' ? 'hoverbike' : 'buggy', armed ? aimYaw : 0, armed);
    // the weapon is parented to the hand bone (see mountWeaponHand) so it is carried by the
    // riding pose's aim swing automatically, same as on foot
    if (p.dead) this.exitVehicleAfterDeath();
  }

  /** The crab's twin gatlings: fire on the trigger, heat up, lock out when they overheat. */
  private updateCrabGuns(v: VehicleEnt, dt: number, trigger: boolean): void {
    const gun = (v.gun ??= new CrabGun());
    const def = CRAB_WEAPON;
    const wasLocked = gun.overheated;
    const shots = gun.update(dt, trigger);
    const mult = damageDealtMultiplier(this.debt.stage());
    for (const s of shots) {
      const m = muzzleWorld(def, s.muzzle, v.st.x, v.st.z, v.st.heading);
      const a = this.rideAim + (this.rng.next() - 0.5) * def.spread * 2;
      const mesh = this.acquireBullet(0xff7a3d, false, 0.9);
      const my = m.y + groundY(v.st.x, v.st.z);
      const cs = this.shotSlope(m.x, my, m.z, a, def.speed * def.life, !this.input.touchMode);
      mesh.position.set(m.x, my, m.z);
      mesh.rotation.order = 'YXZ';
      mesh.rotation.set(-Math.atan(cs), a, 0);
      this.bullets.push({
        mesh, x: m.x, y: my, vy: cs * def.speed, oy: my, z: m.z, vx: Math.sin(a) * def.speed, vz: Math.cos(a) * def.speed, life: def.life,
        dmg: def.damage * mult, pierce: 0, hit: new Set(), echo: false, hostile: false, debt: 0, r: 0.2,
      });
      this.fx.burst(m.x, m.y, m.z, 0xffb347, 2, 4, 0.12, 0.1);
      this.crabShots++;
      if (this.crabShots % 3 === 0) this.audio.shoot('pistol', false);
    }
    if (shots.length) {
      this.shakeAmt = Math.max(this.shakeAmt, 0.07);
      this.alerts.push({ x: v.st.x, z: v.st.z, r: 24 });
    }
    if (gun.overheated && !wasLocked) this.hud.toast('CRAB GUNS OVERHEATED', 1400);
    if (v.mesh instanceof CrabVehicle) v.mesh.setFiring(shots.length ? 1 : 0);
  }

  /**
   * Starts a swing from the saddle. The side is whichever side of the bike CHAGY is aiming at, and
   * the damage lands partway through the animation (when the arm whips through), not instantly.
   */
  private rideStrike(v: VehicleEnt): void {
    const p = this.p;
    p.meleeCd = MELEE_COOLDOWN;
    const side: 1 | -1 = wrapAngle(this.rideAim - v.st.heading) >= 0 ? 1 : -1;
    this.rideHitSide = side;
    this.rideHitIn = RIDE_STRIKE_TIME * 0.4;
    this.chagy.rideStrike(side);
    this.audio.melee();
    this.kickCamera(1.6, side * 0.012); // a small pull back as he winds up
  }

  /** The swing connects: damage everything in the arc, harder the faster the bike is moving. */
  private landRideStrike(v: VehicleEnt): void {
    const st = v.st;
    const side = this.rideHitSide;
    const speed01 = clamp(Math.hypot(st.vx, st.vz) / MAX_SPEED, 0, 1.4);
    const mult = damageDealtMultiplier(this.debt.stage()) * (1.15 + RIDE_STRIKE_SPEED_BONUS * speed01);
    const ox = st.x + Math.sin(this.rideAim) * 0.8;
    const oz = st.z + Math.cos(this.rideAim) * 0.8;
    this.fx.ring(ox, oz, 0xffd27a, RIDE_STRIKE_RANGE, 0.25);
    let landed = false;
    for (const e of this.enemies) {
      if (e.dead || e.spawning) continue;
      const dx = e.x - st.x;
      const dz = e.z - st.z;
      const d = Math.hypot(dx, dz);
      if (d > RIDE_STRIKE_RANGE + e.radius) continue;
      if (Math.abs(wrapAngle(Math.atan2(dx, dz) - this.rideAim)) > RIDE_STRIKE_HALF_ANGLE) continue;
      this.damageEnemy(e, MELEE_DAMAGE * mult, d > 0.01 ? dx / d : 0, d > 0.01 ? dz / d : 1, false, 2.4);
      this.fx.burst(e.x, 1.1, e.z, 0xffe0a0, 10, 7, 0.4, 0.18);
      landed = true;
    }
    this.shakeAmt = Math.max(this.shakeAmt, landed ? 0.25 : 0.08);
    if (landed) {
      this.hitstop = Math.max(this.hitstop, 0.06);
      this.kickCamera(-3.8, -side * 0.03); // punch in as it connects
    }
  }

  private exitVehicleAfterDeath(): void {
    if (this.driving) { this.driving.occupied = false; this.driving = null; }
    this.chagy.root.position.y = 0;
    this.chagy.root.rotation.x = 0;
    this.chagy.root.rotation.z = 0;
    this.audio.engine(false, 0, false);
  }

  private setStation(n: number): void {
    this.station = n;
    this.audio.setStation(n);
    this.radioT = 0;
    this.radioLine = 0;
    if (n > 0 || this.driving) this.hud.toast(STATION_NAMES[n], 1800);
  }

  /** Time-scrub: rewind broken glass near you, wipe hostile fire from the air, pay a little debt. */
  private scrub(): void {
    const p = this.p;
    if (this.scrubCd > 0) { this.hud.toast(`TIME SCRUB RECHARGING · ${Math.ceil(this.scrubCd)} S`, 1200); return; }
    this.scrubCd = 12;
    this.scrubT = 1.8;
    this.stats.scrubs++;
    this.audio.scrub();
    this.dimT = 0.45;
    this.glitchSpike = Math.max(this.glitchSpike, 0.5);
    this.fx.ring(p.x, p.z, 0x6ff7ff, 26, 0.9);
    this.fx.ring(p.x, p.z, 0xffffff, 15, 0.6);
    for (const b of this.bullets) if (b.hostile && Math.hypot(b.x - p.x, b.z - p.z) < 18) b.life = 0;
    this.hud.toast('TIME SCRUB · GLASS REMADE · FIRE ERASED', 2200);
    this.addDebt(8);
  }

  private objectiveText(): string {
    const p = this.p;
    const toLair = this.tier >= 3 && this.bossState !== 'down';
    const t = toLair ? LAIR : DOME;
    const dx = t.x - p.x;
    const dz = t.z - p.z;
    const d = Math.hypot(dx, dz);
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const ang = Math.atan2(dx, -dz);
    const dir = dirs[((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8];
    const base = `${toLair ? 'MARU' : 'MEND DOME'} · ${dir} · ${Math.round(d)} M`;
    return this.nearCage || this.freedCount > 0 ? `${base} · SQUIRRELS FREED ${this.freedCount}/4` : base;
  }

  // =====================================================================
  // presentation
  // =====================================================================

  private visuals(raw: number): void {
    const gr = this.gr;
    const p = this.p;
    const stage = this.debt.stage();
    const d01 = this.debt.normalized();
    this.displayDebt += (d01 - this.displayDebt) * damp(3, raw);
    const drv = this.driving;
    const spd = drv ? Math.hypot(drv.st.vx, drv.st.vz) : 0;
    const phase = phaseAt(this.dayClock);
    const night = nightness(phase);

    // camera: top-down, pulling out and leading the car when driving; tilting up for the gunship
    const title = this.phase === 'title';
    let zoomT = drv ? 1.28 + 0.5 * clamp(spd / MAX_SPEED, 0, 1.4) : 1;
    // combat framing: as hunters close in, the camera eases in and lowers so the fight fills the view
    let nearest = Infinity;
    if (!title && this.phase === 'playing') {
      const fx = drv ? drv.st.x : p.x;
      const fz = drv ? drv.st.z : p.z;
      for (const e of this.enemies) if (!e.dead && !e.spawning && e.mode === 'hunt') nearest = Math.min(nearest, Math.hypot(e.x - fx, e.z - fz));
    }
    this.engage += (combatEngage(nearest) - this.engage) * damp(3, raw);
    // riding is framed much tighter than walking (the default is pulled far back for speed), so a
    // fight from the saddle fills the screen instead of being a few pixels wide
    zoomT = lerp(zoomT, drv ? 0.68 : 0.9, this.engage * (drv ? 0.92 : 0.5));
    // high ground opens the view: the higher CHAGY stands over the land around him, the wider
    // the frame (a summit shows the valley), and the scope pulls out further still
    if (!title) {
      const hf = getTerrain();
      const g0 = groundY(p.x, p.z);
      let ring = 0;
      if (g0 > 1) for (let i = 0; i < 8; i++) ring += hf.heightAt(p.x + Math.sin(i * 0.785) * 16, p.z + Math.cos(i * 0.785) * 16) / 8;
      this.vista += (clamp((g0 - ring - 2) / 16, 0, 1) - this.vista) * damp(1.5, raw);
      this.scopeT += ((this.scoped ? 1 : 0) - this.scopeT) * damp(this.scoped ? 5 : 7, raw);
      zoomT *= 1 + this.vista * 0.38 + this.scopeT * 0.5;
      zoomT *= this.moments.camera().zoom;
    }
    // while riding, the camera leans toward where CHAGY is aiming so you can see what you shoot
    const aimLean = drv && this.arsenal.current !== null ? clamp(wrapAngle(this.rideAim - drv.st.heading) / (Math.PI / 2), -1, 1) : 0;
    // the waterfall shot: near the plunge pool the orbit swings round so the falls stand behind
    // CHAGY (core/camera/scenicFraming.ts). It only ever adds to the free orbit, capped and eased.
    {
      const fx = drv ? drv.st.x : p.x;
      const fz = drv ? drv.st.z : p.z;
      const feet = groundY(fx, fz) + (drv ? 0 : this.air.y);
      const mv = this.input.move();
      const step = this.scenic.update({
        x: fx, z: fz, y: feet, dt: raw, yaw: this.cam.yaw,
        off: title || this.reducedMotion || !this.scenicOn || !!this.debugCam || this.debugCloseup,
        hold: this.phase !== 'playing' || p.dead || this.scoped || spd > 8 || !!this.moments.active || this.gunshipT >= 0
          || Math.hypot(fx - DOME.x, fz - DOME.z) < DOME.r || (this.riftIn > 0.05 && this.riftAtCentre),
        moving: Math.hypot(mv.x, mv.z) > 0.05,
        clearAt: (yaw) => this.scenicClear(fx, feet + 1.2, fz, yaw),
      });
      if (step !== 0) this.cam.orbit += step;
    }
    this.cam.update(raw, aimLean, zoomT, this.reducedMotion || title);
    this.camZoom = this.cam.zoom;
    const cineT = this.gunshipT >= 0 ? Math.sin(Math.min(1, this.gunshipT) * Math.PI) : 0;
    this.cine += (cineT - this.cine) * damp(2.5, raw);
    let tx = p.x;
    let tz = p.z;
    if (!title && this.phase !== 'ended') {
      // lead toward the aim; scoped, the view slides most of the way down the line of fire
      const lead = lerp(0.12, 0.55, this.scopeT);
      const leadMax = lerp(2.5, 26, this.scopeT);
      tx += clamp((this.aimPoint.x - p.x) * lead, -leadMax, leadMax) + this.kickX;
      tz += clamp((this.aimPoint.z - p.z) * lead, -leadMax, leadMax) + this.kickZ;
      if (drv) { tx += drv.st.vx * 0.32; tz += drv.st.vz * 0.32; }
    }
    // a long shot slides the view toward the target as it falls
    const ask = this.moments.camera();
    const mo = this.moments.active;
    if (mo && ask.punch > 0) { tx += (mo.x - tx) * ask.punch; tz += (mo.z - tz) * ask.punch; }
    this.camTarget.x += (tx - this.camTarget.x) * damp(drv ? 4 : 5, raw);
    this.camTarget.z += (tz - this.camTarget.z) * damp(drv ? 4 : 5, raw);
    const lb = this.moments.letterbox();
    if (this.letterboxEl) this.letterboxEl.style.setProperty('--lb', lb.toFixed(3));
    document.body.classList.toggle('diving', mo?.kind === 'dive' && !this.reducedMotion);
    const shake = this.reducedMotion ? 0 : this.shakeAmt * 0.45 + (stage >= 3 ? 0.04 : 0);
    const orbit = orbitOffset(title ? 0 : this.cam.yaw + ask.orbit, CAMERA_BASE.oz * this.camZoom * lerp(1, 0.85, this.cine));
    let ox = orbit.x;
    let oz = orbit.z;
    let oy = CAMERA_BASE.oy * this.camZoom * lerp(1, 0.68, this.cine) * lerp(1, drv ? 0.78 : 0.85, this.engage * (drv ? 1 : 0.4));
    if (title) {
      // wide enough to hold the cage, the squirrel's rescue, and the scrap against the
      // scrappers in frame together, since the vignette now moves across ~9 m instead of
      // CHAGY idling in place
      const a = this.clock * 0.1;
      ox = Math.sin(a) * 3 + 1.2;
      oz = 11.5;
      oy = 4.6;
      this.camTarget.set(TITLE.x - 0.5, 0, TITLE.z);
      if (this.studioOn) {
        const cu = orbitOffset(this.studioYaw, 5.2);
        ox = cu.x; oz = cu.z; oy = 2.0;
        this.camTarget.set(TITLE.x - 0.6, 0, TITLE.z);
      }
    }
    if (this.debugCloseup && !title) {
      const cu = orbitOffset(this.debugCloseupYaw + this.cam.yaw, 6.45);
      ox = cu.x; oy = 2.4; oz = cu.z;
    }
    // ride up the mountains with the player: the ground under the focus, eased so walking over
    // rubble does not bob the view, and never letting the lens dip under the slope behind
    // (the ground under CHAGY, not under the lead point, so aiming down a slope looks down on it)
    const gFocus = title ? 0 : drv ? groundY(drv.st.x, drv.st.z) : groundY(p.x, p.z);
    this.camGround += (gFocus - this.camGround) * damp(Math.abs(gFocus - this.camGround) > 6 ? 9 : 4, raw);
    const gCam = groundY(this.camTarget.x + ox, this.camTarget.z + oz);
    // where the lens would like to be, then the boom from CHAGY's chest to it: it cranes up over
    // buildings, landmarks and cliffs, and shortens to just short of what it cannot clear, so
    // the lens is never inside anything (core/camera/cameraCollision.ts). Yaw is untouched.
    let lx = this.camTarget.x + ox;
    let ly = this.camGround + oy + Math.max(0, gCam + 1.5 - (this.camGround + oy));
    let lz = this.camTarget.z + oz;
    const chestX = drv ? drv.st.x : p.x;
    const chestZ = drv ? drv.st.z : p.z;
    const chestY = groundY(chestX, chestZ) + (drv ? 0 : this.air.y) + 1.2;
    if (!title && !this.debugCam && !this.debugCloseup) {
      const b = this.boom.update(this.cameraWorld, chestX, chestY, chestZ, lx, ly, lz, raw);
      lx = b.x; ly = b.y; lz = b.z;
    } else this.boom.reset();
    gr.camera.position.set(
      lx + (Math.random() - 0.5) * shake,
      ly + (Math.random() - 0.5) * shake * 0.6,
      lz + (Math.random() - 0.5) * shake,
    );
    // the look point sits a little beyond the target, away from the lens; it turns with the orbit
    const ahead = (title || this.debugCloseup ? 0 : 0.5) + this.cine * 6;
    const lookYaw = title ? 0 : this.cam.yaw + ask.orbit;
    gr.camera.lookAt(
      this.camTarget.x - Math.sin(lookYaw) * ahead,
      (title ? 1.2 : this.debugCloseup ? 1.0 : 0.5) + this.cine * 8 + this.camGround,
      this.camTarget.z - Math.cos(lookYaw) * ahead,
    );
    // a touch of roll: the camera banks into a hard turn and carries any hit impulse
    const bank = drv && !this.reducedMotion ? clamp(-drv.st.slip * 0.006, -0.05, 0.05) : 0;
    if (bank + this.cam.roll !== 0) gr.camera.rotateZ(bank + this.cam.roll);
    if (this.debugCam) { const c = this.debugCam; gr.camera.position.set(c[0], c[1], c[2]); gr.camera.lookAt(c[3], c[4], c[5]); }
    gr.camera.updateMatrixWorld();

    // world
    const kd = Math.exp(-9 * raw);
    this.kickX *= kd;
    this.kickZ *= kd;
    // one sun from the day clock: key light, shadows, the disc, sky glow, glass, trees, water
    this.stage.setSun(sunState(phase));
    // the rifts' rims sit in the same light: the stage's sun colour and grade
    setRiftEnv(this.stage.live.sun, this.stage.gradeTint, this.reducedMotion);
    this.stage.follow(p.x, p.z, groundY(p.x, p.z));
    this.updateBlobShadows();
    const env = this.env;
    env.night = night;
    env.wet = this.weather.wet;
    env.rain = this.weather.rain;
    env.dust = this.weather.dust;
    env.reducedMotion = this.reducedMotion; env.reducedFlash = this.flashReduced;
    env.alarm = this.enemies.some((e) => e.kind === 'maru' && !e.dead) ? 1 : Math.max(0, 1 - Math.hypot(p.x - LAIR.x, p.z - LAIR.z) / 70) * 0.5;
    this.stage.update(raw, this.clock, this.displayDebt, stage, this.inst, this.domeUses, this.collectPushers(), env);
    this.landmarks.update(this.gr.camera);
    this.skyEnv.update(raw, this.stage.live.horizon, this.stage.live.zenith, this.stage.live.sun, this.stage.sunState.disc);
    env.winter = regionWeights(p.x, p.z).winter;
    env.snow = this.weather.snow;
    env.storm = this.storm.intensity;
    env.settled = this.weather.settled;
    env.flash = this.stormFx.flash;
    this.stormFx.reducedFlash = this.flashReduced;
    this.weatherFx.update(this.clock, this.camTarget.x, this.camTarget.z, env.rain, env.dust, env.snow, 2 + this.storm.intensity * 6, window.innerHeight * this.gr.renderer.getPixelRatio());
    this.crowd.setLook(this.stage.live.hemiSky, this.stage.live.hemiGround, this.stage.live.fog, 0.0105 + env.dust * 0.016, night);
    this.crowd.sync(this.peds, this.camTarget.x, this.camTarget.z);
    if (drv) {
      const st = drv.st;
      drv.mesh.place(st.x, st.z, st.heading, st.speed, st.slip, this.clock, true);
      this.tiltToTerrain(drv.mesh.group, st.heading, raw);
      // the rider leans with the machine
      this.chagy.root.rotation.order = 'YXZ';
      this.chagy.root.rotation.x = drv.mesh.group.rotation.x;
      this.chagy.root.rotation.z = drv.mesh.group.rotation.z;
    }
    // one shared headlight rides on whichever buggy is being driven
    this.headlight.intensity += ((drv && night > 0.15 ? 16 : 0) - this.headlight.intensity) * damp(8, raw);
    if (drv) this.headlight.position.set(drv.st.x + Math.sin(drv.st.heading) * 3.4, 1.4, drv.st.z + Math.cos(drv.st.heading) * 3.4);
    // the muzzle flash is a real light pulse
    this.muzzleT = Math.max(0, this.muzzleT - raw * 13);
    this.muzzle.intensity = this.muzzleT * 26;
    if (this.muzzleAtOk && this.muzzleT > 0) this.muzzle.position.set(this.muzzleAt.x, 1.3, this.muzzleAt.z);
    else this.muzzle.position.set(p.x + Math.sin(p.aim) * 1.2, 1.3, p.z + Math.cos(p.aim) * 1.2);
    this.feedLights(raw);
    gr.setBloom(0.38 + this.displayDebt * 0.45 + this.backlashFx * 1.2 + this.stage.pulseAmount * 0.5 + night * 0.15);
    const glitch = [0, 0.02, 0.1, 0.26][stage] + this.glitchSpike * 0.7 + (Math.random() < 0.004 * stage ? 0.5 : 0);
    this.dilateFx += ((this.powers.isActive('dilation') ? 1 : 0) - this.dilateFx) * damp(5, raw);
    this.pushHaunt(Math.min(glitch, 0.9));
    this.shieldFx.update(raw, this.clock, p.x, p.z, this.shield > 0 && this.phase !== 'title', this.shield / SHIELD_HP);
    // the camera widens with speed and tightens when time slows
    const fovTarget = 50 + this.moments.camera().fov + (this.powers.isActive('slipstream') ? 5 : 0) + (p.dashT > 0 ? 3 : 0) + (drv ? 7 * clamp(spd / MAX_SPEED, 0, 1.4) : 0) - this.dilateFx * 3 + this.cam.fov;
    if (Math.abs(gr.camera.fov - fovTarget) > 0.02) {
      gr.camera.fov += (fovTarget - gr.camera.fov) * damp(7, raw);
      gr.camera.updateProjectionMatrix();
    }

    // hud
    if (this.phase === 'playing' || this.phase === 'paused') {
      const boss = this.enemies.find((e) => e.kind === 'maru' && !e.dead);
      const w = this.arsenal.current;
      this.radioT += raw;
      if (this.station === 3 && this.radioT > 11) { this.radioT = 0; this.radioLine = (this.radioLine + 1) % RADIO_LORE.length; }
      const near = this.enemies.filter((e) => Math.hypot(e.x - p.x, e.z - p.z) < 45).length;
      // Unbinding (G) and vehicle entry (E) are independent keys now, so both prompts can show
      // at once if a cage and a buggy both happen to be in range.
      const prompt = !this.input.touchMode
        ? [
            this.nearCage ? 'HOLD G · UNBIND RIFT CAGE' : null,
            this.nearPako ? 'HOLD G · THAW PAKO' : null,
            !drv && this.nearVehicle ? 'E · DRIVE BUGGY' : null,
          ].filter(Boolean).join('   ') || null
        : null;
      const squadChips: SquadChip[] = this.squad.getRoster()
        .filter((m) => m.active || m.companion.getState() === 'REBOOT')
        .map((m) => ({
          id: m.rosterId,
          label: ALLIES[m.variantId].label,
          hp01: m.companion.getHealth() / ALLIES[m.variantId].maxHealth,
          state: m.companion.getState(),
          rebootLeft: Math.ceil(m.companion.getRebootRemaining()),
          color: ALLIES[m.variantId].cyberLevel > 0 || m.variantId === 'pako' ? ALLIES[m.variantId].glow : '#b24ae0',
          note: this.pakoNote(m.rosterId),
        }));
      this.hud.update({
        hp: p.hp, maxHp: PLAYER_MAX_HP, dash01: 1 - clamp(p.dashCd / this.dashCdMax, 0, 1),
        lev01: this.air.energy, levitating: this.air.levitating,
        powers: this.powerChips(), flow: this.flow.count >= 2 ? { count: this.flow.count, frac: this.flow.fraction(), mult: this.flow.multiplier() } : null,
        region: REGION_NAMES[this.region], clock: clockLabel(phase), tier: this.tier, hostiles: near, score: this.stats.score,
        objective: this.objectiveText(), mission: this.missions.current ? missionLine(this.missions.current) : null,
        prompt, driving: drv ? { speed: spd, boost01: 0 } : null,
        radio: drv && this.station > 0 ? (this.station === 3 ? RADIO_LORE[this.radioLine] : STATION_NAMES[this.station]) : null,
        mult: scoreMultiplier(stage), best: Math.max(this.best, this.stats.score), debt: this.debt.value, stage,
        weapon: w, ammo01: w ? this.arsenal.ammo / WEAPONS[w].maxAmmo : 0, wavesCleared: this.wavesCleared,
        boss: boss ? { name: ENEMY_NAMES.maru, hp01: boss.hp / boss.maxHp } : null,
        squad: squadChips.length ? squadChips : null, freed: this.freedCount,
      });
      this.minimap.draw({
        px: p.x, pz: p.z, heading: p.aim,
        enemies: this.enemies.filter((e) => !e.dead && Math.hypot(e.x - p.x, e.z - p.z) < 70).map((e) => ({ x: e.x, z: e.z, boss: e.kind === 'maru' })),
        vehicles: this.vehicles.filter((v) => !v.occupied).map((v) => ({ x: v.st.x, z: v.st.z })),
        caches: this.caches.filter((c) => c.respawn <= 0 && Math.hypot(c.x - p.x, c.z - p.z) < 60).map((c) => ({ x: c.x, z: c.z, rarity: c.rarity })),
        bossAlive: !!boss, night,
        cages: [
          ...this.cages.filter((c) => c.cage.snapshot().state !== 'FREED').map((c) => ({ x: c.x, z: c.z })),
          ...(this.pako && this.pako.thawT === null ? [{ x: this.pako.x, z: this.pako.z }] : []),
        ],
        squad: this.squad.getActiveFollowers().map((m) => m.companion.getPosition()),
      });
      this.hud.setHurt(this.hurtFx * 0.9 + (p.hp < 30 ? 0.25 + 0.15 * Math.sin(this.clock * 7) : 0));
      this.hud.setBacklash(this.backlashFx);
      const empty = !this.arsenal.current;
      this.crosshair.classList.toggle('empty', empty);
      this.touch.update({
        weapon: w, ammo01: w ? this.arsenal.ammo / WEAPONS[w].maxAmmo : 0, wavesCleared: this.wavesCleared,
        dash01: 1 - clamp(p.dashCd / this.dashCdMax, 0, 1),
        act: drv ? 'EXIT' : this.nearVehicle ? 'DRIVE' : null,
        unbind: !drv && (!!this.nearCage || this.nearPako),
        driving: !!drv,
        hop01: 1 - clamp(p.hopCd / BOOST_HOP_COOLDOWN, 0, 1),
        lev01: this.air.energy,
        airborne: !this.air.grounded,
        visor01: p.visorCharging ? p.visorCharge : 1 - clamp(p.visorCd / VISOR_COOLDOWN, 0, 1),
        visorCharging: p.visorCharging,
      });
      this.audio.update(stage, p.hp < 30);
      this.audio.engine(!!drv && this.phase === 'playing' && !p.dead, clamp(spd / 26, 0, 1), !!drv && drv.st.boost > 0);
      this.audio.weather(this.phase === 'playing' ? env.rain : 0, this.phase === 'playing' ? env.dust : 0);
      // the falls' roar from where the camera stands, and CHAGY wading through the pool or stream
      const live = this.phase === 'playing' && !p.dead;
      const wade = this.stage.water.wade(p.x, groundY(p.x, p.z) + this.air.y, p.z, raw, (k) => this.audio.splash(k));
      const cam = this.gr.camera;
      this.tmpV.setFromMatrixColumn(cam.matrixWorld, 0);
      const L = this.listener;
      L.x = cam.position.x; L.y = cam.position.y; L.z = cam.position.z; L.rightX = this.tmpV.x; L.rightZ = this.tmpV.z;
      const mix = fallsMix(L, this.stage.water.impact, this.fallsMixOut);
      // the roar swells and opens up as the waterfall shot turns to face the falls
      const sw = this.scenic.settle;
      this.audio.water(live ? Math.min(1, mix.gain * (1 + 0.3 * sw)) : 0, mix.pan, Math.min(FALLS_AUDIO.nearHz, mix.lowpass * (1 + 0.5 * sw)), live ? wade.speed : 0);
    } else {
      if (this.phase === 'title') this.audio.update(0, false);
      // the roar and the wading fade out on every other screen too (game over, the ending)
      this.audio.water(0, 0, FALLS_AUDIO.farHz, 0);
    }
    this.crosshair.style.transform = `translate(${this.input.mouseX}px, ${this.input.mouseY}px)`;
    // the red ring traces the shot: every third frame is plenty for a cursor hint
    if (this.phase !== 'playing' || this.input.touchMode) this.aimBlocked = false;
    else if (++this.aimBlockedTick % 3 === 0) this.aimBlocked = this.shotBlocked();
    this.crosshair.classList.toggle('blocked', this.aimBlocked);
    this.crosshair.style.left = '0';
    this.crosshair.style.top = '0';
  }

  /** Everything that moves through the grass parts it. */
  private collectPushers(): Pusher[] {
    const p = this.p;
    const out: Pusher[] = [{ x: p.x, z: p.z, r: this.driving ? 3.4 : p.dashT > 0 ? 3.4 : 2.0, s: 1 }];
    if (this.echoAlpha > 0.3) {
      const pose = this.replay.readDelayed(ECHO_DELAY);
      if (pose) out.push({ x: pose.x, z: pose.z, r: 2.0, s: 0.8 });
    }
    const slots = MAX_PUSH - out.length;
    if (slots > 0 && this.enemies.length) {
      const near = this.enemies
        .filter((e) => !e.dead)
        .map((e) => ({ e, d: Math.hypot(e.x - p.x, e.z - p.z) }))
        .sort((a, b) => a.d - b.d)
        .slice(0, slots);
      for (const { e } of near) out.push({ x: e.x, z: e.z, r: e.radius + 1.2, s: 0.8 });
    }
    return out;
  }

  /** Whether a lens at `yaw` (current zoom, no crane) would see CHAGY's chest past every big blocker. */
  private scenicClear(fx: number, fy: number, fz: number, yaw: number): boolean {
    const o = orbitOffset(yaw, CAMERA_BASE.oz * this.camZoom);
    const vx = o.x;
    const vy = this.camGround + CAMERA_BASE.oy * this.camZoom - fy;
    const vz = o.z;
    const len = Math.hypot(vx, vy, vz);
    if (!(len > 0.1)) return true;
    return clearDistance(this.cameraWorld, fx, fy, fz, vx / len, vy / len, vz / len, len) >= len * CAMERA_COLLISION.goodShare;
  }

  /** Feed the post pass: chapter grade, sun position for god rays, rift distortion, dims and flashes. */
  private pushHaunt(glitch: number): void {
    const gr = this.gr;
    const cam = gr.camera;
    const hp = this.hauntParams;
    hp.time = this.clock;
    hp.debt = this.displayDebt;
    hp.glitch = glitch;
    hp.backlash = this.backlashFx;
    hp.hurt = this.hurtFx * 0.8;
    hp.dilate = this.dilateFx;
    hp.tint.copy(this.stage.gradeTint);
    hp.sat = this.stage.gradeSat;
    hp.dim = this.dimT > 0 ? Math.sin(Math.PI * (1 - this.dimT / 0.45)) : 0;
    hp.pulse = this.stage.pulseAmount;
    hp.aspect = window.innerWidth / Math.max(1, window.innerHeight);
    hp.riftDesat = this.riftIn;
    this.audio.setRift(this.riftIn);
    hp.sunColor.copy(this.stage.live.sun);
    hp.god = gr.quality === 'high' ? 1 : 0;
    this.tmpV.copy(this.stage.sunWorld).project(cam);
    hp.sunVisible = this.tmpV.z < 1 && Math.abs(this.tmpV.x) < 1.7 && Math.abs(this.tmpV.y) < 1.7;
    hp.sunUv.set(this.tmpV.x * 0.5 + 0.5, this.tmpV.y * 0.5 + 0.5);
    gr.haunt.set(hp);
    // time rifts: turn each one into a screen-space ellipse for the distortion pass (and note
    // whether one covers the middle of the screen, where a camera swing would smear it)
    this.riftAtCentre = false;
    // The ellipse's size comes from the camera's own right and up axes, so it stays round and
    // the right size however the camera is turned or tilted; it fades out as it leaves the screen
    // or comes close to the lens instead of popping off.
    HAUNT_RIGHT.setFromMatrixColumn(cam.matrixWorld, 0);
    HAUNT_UP.setFromMatrixColumn(cam.matrixWorld, 1);
    cam.getWorldDirection(HAUNT_FWD);
    for (let i = 0; i < MAX_RIFT_FX; i++) {
      const r = this.rifts[i];
      if (!r || r.strength < 0.02) { gr.haunt.setRift(i, 0.5, 0.5, 0.01, 0.01, 0); continue; }
      const R = r.r * 1.15;
      HAUNT_C.set(r.x, r.y + 1.0, r.z);
      const dist = HAUNT_C.distanceTo(cam.position);
      const ahead = this.tmpV.copy(HAUNT_C).sub(cam.position).dot(HAUNT_FWD);
      const nearFade = clamp((dist - 1.5) / 4.5, 0, 1) * clamp((ahead - 0.6) / 2, 0, 1);
      if (nearFade <= 0) { gr.haunt.setRift(i, 0.5, 0.5, 0.01, 0.01, 0); continue; }
      this.tmpV.copy(HAUNT_C).project(cam);
      const nx = this.tmpV.x;
      const ny = this.tmpV.y;
      this.tmpV.copy(HAUNT_C).addScaledVector(HAUNT_RIGHT, R).project(cam);
      const rxN = Math.hypot(this.tmpV.x - nx, this.tmpV.y - ny);
      this.tmpV.copy(HAUNT_C).addScaledVector(HAUNT_UP, R).project(cam);
      const ryN = Math.hypot(this.tmpV.x - nx, this.tmpV.y - ny);
      const out = Math.max(Math.abs(nx) - 1 - rxN, Math.abs(ny) - 1 - ryN);
      // 1 while any of it is on screen, easing to 0 over half a screen beyond the edge
      const s = r.strength * nearFade * (1 - clamp(out / 0.5, 0, 1));
      const cx = nx * 0.5 + 0.5;
      const cy = ny * 0.5 + 0.5;
      const rx = rxN * 0.5;
      const ry = ryN * 0.5;
      gr.haunt.setRift(i, cx, cy, rx, ry, s);
      if (s > 0.05 && Math.hypot(cx - 0.5, (cy - 0.5) / hp.aspect) < rx + 0.12) this.riftAtCentre = true;
    }
    // heat haze over grass fires, in the same pass
    this.stage.fire.haze.push(cam, gr.haunt, hp.aspect);
  }

  // =====================================================================
  // the world answers back: glass, rifts, the Dome, pizza
  // =====================================================================

  private rebuildWalls(): void {
    this.grid.dynamic.length = 0;
    for (const sp of this.stage.spires) if (sp.solid) this.grid.dynamic.push({ x: sp.x, z: sp.z, r: SPIRE_RADIUS + 0.05 });
  }

  /** A glass spire bursts: shards fly, nearby enemies are cut, and it will slowly mend itself. */
  private shatterSpire(sp: GlassSpire, hx: number, hz: number, dx: number, dz: number): void {
    if (!sp.shatter(hx, hz, dx, dz)) return;
    this.rebuildWalls();
    this.stats.shattered++;
    this.audio.glassBreak();
    for (const c of [0x6ff7ff, 0xff4da6, 0xffd27a]) this.fx.burst(sp.x, 3.5, sp.z, c, 26, 10, 0.9, 0.24);
    this.fx.ring(sp.x, sp.z, 0xffd27a, 7, 0.6);
    this.shakeAmt = Math.max(this.shakeAmt, 0.55);
    this.hitstop = Math.max(this.hitstop, 0.06);
    this.glitchSpike = Math.max(this.glitchSpike, 0.3);
    const dmg = 30 * damageDealtMultiplier(this.debt.stage());
    for (const e of [...this.enemies]) {
      if (e.dead || e.spawning) continue;
      const d = Math.hypot(e.x - sp.x, e.z - sp.z);
      if (d > 6.5) continue;
      this.damageEnemy(e, dmg * (1 - d / 9), (e.x - sp.x) / (d || 1), (e.z - sp.z) / (d || 1), false, 1.3);
    }
  }

  private updateSpires(dt: number): void {
    const p = this.p;
    for (const sp of this.stage.spires) {
      const far = Math.hypot(sp.x - p.x, sp.z - p.z) > 80;
      if (far && sp.solid) continue;
      const near = this.scrubT > 0 && Math.hypot(sp.x - p.x, sp.z - p.z) < 55;
      const ev = sp.update(dt, near ? 7 : 1);
      const ddx = Math.abs(sp.x - p.x);
      const ddz = sp.z - p.z;
      sp.setOccluding(ddx < 2.6 && ddz > -0.5 && ddz < 9 * this.camZoom, dt);
      if (ev === 'reassembling') this.audio.glassChime();
      if (ev === 'restored') {
        this.rebuildWalls();
        this.fx.ring(sp.x, sp.z, 0xffd27a, 4, 0.6);
        this.fx.burst(sp.x, 3, sp.z, 0xffd27a, 24, 6, 0.8, 0.22);
      }
    }
  }

  private closeRifts(): void {
    for (const r of this.rifts) r.close();
  }

  /**
   * Opens a rift: on a seeded flat spot in the ring round CHAGY (core/rift/placement.ts), or at
   * (x, z) when given (debug). `force` skips the site rules there (debug only). Null when no spot.
   */
  private spawnRift(at?: { x: number; z: number }, force = false): RiftVisual | null {
    const p = this.p;
    const R = RIFT_PLACE.radius;
    const others = this.rifts.filter((o) => !o.isClosing);
    const spot = at
      ? riftSite(this.riftWorld, at.x, at.z, R, groundY(at.x, at.z)) ?? (force ? { x: at.x, y: groundY(at.x, at.z), z: at.z, nx: 0, ny: 1, nz: 0 } : null)
      : pickRiftSpot(this.riftWorld, () => this.rng.next(), p.x, p.z, others);
    if (!spot) return null;
    const rift = new RiftVisual(spot, R, this.rng.next() * 100);
    rift.group.userData.noGround = true; // placed at its own height already
    rift.reducedFlash = this.flashReduced;
    this.rifts.push(rift);
    this.gr.scene.add(rift.group);
    this.audio.riftOpen();
    // a ring of light as it tears open; on high a slower ripple runs out across the ground
    this.fx.ring(spot.x, spot.z, 0x9fe8ff, R * 1.3, 0.5, spot.y - groundY(spot.x, spot.z) + 0.08);
    if (QUALITY_TIERS[this.gr.quality].rift.ripple && !this.reducedMotion) this.fx.ring(spot.x, spot.z, 0xc88cff, R * 3.2, 1.1);
    return rift;
  }

  /** Rifts gather on the coast and wherever the world is fraying; stepping in slows everything but you. */
  private updateRifts(dt: number): void {
    const p = this.p;
    const tier = QUALITY_TIERS[this.gr.quality].rift;
    const want = this.region === 'dome' ? 0 : this.region === 'coast' ? 2 : (this.inst > 0.35 ? 1 : 0) + (this.tier >= 3 && this.region === 'city' ? 1 : 0);
    this.riftT -= dt;
    if (!this.ending && this.riftT <= 0) {
      this.riftT = 4;
      if (this.rifts.filter((r) => !r.isClosing).length < want) this.spawnRift();
    }
    for (const r of this.rifts) if (!r.isClosing && (Math.hypot(r.x - p.x, r.z - p.z) > 58 || (want === 0 && this.region === 'dome'))) r.close();
    for (const r of this.rifts) {
      r.reducedFlash = this.flashReduced;
      r.update(dt, this.clock);
      // fully open: arcs jump across the rim (medium and high)
      if (r.justOpened && tier.debris) {
        for (let k = 0; k < 3; k++) {
          const a = this.rng.next() * Math.PI * 2;
          const b = a + 1.6 + this.rng.next() * 2;
          this.fx.beam(r.x + Math.cos(a) * r.r, r.z + Math.sin(a) * r.r, r.x + Math.cos(b) * r.r * 0.9, r.z + Math.sin(b) * r.r * 0.9, k ? 0x7fe6ff : 0xc88cff, 0.05, 0.22, 0.35);
        }
      }
      // closing: it implodes, and the air rushes in
      if (r.isClosing && !this.riftsCollapsed.has(r)) {
        this.riftsCollapsed.add(r);
        this.audio.riftCollapse();
        this.fx.burst(r.x, 0.6, r.z, 0xdff8ff, tier.debris ? 22 : 10, 4, 0.4, 0.16, 0, 0.2);
        this.fx.ring(r.x, r.z, 0x9fe8ff, r.r * 0.6, 0.3);
      }
    }
    this.rifts = this.rifts.filter((r) => {
      if (!r.done) return true;
      this.gr.scene.remove(r.group);
      r.dispose();
      this.riftsCollapsed.delete(r);
      return false;
    });
    this.riftZones = this.rifts.filter((r) => !r.isClosing && r.strength > 0.5).map((r) => ({ x: r.x, z: r.z, r: r.r }));
    const inside = !this.p.dead && insideAny(this.p.x, this.p.z, this.riftZones);
    this.riftIn += ((inside ? 1 : 0) - this.riftIn) * damp(6, dt);
    // debris drifting up out of each open rift (thinner on low)
    for (const r of this.rifts) {
      if (r.isClosing || !this.rng.chance(tier.debris ? 0.7 : 0.25)) continue;
      const a = this.rng.next() * Math.PI * 2;
      const rad = r.r * (0.35 + this.rng.next() * 0.65);
      const lift = r.y - groundY(r.x, r.z);
      this.fx.mote(r.x + Math.cos(a) * rad, lift + 0.2 + this.rng.next() * 2.2, r.z + Math.sin(a) * rad, this.rng.chance(0.5) ? 0x7fe6ff : 0xc88cff, 0.14, 1.1);
    }
    // the nearest open rift: its hum (fading with distance, panned) and the shared light
    let near: RiftVisual | null = null;
    let nd = Infinity;
    for (const r of this.rifts) {
      const d = Math.hypot(r.x - p.x, r.z - p.z);
      if (d < nd && r.strength > 0.02) { nd = d; near = r; }
    }
    const fall = near ? near.strength * Math.pow(clamp(1 - Math.max(0, nd - near.r) / 26, 0, 1), 2) : 0;
    const cam = this.gr.camera;
    this.tmpV.setFromMatrixColumn(cam.matrixWorld, 0);
    const pan = near ? clamp(((near.x - cam.position.x) * this.tmpV.x + (near.z - cam.position.z) * this.tmpV.z) / Math.max(4, nd), -0.8, 0.8) : 0;
    this.audio.riftHum(this.phase === 'playing' ? fall : 0, pan);
    if (near && tier.light) {
      this.riftLight.position.set(near.x, near.y + 1.2, near.z);
      this.riftLight.intensity = 2.4 * near.strength * (0.85 + 0.15 * Math.sin(this.clock * 3.1 + near.x)) * (this.flashReduced ? 0.8 : 1);
    } else this.riftLight.intensity = 0;
  }

  /** The Mend Dome breathes: a shockwave across the city, rifts calm, the sky brightens. */
  private mendDome(): void {
    this.domeUses++;
    this.stage.pulse();
    this.audio.domePulse();
    this.closeRifts();
    this.fx.ring(DOME.x, DOME.z, 0xffd27a, 40, 1.6);
    this.fx.ring(this.p.x, this.p.z, 0xffd27a, 14, 0.8);
    this.shakeAmt = Math.max(this.shakeAmt, 0.3);
  }

  // ---- hidden pizza (Pizzarophuges easter eggs) ----

  private placePizzas(): void {
    for (const pz of this.pizzas) this.gr.scene.remove(pz.obj);
    this.pizzas = [];
    this.pizzaFound = 0;
    const spots = [...this.layout.pizzas];
    for (let i = spots.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng.next() * (i + 1));
      [spots[i], spots[j]] = [spots[j], spots[i]];
    }
    for (const s of spots.slice(0, PIZZAS_PER_RUN)) {
      const obj = buildPizzaSlice();
      obj.position.set(s.x, 0.45, s.z);
      this.gr.scene.add(obj);
      this.pizzas.push({ obj, x: s.x, z: s.z, got: false });
    }
  }

  private updatePizzas(dt: number): void {
    const p = this.p;
    for (const pz of this.pizzas) {
      if (pz.got) continue;
      const inner = pz.obj.userData.inner as THREE.Object3D;
      inner.rotation.z += dt * 1.6;
      pz.obj.position.y = 0.45 + Math.sin(this.clock * 2.4 + pz.x) * 0.12;
      if (this.rng.chance(dt * 2.5)) this.fx.mote(pz.x + (this.rng.next() - 0.5) * 0.8, 0.4 + this.rng.next() * 0.8, pz.z + (this.rng.next() - 0.5) * 0.8, 0xffd27a, 0.1, 1.0);
      if (!p.dead && Math.hypot(p.x - pz.x, p.z - pz.z) < 1.4) {
        pz.got = true;
        this.gr.scene.remove(pz.obj);
        this.pizzaFound++;
        this.stats.pizzas = this.pizzaFound;
        this.stats.score += 500;
        this.audio.pizza();
        this.fx.ring(pz.x, pz.z, 0xffd27a, 3, 0.5);
        this.fx.burst(pz.x, 0.8, pz.z, 0xffc83d, 26, 7, 0.7, 0.2);
        this.hud.toast(`PIZZA SLICE ${this.pizzaFound}/${PIZZAS_PER_RUN} · +500`, 2200);
        if (this.pizzaFound === PIZZAS_PER_RUN) {
          p.hp = PLAYER_MAX_HP;
          this.stats.score += 2000;
          this.hud.showBanner('PIZZAROPHUGES FEAST', 'Every slice found. Full health, +2000', false, 2600);
          this.earnPower('FEAST');
        }
      }
    }
  }

  private powerChips(): PowerChip[] {
    return this.powers.active().map((id) => {
      const def = POWERUPS[id];
      return {
        id,
        name: def.name,
        letter: def.letter,
        color: `#${def.color.toString(16).padStart(6, '0')}`,
        frac: this.powers.fraction(id),
        note: id === 'aegis' ? String(Math.ceil(this.shield)) : undefined,
      };
    });
  }

  /** Exposed for automated checks when the page is opened with ?debug. */
  /** The hooks the ad placements need (ui/ads/AdsController.ts). */
  adHooks(): AdHooks {
    return {
      phase: () => this.phase,
      revive: (hpFraction, invulnSec) => this.reviveRun(hpFraction, invulnSec),
      suspendAudio: () => this.audio.suspend(),
      resumeAudio: () => this.audio.unlock(),
      bonusOffered: () => this.economy.bonusOffered(),
    };
  }

  /**
   * The hooks Kick Streamer Mode needs (ui/kick/StreamerController.ts). Every effect acts only
   * mid-run, never in a Daily Challenge, and reports false when it could not happen.
   */
  /** The economy's server ledger (P8 E2), on our website and in the Android app. */
  startLedger(opt: { base: string; platform: 'web' | 'android' }): Promise<boolean> {
    return this.economy.startLedger(opt);
  }

  /** RIFT ORACLE: keep the next days' on-chain draws, then refresh the Daily card if anything changed. */
  async startRiftOracle(opt: { base: string; platform: 'web' | 'android' }): Promise<void> {
    if (!this.social.enabled) return;
    const { refreshRift } = await import('./social/riftOracle');
    if (await refreshRift(opt)) this.social.refreshTitle();
  }

  streamHooks(): StreamHooks {
    const midRun = (): boolean => this.phase === 'playing' && !this.ending && !this.p.dead && !this.social.daily;
    return {
      phase: () => this.phase,
      daily: () => !!this.social.daily,
      state: () => ({
        score: this.stats.score,
        tier: this.tier,
        region: REGION_NAMES[this.region],
        kills: this.stats.kills,
        hp: this.p.hp,
        seconds: Math.max(0, Math.floor(this.time - this.stats.started)),
      }),
      heal: (amount) => {
        const p = this.p;
        if (!midRun() || p.hp >= PLAYER_MAX_HP) return false;
        p.hp = Math.min(PLAYER_MAX_HP, p.hp + Math.max(1, Math.round(amount)));
        this.fx.ring(p.x, p.z, 0x6dff9c, 3, 0.6);
        this.audio.pickup();
        return true;
      },
      swarm: (size) => {
        if (!midRun() || this.enemies.length >= maxAlive(this.tier) + 4) return false;
        const before = this.enemies.length;
        this.spawnPatrol(composeGroup(this.rng, this.tier, this.region, clamp(Math.round(size), 1, 6)));
        return this.enemies.length > before;
      },
      supply: () => {
        if (!midRun() || this.orbCount() >= 4) return false;
        this.earnPower('SUPPLY DROP');
        return true;
      },
    };
  }

  /**
   * Back into the same run after a defeat by damage (a rewarded ad's revive): health at
   * `hpFraction`, a short grace, everything else (score, Time Debt, the world) as it was.
   * Never after a win, a retire or a Time Debt collapse, never in a Daily Challenge, once a run.
   */
  private reviveRun(hpFraction: number, invulnSec: number): boolean {
    const e = this.ending;
    if (this.phase !== 'ended' || !e || e.win || e.cause !== 'robots' || this.revivedThisRun || this.endedDaily || this.social.daily) return false;
    this.revivedThisRun = true;
    this.ending = null;
    this.slowT = 0;
    const p = this.p;
    p.dead = false;
    p.hp = Math.max(1, Math.round(PLAYER_MAX_HP * clamp(hpFraction, 0, 1)));
    p.invuln = Math.max(p.invuln, invulnSec);
    p.stun = 0;
    p.vx = p.vz = p.kx = p.kz = 0;
    this.chagy.resetMotion();
    this.phase = 'playing';
    document.body.classList.add('playing');
    $('end').hidden = true;
    this.setPlayUi(true);
    this.hud.show(true);
    this.input.reset();
    return true;
  }

  /** The few hooks the phone/app shell needs (game/platformShell.ts). */
  shellHooks(): ShellHooks {
    return {
      phase: () => this.phase,
      pause: () => this.pause(),
      suspendAudio: () => this.audio.suspend(),
      resumeAudio: () => this.audio.unlock(),
      // three.js re-uploads every buffer, texture and target into the new context by itself;
      // freeing the old pipeline here would only make the browser warn about foreign objects
      restoreGraphics: () => { this.gr.renderer.shadowMap.needsUpdate = true; this.onResize(); },
    };
  }

  /** Cosmetic decals under whoever is near. Reads positions only; never touches combat state. */
  private updateBlobShadows(): void {
    const style = QUALITY_TIERS[this.gr.quality].blobs;
    if (style === 'off') { this.blobShadows.update([], groundY); return; }
    const src = this.blobSources;
    src.length = 0;
    const p = this.p;
    if (!this.driving) src.push({ x: p.x, z: p.z, radius: 0.8, weight: 1.3 });
    for (const e of this.enemies) if (!e.dead) src.push({ x: e.x, z: e.z, radius: e.stats.radius, hover: e.stats.hover });
    for (const a of this.squadActors.values()) src.push({ x: a.root.position.x, z: a.root.position.z, radius: 0.7 });
    for (const v of this.vehicles) src.push({ x: v.st.x, z: v.st.z, radius: 1.7 });
    // on low there is no shadow map at all: the trees get blobs too
    if (style === 'blob') for (const t of this.stage.treeSpots) src.push({ x: t.x, z: t.z, radius: 1.1 * t.scale });
    for (const b of this.labBlobs) src.push(b);
    this.blobShadows.update(planBlobs(src, p.x, p.z, 42, style), groundY);
  }

  /** The four dynamic lights are plain data holders; the pool decides which of them become real lights. */
  private feedLights(dt: number): void {
    const pool = this.gr.lights;
    const ask = (id: string, priority: number, l: THREE.PointLight): void => {
      pool.request({ id, priority, intensity: l.intensity, x: l.position.x, y: l.position.y, z: l.position.z, r: l.color.r, g: l.color.g, b: l.color.b, distance: l.distance, decay: l.decay });
    };
    ask('muzzle', 4, this.muzzle);
    ask('headlight', 3, this.headlight);
    if (QUALITY_TIERS[this.gr.quality].rift.light) ask('rift', 2, this.riftLight);
    ask('lamp', 1, this.stage.lamp);
    if (this.rewardLight > 0) {
      this.rewardLight = Math.max(0, this.rewardLight - dt / 1.1);
      pool.request({ id: 'reward', priority: 3, intensity: 9 * this.rewardLight, x: this.p.x, y: 2.4, z: this.p.z, r: 1, g: 0.78, b: 0.34, distance: 12, decay: 1.8 });
    }
    pool.resolve(dt);
  }

  /** The Lighting Lab's way in (src/lab): renderer, stage, tier switch and the `?debug` controls. */
  labHooks(): LabHooks {
    return {
      gr: this.gr,
      stage: this.stage,
      extraBlobs: this.labBlobs,
      setQuality: (q) => { this.fpsChecks = 99; this.applyQuality(q); },
      hold: () => { this.fpsChecks = 99; this.p.hp = 99999; },
      debug: this.debugApi() as unknown as LabHooks['debug'],
    };
  }

  debugApi(): Record<string, unknown> {
    return {
      game: this,
      nav: () => ({ kind: this.navSvc.navigator?.kind ?? null }),
      economy: () => { const st = this.economy.state; return { shards: st.shards, xp: st.xp, rank: this.economy.progress.rank, equipped: st.equipped, owned: st.owned, ads: st.day.ads, stats: st.stats, last: this.economy.lastEnd && { shards: this.economy.lastEnd.grant.shards, xp: this.economy.lastEnd.grant.xp, offers: this.economy.lastEnd.offers, ranks: this.economy.lastEnd.ranks } }; },
      look: () => ({ echoRatio: [look.echoRatio.r, look.echoRatio.g, look.echoRatio.b], echoShotHex: look.echoShotHex, visor: [VISOR_CYAN.r, VISOR_CYAN.g, VISOR_CYAN.b], title: look.title }),
      mockAds: (on: boolean) => setAdBonusApi(on ? { available: () => true, watch: () => Promise.resolve(true) } : null),
      studio: () => ({ on: this.studioOn, phase: this.phase }),
      mission: (kind: string) => {
        this.missionRt.clear(this.missionWorld());
        this.missions.start(kind as never, this.tier, this.missionRegion, this.p.x, this.p.z, this.camps.length);
        const m = this.missions.current;
        return m ? { kind: m.def.kind, degraded: m.degraded, spec: m.spec } : null;
      },
      missionDebug: () => this.missionRt.debug(),
      vfx: {
        state: () => ({ ...this.vfx.state, counts: { ...this.vfx.counts }, stats: this.vfx.raw?.stats() ?? null }),
        start: () => this.vfx.start(),
        play: (id: VfxId, x: number, z: number) => this.vfx.play(id, x, z),
        /** Load an effect by URL into the backend and play it at a point (probes only; nothing authored ships yet). */
        playUrl: async (url: string, x: number, z: number) => {
          if (!(await this.vfx.start())) return false;
          const b = this.vfx.raw!;
          if (!(await b.load(url, url))) return false;
          return b.play(url, x, groundY(x, z) + 0.2, z, 1);
        },
      },
      missionState: () => { const m = this.missions.current; return m ? { kind: m.def.kind, progress: m.progress, goal: m.goal, complete: m.complete, failed: m.failed, running: this.missionRt.active, line: missionLine(m) } : null; },
      navEnable: (on: boolean) => { this.debugNavOff = !on; },
      buildings: () => this.layout.buildings.map((b) => ({ x: b.x, z: b.z, hw: b.hw, hd: b.hd })),
      enemyList: () => this.enemies.filter((e) => !e.dead).map((e) => ({ kind: e.kind, x: +e.x.toFixed(2), z: +e.z.toFixed(2) })),
      clearEnemies: () => { for (const e of this.enemies) { e.hp = 0; e.dead = true; } },
      addDebt: (n: number) => this.addDebt(n),
      setDebt: (n: number) => { this.debt.value = n; },
      setTier: (n: number) => { this.tier = n; this.stats.kills = Math.max(this.stats.kills, TIER_KILLS[n] ?? 0); },
      /** Social S1: start a daily run (today, or `date`); `limitSec` shortens the clock for tests. */
      daily: (date?: string, limitSec?: number) => {
        this.startRun(date ? this.social.challengeFor(date) : this.social.todayChallenge());
        if (limitSec !== undefined) this.social.debugLimit(limitSec, this.time);
        return this.social.daily;
      },
      previewCards: (summary: Parameters<SocialFeature['previewCards']>[0]) => this.social.previewCards(summary),
      dailyState: () => ({ daily: this.social.daily, timeLeft: this.social.timeLeft(this.time), mods: this.social.mods, last: this.social.lastResult, hp: this.p.hp, gravity: this.air.gravityScale, heat: this.stage.grass.heatScale, cages: this.spawnDirector.totalSpawned, progress: this.social.progress }),
      setTime: (phase: number) => { this.dayClock = phase * DAY_LENGTH; this.debugTimeLock = true; this.stage.snapTarget(this.currentGrade()); },
      unlockTime: () => { this.debugTimeLock = false; },
      seatDrop: (n?: number) => { if (n !== undefined) BUGGY_SEAT_DROP = n; return BUGGY_SEAT_DROP; },
      /** Force a storm state: 'clear' | 'building' | 'storm' | 'peak' | 'clearing'. */
      storm: (state: StormState) => { this.storm.force(state); },
      stormSeed: (seed: number) => { this.storm = new StormController(seed); this.thunderQueue = []; this.stormFx.clear(); this.stage.restoreTrees(); },
      stormState: () => ({ state: this.storm.state, t: +this.storm.t.toFixed(1), dur: +this.storm.dur.toFixed(1), intensity: +this.storm.intensity.toFixed(2), tornado: this.storm.tornado ? { x: +this.storm.tornado.x.toFixed(1), z: +this.storm.tornado.z.toFixed(1), phase: this.storm.tornado.phase, strength: +this.storm.tornado.strength.toFixed(2) } : null, fx: this.stormFx.counts() }),
      /** Spawn a tornado `dx, dz` metres from the player. */
      tornado: (dx = 0, dz = -30) => { this.storm.force('peak'); this.storm.update(0.0001, this.p); const t = this.storm.spawnTornado(this.p.x + dx, this.p.z + dz, 0, 0); t.x = this.p.x + dx; t.z = this.p.z + dz; t.heading = Math.atan2(-dx, -dz); t.phase = 'travel'; t.t = 0; t.dur = 40; t.strength = 1; this.hud.showBanner('TORNADO', 'Get clear. Trees will fly.', true, 2400); },
      lightning: (dx = 0, dz = -12) => this.strikeAt(this.p.x + dx, this.p.z + dz, Math.hypot(dx, dz)),
      weather: (rain: number, dust: number, wet = rain) => { this.debugWeather = rain || dust || wet ? { rain, dust, wet } : null; },
      kill: () => this.hurtPlayer(9999, 0, 0, 0, 0),
      givePower: (id: PowerUpId) => this.grantPower(id, this.p.x, this.p.z),
      dropPower: (id: PowerUpId, dx = 3, dz = -3) => this.dropPower(id, this.p.x + dx, this.p.z + dz),
      shatter: (i = 0) => { const sp = this.stage.spires[i]; if (sp) this.shatterSpire(sp, sp.x + 1, sp.z + 1, -0.7, -0.7); },
      nearestSpire: () => this.stage.spires.map((q, i) => ({ i, d: Math.hypot(q.x - this.p.x, q.z - this.p.z), x: q.x, z: q.z })).sort((a, b) => a.d - b.d)[0],
      pulse: () => this.mendDome(),
      pizzas: () => this.pizzas.map((q) => ({ x: q.x, z: q.z, got: q.got })),
      /** Opens a rift at (x, z) if the site rules allow it there (`force` skips them); stops
       *  the timer from opening others. Returns where it went, or null. */
      spawnRift: (x: number, z: number, force = false) => {
        this.riftT = 1e9;
        const r = this.spawnRift({ x, z }, force);
        return r ? { x: r.x, y: +r.y.toFixed(2), z: r.z } : null;
      },
      /** Removes every rift at once (no collapse), and lets the timer open them again. */
      clearRifts: () => {
        for (const r of this.rifts) { this.gr.scene.remove(r.group); r.dispose(); }
        this.rifts = [];
        this.riftZones = [];
        this.riftT = 4;
      },
      /** The waterfall shot: switch it (like the settings button) and read its state. */
      scenicShot: (on?: boolean) => {
        if (on !== undefined) this.setScenic(on);
        const s = this.scenic;
        return { on: this.scenicOn, active: s.active, settle: +s.settle.toFixed(2), applied: +s.applied.toFixed(3), yaw: +this.cam.yaw.toFixed(3), target: SCENIC.yaw };
      },
      teleport: (x: number, z: number) => { this.p.x = x; this.p.z = z; if (this.driving) { this.driving.st.x = x; this.driving.st.z = z; } this.camTarget.set(x, 0, z); },
      vehicles: () => this.vehicles.map((v) => ({ x: v.st.x, z: v.st.z, occupied: v.occupied })),
      /** Seat the squad's PAKO straight onto vehicle `i` (a free buggy or hoverbike). */
      pakoRide: (i: number) => {
        const m = this.squad.getRoster().find((r) => r.variantId === 'pako');
        const a = m && this.squadActors.get(m.rosterId);
        return !!(m && a instanceof PakoActor && this.pakoRide.forceMount(i, this.motionFor(m), a));
      },
      rideState: () => {
        const v = this.pakoRide.vehicle;
        return { phase: this.pakoRide.rider.phase, vehicle: this.pakoRide.rider.vehicleId, kind: v?.kind ?? null, last: this.pakoRide.last, speed: v ? Math.hypot(v.st.vx, v.st.vz) : 0, x: v?.st.x, z: v?.st.z, camYaw: this.cam.yaw, orbit: this.cam.orbit };
      },
      enter: (i = 0) => { const v = this.vehicles[i]; if (v) { this.p.x = v.st.x; this.p.z = v.st.z; this.enterVehicle(v); } },
      spawn: (kind: EnemyKind, dx = 0, dz = -10, mode: 'patrol' | 'hunt' = 'hunt') => this.spawnEnemy(kind, this.p.x + dx, this.p.z + dz, mode),
      camps: () => this.camps.map((c) => ({ x: c.x, z: c.z, region: c.region, cool: c.cool, n: c.garrison.length })),
      caches: () => this.caches.map((c) => ({ x: c.x, z: c.z, rarity: c.rarity })),
      gunship: () => { this.gunshipCd = 0; this.region = 'city'; this.tier = Math.max(1, this.tier); this.gunshipT = -1; },
      gunshipAt: (t: number) => { this.gunshipCd = 99999; this.gunshipT = t; this.gunshipFrom.set(this.p.x - 65, 8, this.p.z - 11); this.gunshipTo.set(this.p.x + 65, 7.5, this.p.z - 13); },
      scrub: () => this.scrub(),
      closeup: (v: boolean, yaw = 0.52) => { this.debugCloseup = v; this.debugCloseupYaw = yaw; },
      cam: (...c: number[]) => { this.debugCam = c.length === 6 ? (c as [number, number, number, number, number, number]) : null; },
      /** Light the visor lens and optionally move it (calibration only). */
      // ?debug fire: __chagy.fire() lights a fire 4 m ahead of CHAGY; __chagy.fire(x, z, r, heat) anywhere
      fire: (x = this.p.x + Math.sin(this.p.aim) * 4, z = this.p.z + Math.cos(this.p.aim) * 4, r = 2, heat = 1) => { this.stage.grass.addBurn(x, z, r, heat); return { x, z, burning: this.stage.fire.field.burningCount, active: this.stage.fire.field.activeCount }; },
      lens: (glow = 1, x?: number, y?: number, z?: number) => {
        this.visorLens.setGlow(glow);
        if (x !== undefined && y !== undefined && z !== undefined) this.visorLens.group.position.set(x, y, z);
        const w = this.eyeWorld(new THREE.Vector3());
        return [+(w.y - groundY(this.p.x, this.p.z)).toFixed(3), +Math.hypot(w.x - this.p.x, w.z - this.p.z).toFixed(3)];
      },
      /** Free a squirrel straight into the squad next to CHAGY (verification only). */
      joinSquad: (variantId: SquirrelVariantId = 'prime', dx = 3, dz = 2) => {
        const x = this.p.x + dx;
        const z = this.p.z + dz;
        const member = this.squad.free(variantId, { x, z });
        const actor = new SquirrelActor(this.squirrelGltf, SQUIRREL_VARIANTS[variantId]);
        actor.place(x, z, 0);
        this.gr.scene.add(actor.root);
        this.squadActors.set(member.rosterId, actor);
        this.squadMotion.set(member.rosterId, new AllyMotion(x, z, this.squadHeading));
        return member.rosterId;
      },
      squadState: () => this.squad.getRoster().map((m) => {
        const mo = this.squadMotion.get(m.rosterId);
        return { id: m.rosterId, v: m.variantId, active: m.active, state: m.companion.getState(), hp: Math.round(m.companion.getHealth()), x: mo ? +mo.x.toFixed(1) : null, z: mo ? +mo.z.toFixed(1) : null, speed: mo ? +mo.speed.toFixed(2) : null };
      }),
      /** Names of the first objects under a screen point (NDC), for visual debugging. */
      pick: (nx: number, ny: number) => {
        const rc = new THREE.Raycaster();
        rc.setFromCamera(new THREE.Vector2(nx, ny), this.gr.camera);
        return rc.intersectObjects(this.gr.scene.children, true).slice(0, 4).map((h) => `${h.object.name || h.object.type}/${(h.object as THREE.Mesh).geometry?.type}/${h.object.constructor.name}@${h.distance.toFixed(1)} p(${h.point.x.toFixed(1)},${h.point.y.toFixed(1)},${h.point.z.toFixed(1)})`);
      },
      hurt: () => this.hurtPlayer(5, 0, this.p.x, this.p.z - 2, 2),
      // visual-verification harness for the Squirrel model/animations (see SquirrelActor);
      // not the real companion system, just a way to look at the asset in-scene
      spawnSquirrel: async (variantId: SquirrelVariantId = 'prime', dx = 2.5, dz = -2, state: CompanionState = 'FOLLOW', moving = false) => {
        const gltf = await loadSquirrel();
        const actor = new SquirrelActor(gltf, SQUIRREL_VARIANTS[variantId]);
        actor.place(this.p.x + dx, this.p.z + dz, 0);
        this.gr.scene.add(actor.root);
        this.debugSquirrels.push({ actor, state, moving });
        return this.debugSquirrels.length - 1;
      },
      setSquirrelState: (i: number, state: CompanionState, moving = false) => {
        const s = this.debugSquirrels[i];
        if (s) { s.state = state; s.moving = moving; }
      },
      clearSquirrels: () => {
        for (const s of this.debugSquirrels) this.gr.scene.remove(s.actor.root);
        this.debugSquirrels = [];
        for (const s of this.debugPakos) { this.gr.scene.remove(s.actor.root); s.actor.dispose(); }
        this.debugPakos = [];
      },
      // visual-verification harness for PAKO (GLB if present, else the procedural fallback)
      spawnPako: async (dx: number, dz: number, state: CompanionState = 'FOLLOW', moving = false, shield = false) => {
        const actor = await createPako();
        actor.place(this.p.x + dx, this.p.z + dz, 0);
        actor.setShield(shield);
        this.gr.scene.add(actor.root);
        this.debugPakos.push({ actor, state, moving });
        return this.debugPakos.length - 1;
      },
      // PAKO: stand next to his bubble, or skip the hold and break it now
      pakoGo: (dz = 3.3) => { const k = this.pako; if (k) { this.p.x = k.x; this.p.z = k.z + dz; this.camTarget.set(this.p.x, 0, this.p.z); } return !!k; },
      thawPako: () => { const k = this.pako; if (k && k.thawT === null) { this.breakPakoBubble(k); return true; } return false; },
      pakoState: () => { const k = this.pako; return k ? { x: +k.x.toFixed(1), z: +k.z.toFixed(1), near: this.nearPako, thawT: k.thawT, joined: !!k.rosterId, ...k.bubble.snapshot() } : null; },
      pakoShield: () => [...this.pakoShields.values()].map((sh) => ({ active: sh.active, value: Math.round(sh.value) })),
      pullBoss: () => { const b = this.enemies.find((e) => e.kind === 'maru'); if (b) { b.x = this.p.x + 1; b.z = this.p.z - 8; } },
      damageBoss: (n: number) => { const b = this.enemies.find((e) => e.kind === 'maru'); if (b) this.damageEnemy(b, n, 0, 1, false, 0); },
      state: () => ({ phase: this.phase, hp: this.p.hp, debt: this.debt.value, enemies: this.enemies.length, tier: this.tier, kills: this.stats.kills, region: this.region, day: +phaseAt(this.dayClock).toFixed(3), driving: !!this.driving, speed: this.driving ? +Math.hypot(this.driving.st.vx, this.driving.st.vz).toFixed(1) : 0, x: +this.p.x.toFixed(1), z: +this.p.z.toFixed(1), score: this.stats.score, backlashes: this.debt.backlashes, time: this.time, powers: this.powers.active(), flow: this.flow.count, shield: Math.round(this.shield), powerups: this.stats.powerups, orbs: this.orbCount(), rifts: this.rifts.length, riftIn: +this.riftIn.toFixed(2), inst: +this.inst.toFixed(2), domeUses: this.domeUses, spires: this.stage.spires.filter((q) => !q.solid).length, shattered: this.stats.shattered, pizza: this.pizzaFound, boss: this.bossState, caches: this.stats.caches, rain: +this.weather.rain.toFixed(2), dust: +this.weather.dust.toFixed(2), rammed: this.stats.rammed, scrubs: this.stats.scrubs }),
    };
  }

}

void ENEMY_STATS;
