import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Rng } from '../core/rng';
import { clamp, damp, distToSegment, lerp, lerpAngle, rayCircle, smoothstep, wrapAngle } from '../core/math';
import { instability, riftCount, insideAny, type Circle2 } from '../core/world';
import { ReplayBuffer, type Pose } from '../core/replayBuffer';
import { ECHO_DELAY, EchoEventLog, type EchoEvent } from '../core/echoEvents';
import { TimeDebt, type DebtStage } from '../core/timeDebt';
import { Arsenal, WEAPONS, WEAPON_ORDER, isUnlocked, type WeaponId } from '../core/weapons';
import { ECHO_DAMAGE_MULT, applyDamage, damageDealtMultiplier, damageTakenMultiplier, scoreMultiplier } from '../core/combat';
import { FINAL_WAVE, spawnQueue, waveComposition, type EnemyKind, type WaveDef } from '../core/waves';
import { GameRenderer, type Quality } from '../render/GameRenderer';
import { Stage } from '../render/stage';
import { Fx } from '../render/fx';
import { Character, loadChagy } from '../render/chagy';
import { DissolveMaterialize, createWeaponMesh, type MaterializeEffect } from '../render/materialize';
import { PowerUps, DropDirector, POWERUPS, SHIELD_HP, type PowerUpId } from '../core/powerups';
import { Flow } from '../core/flow';
import { buildOrb, ShieldBubble, type Orb } from '../render/powerupModels';
import { AudioEngine } from '../audio/AudioEngine';
import { Hud, type PowerChip } from '../ui/Hud';
import { RiftVisual } from '../render/rift';
import { Wreckage } from '../render/wreckage';
import { buildPizzaSlice } from '../render/pizza';
import { SPIRE_RADIUS, type GlassSpire } from '../render/glass';
import { MAX_PUSH, type Pusher } from '../render/grass';
import { MAX_RIFT_FX, type HauntParams } from '../render/haunt';
import { TouchControls } from '../ui/TouchControls';
import { Input } from './input';
import { Enemy, ENEMY_STATS, updateEnemy, type EnemyContext } from './enemies';
import { CLEAR_LINES, ENEMY_NAMES, LOSE_TEXT, WAVE_TITLES, WHISPERS, WIN_TEXT } from './lore';
import {
  ARENA_RADIUS, BACKLASH_DAMAGE, DASH_COOLDOWN, DASH_DEBT, DASH_SPEED, DASH_TIME, ECHO_DASH_DEBT,
  ECHO_STRIKE_DAMAGE, ECHO_STRIKE_RADIUS, ECHO_STRIKE_WINDOW, PILLARS, PIZZA_SPOTS, PLAYER_MAX_HP, PLAYER_RADIUS, PLAYER_SPEED,
  type Circle,
} from './constants';

type Phase = 'title' | 'playing' | 'paused' | 'ended';

interface Bullet {
  mesh: THREE.Mesh;
  x: number;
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
  cause: 'robots' | 'collapse';
}

const STORE = {
  get(key: string, fallback: string): string {
    try { return localStorage.getItem(`chagy.${key}`) ?? fallback; } catch { return fallback; }
  },
  set(key: string, value: string): void {
    try { localStorage.setItem(`chagy.${key}`, value); } catch { /* storage unavailable */ }
  },
};

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

export class Game {
  static async create(canvas: HTMLCanvasElement): Promise<Game> {
    const gltf = await loadChagy();
    return new Game(canvas, gltf);
  }

  // ---- systems ----
  private readonly gr: GameRenderer;
  private readonly stage: Stage;
  private readonly fx = new Fx();
  private readonly input = new Input();
  private readonly touch = new TouchControls(this.input);
  private readonly hud = new Hud();
  private readonly audio = new AudioEngine();
  private readonly materializer: MaterializeEffect = new DissolveMaterialize();
  private readonly rng = new Rng(Date.now() & 0xffffffff);

  // ---- world ----
  private readonly wreck = new Wreckage();
  private rifts: RiftVisual[] = [];
  private riftZones: Circle2[] = [];
  private riftIn = 0;
  private walls: Circle[] = [...PILLARS];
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
  private readonly hand = new THREE.Group();
  private held: THREE.Group | null = null;

  // ---- sim state ----
  phase: Phase = 'title';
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
  };
  private enemies: Enemy[] = [];
  private corpses: { e: Enemy; t: number; dur: number }[] = [];
  private bullets: Bullet[] = [];
  private bulletPool: THREE.Mesh[] = [];
  private pickups: Pickup[] = [];
  private wavesCleared = 0;
  private wave: { n: number; def: WaveDef; queue: EnemyKind[]; state: 'intro' | 'fight' | 'clear'; timer: number; spawnT: number } = {
    n: 1, def: waveComposition(1), queue: [], state: 'intro', timer: 0, spawnT: 0,
  };
  private stats = { score: 0, kills: 0, echoKills: 0, echoStrikes: 0, shots: 0, echoShots: 0, started: 0, powerups: 0, phases: 0, reflected: 0, shattered: 0, pizzas: 0 };
  private best = Number(STORE.get('best', '0')) || 0;
  private ending: Ending | null = null;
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
  private readonly aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1);
  private readonly aimPoint = new THREE.Vector3();
  private readonly crosshair = $('crosshair');
  private attractT = 0;
  private debugCloseup = false;
  private fpsT = 0;
  private fpsN = 0;
  private fpsChecks = 0;
  private readonly shardGeo = new THREE.OctahedronGeometry(0.32, 0);
  private readonly healGeo = new THREE.IcosahedronGeometry(0.3, 0);
  private readonly bulletGeo = new THREE.BoxGeometry(0.14, 0.14, 0.8);
  private readonly bulletMats = new Map<string, THREE.MeshBasicMaterial>();

  private constructor(canvas: HTMLCanvasElement, gltf: GLTF) {
    this.gr = new GameRenderer(canvas);
    this.stage = new Stage(this.gr.scene);
    this.gr.scene.add(this.fx.group);
    this.gr.scene.add(this.shieldFx.mesh);
    this.gr.scene.add(this.wreck.mesh);
    this.stage.grass.onEmber = (x, z) => this.fx.mote(x, 0.25 + Math.random() * 0.4, z, 0xff9a3a, 0.13, 0.9);
    this.rebuildWalls();

    this.chagy = new Character(gltf, 'player');
    this.echo = new Character(gltf, 'echo');
    this.ghost = new Character(gltf, 'ghost');
    this.echo.setOpacity(0.5);
    this.ghost.setOpacity(0);
    this.chagy.root.add(this.hand);
    this.hand.position.set(0.4, 1.15, 0.35);
    this.gr.scene.add(this.chagy.root, this.echo.root, this.ghost.root);

    const q = (STORE.get('quality', '') as Quality) || (this.input.touchMode || window.matchMedia('(max-width: 900px)').matches ? 'low' : 'high');
    this.applyQuality(q === 'low' ? 'low' : 'high');
    this.audio.muted = STORE.get('muted', '0') === '1';
    this.refreshToggleLabels();

    window.addEventListener('resize', () => this.onResize());
    window.addEventListener('chagy:resize', () => this.fx.setCameraScale(window.innerHeight * this.gr.renderer.getPixelRatio(), this.gr.camera.fov));
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.phase === 'playing') this.pause(); });
    window.addEventListener('blur', () => { if (this.phase === 'playing') this.pause(); });

    window.addEventListener('orientationchange', () => window.setTimeout(() => this.onResize(), 250));
    window.addEventListener('chagy:touchmode', () => { this.setPlayUi(this.phase === 'playing'); this.refreshTouchTitle(); });
    $('btn-fullscreen').addEventListener('click', () => this.toggleFullscreen());
    this.refreshTouchTitle();

    $('btn-start').addEventListener('click', () => this.startRun());
    $('btn-again').addEventListener('click', () => this.startRun());
    $('btn-restart').addEventListener('click', () => this.startRun());
    $('btn-resume').addEventListener('click', () => this.resume());
    for (const id of ['btn-quality', 'btn-quality2']) $(id).addEventListener('click', () => this.applyQuality(this.gr.quality === 'high' ? 'low' : 'high'));
    for (const id of ['btn-sound', 'btn-sound2']) $(id).addEventListener('click', () => this.toggleSound());

    this.onResize();
    this.showTitle();
    requestAnimationFrame(this.frame);
  }

  // =====================================================================
  // lifecycle
  // =====================================================================

  private applyQuality(q: Quality): void {
    this.gr.setQuality(q);
    this.fx.setDensity(q === 'high' ? 1 : 0.5);
    this.stage.grass.setDensity(q === 'high' ? 1 : 0.36);
    this.fx.setCameraScale(window.innerHeight * this.gr.renderer.getPixelRatio(), this.gr.camera.fov);
    STORE.set('quality', q);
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
    b.textContent = 'ENTER LIMP CITY';
    $('title-best').textContent = this.best > 0 ? `BEST SCORE ${this.best.toLocaleString()}` : '';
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
  }

  startRun(): void {
    this.audio.unlock();
    this.resetWorld();
    this.stats = { score: 0, kills: 0, echoKills: 0, echoStrikes: 0, shots: 0, echoShots: 0, started: this.time, powerups: 0, phases: 0, reflected: 0, shattered: 0, pizzas: 0 };
    this.wavesCleared = 0;
    this.phase = 'playing';
    document.body.classList.add('playing');
    for (const id of ['title', 'pause', 'end']) $(id).hidden = true;
    this.setPlayUi(true);
    if (this.input.touchMode) void this.enterFullscreen();
    this.hud.clearTransient();
    this.hud.show(true);
    this.input.reset();
    this.placePizzas();
    this.startWave(1);
    this.hud.toast(this.input.touchMode ? 'TAP A WEAPON BUTTON TO MATERIALIZE IT' : 'PRESS 1 TO MATERIALIZE A WEAPON', 4500);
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
    this.stage.snapWave(1);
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
    this.removeHeld();
    this.arsenal.dematerialize();
    this.debt.reset();
    this.replay.clear();
    this.echoLog.clear();
    Object.assign(this.p, { x: 0, z: 0, vx: 0, vz: 0, kx: 0, kz: 0, aim: 0, hp: PLAYER_MAX_HP, dashT: 0, dashCd: 0, stun: 0, invuln: 0, dead: false });
    this.ending = null;
    this.strikeT = 0;
    this.strikeHit.clear();
    this.shakeAmt = this.hitstop = this.slowT = this.backlashFx = this.hurtFx = this.glitchSpike = this.displayDebt = 0;
    this.whisperT = 8;
    this.lastStage = 0;
    this.camTarget.set(0, 0, 0);
    this.chagy.root.rotation.set(0, 0, 0);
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

  private finish(win: boolean, cause: 'robots' | 'collapse'): void {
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
    const text = e.win ? WIN_TEXT : LOSE_TEXT[e.cause];
    const panel = document.querySelector('#end .panel') as HTMLElement;
    panel.classList.toggle('win', e.win);
    panel.classList.toggle('lose', !e.win);
    $('end-kicker').textContent = e.win ? 'CHAPTER COMPLETE' : `WAVE ${this.wave.n} / ${FINAL_WAVE}`;
    $('end-title').textContent = text.title;
    $('end-text').textContent = text.text;
    const secs = Math.floor(this.time - this.stats.started);
    const rows: [string, string][] = [
      ['SCORE', this.stats.score.toLocaleString()],
      ['BEST', this.best.toLocaleString()],
      ['HOSTILES DOWN', String(this.stats.kills)],
      ['ECHO KILLS', String(this.stats.echoKills)],
      ['ECHO STRIKES', String(this.stats.echoStrikes)],
      ['ECHO SHOTS', String(this.stats.echoShots)],
      ['BEST FLOW', `x${this.flow.best}`],
      ['GLASS SHATTERED', String(this.stats.shattered)],
      ['PIZZA SLICES', `${this.pizzaFound}/5`],
      ['POWER-UPS', String(this.stats.powerups)],
      ['PHASE DODGES', String(this.stats.phases)],
      ['PEAK DEBT', String(Math.floor(this.debt.peak))],
      ['BACKLASHES', String(this.debt.backlashes)],
      ['TIME', `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`],
    ];
    $('end-stats').innerHTML = rows.map(([k, v]) => `<div>${k}<span>${v}</span></div>`).join('');
    $('end').hidden = false;
    if (e.win) this.audio.win(); else this.audio.lose();
  }

  // =====================================================================
  // main loop
  // =====================================================================

  private frame = (now: number): void => {
    requestAnimationFrame(this.frame);
    const raw = Math.min((now - this.last) / 1000, 0.05);
    this.last = now;
    this.clock += raw;

    if (this.phase === 'playing') this.watchFrameRate(raw);
    if (this.phase === 'playing') {
      let scale = 1;
      if (this.slowT > 0) { this.slowT -= raw; scale = this.ending ? 0.3 : lerp(0.25, 1, clamp(1 - this.slowT / 1.0, 0, 1)); }
      if (this.hitstop > 0) { this.hitstop -= raw; scale *= 0.08; }
      if (this.finisherT > 0) { this.finisherT -= raw; scale *= 0.3; }
      this.step(raw * scale, raw);
    } else if (this.phase === 'title') {
      this.attract(raw);
    }

    if (this.phase !== 'paused') {
      this.fx.update(raw);
      this.materializer.update(raw);
    }
    this.visuals(raw);
    this.gr.render();
    this.input.endFrame();
  };

  /** If the device cannot hold ~30 fps on high, drop to low once and say so. */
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
      this.applyQuality('low');
      this.hud.toast('GRAPHICS SET TO LOW FOR SMOOTHER PLAY', 3200);
    }
  }

  private step(dt: number, raw: number): void {
    this.time += dt;
    const input = this.input;
    if (input.consume('Escape') || input.consume('KeyP')) { this.pause(); return; }

    if (this.ending) {
      this.ending.t -= raw;
      if (this.ending.t <= 0) { this.showEnd(); return; }
    }

    // Time Dilation slows the world (enemies, their bullets, their corpses) but never the player
    this.inst = instability(this.debt.normalized(), this.stats.powerups, this.domeUses);
    // Time Dilation and standing inside a rift both slow the world, never the player
    const wdt = (this.powers.isActive('dilation') ? dt * 0.45 : dt) * lerp(1, 0.5, this.riftIn);
    this.updateWaves(dt);
    this.updatePlayer(dt);
    this.updateEcho(dt);
    this.updateEnemies(wdt);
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

  private attract(raw: number): void {
    this.attractT += raw;
    const t = this.attractT;
    const x = Math.sin(t * 0.5) * 2.7;
    const z = Math.sin(t * 1.0) * 1.8 - 0.5;
    const nx = Math.sin((t + 0.01) * 0.5) * 2.7;
    const nz = Math.sin((t + 0.01) * 1.0) * 1.8 - 0.5;
    const heading = Math.atan2(nx - x, nz - z);
    const speed = Math.hypot(nx - x, nz - z) / 0.01;
    this.time += raw;
    this.p.x = x; this.p.z = z; this.p.aim = heading; this.p.vx = (nx - x) / 0.01; this.p.vz = (nz - z) / 0.01;
    this.replay.push(this.time, { x, z, facing: heading, speed, dashing: false });
    this.chagy.place(x, z, heading);
    this.chagy.animate(raw, speed, false, false);
    this.updateEchoVisual(raw, true);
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
    const active = !p.dead && p.stun <= 0 && !this.ending;

    const mv = active ? input.move() : { x: 0, z: 0 };

    // aim: the mouse on desktop, the right stick on touch
    if (input.touchMode) {
      const st = input.aimStick();
      if (active && st) {
        p.aim = this.assistAim(Math.atan2(st.x, st.z));
        const sx = Math.sin(p.aim);
        const sz = Math.cos(p.aim);
        this.fx.beam(p.x + sx * 1.3, p.z + sz * 1.3, p.x + sx * 6, p.z + sz * 6, 0x6ff7ff, 0.03, 0.06, 0.12);
      } else if (active && Math.hypot(mv.x, mv.z) > 0.2) {
        p.aim = lerpAngle(p.aim, Math.atan2(mv.x, mv.z), damp(12, dt));
      }
      this.aimPoint.set(p.x + Math.sin(p.aim) * 7, 1, p.z + Math.cos(p.aim) * 7);
    } else {
      this.gr.camera.updateMatrixWorld();
      const ndc = new THREE.Vector2((input.mouseX / window.innerWidth) * 2 - 1, -(input.mouseY / window.innerHeight) * 2 + 1);
      this.raycaster.setFromCamera(ndc, this.gr.camera);
      if (this.raycaster.ray.intersectPlane(this.aimPlane, this.aimPoint) && active) {
        p.aim = Math.atan2(this.aimPoint.x - p.x, this.aimPoint.z - p.z);
      }
    }

    // move
    if (p.dashT > 0) {
      p.dashT -= dt;
      p.vx = p.dashX * DASH_SPEED;
      p.vz = p.dashZ * DASH_SPEED;
      if (this.rng.chance(0.9)) this.fx.mote(p.x + (this.rng.next() - 0.5) * 0.5, 0.3 + this.rng.next() * 1.4, p.z + (this.rng.next() - 0.5) * 0.5, 0x6ff7ff, 0.18, 0.5);
    } else {
      const k = damp(active ? 18 : 8, dt);
      const sp = PLAYER_SPEED * (this.powers.isActive('slipstream') ? 1.35 : 1);
      p.vx += (mv.x * sp - p.vx) * k;
      p.vz += (mv.z * sp - p.vz) * k;
    }
    const kd = Math.exp(-8 * dt);
    p.kx *= kd; p.kz *= kd;
    this.moveCircle(p, (p.vx + p.kx) * dt, (p.vz + p.kz) * dt, PLAYER_RADIUS);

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

    // materialize
    if (active) {
      for (const [i, id] of WEAPON_ORDER.entries()) {
        if (input.consume(`Digit${i + 1}`) || input.consume(`Numpad${i + 1}`)) this.materialize(id);
      }
    }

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
        this.hud.toast(`NO WEAPON · ${this.tapWord} 1 TO 4 TO MATERIALIZE`, 1800);
      }
    }

    // record for the shadow
    const speed = Math.hypot(p.vx + p.kx, p.vz + p.kz);
    this.replay.push(this.time, { x: p.x, z: p.z, facing: p.aim, speed, dashing: p.dashT > 0 });
    this.chagy.place(p.x, p.z, p.aim);
    this.chagy.setDead(p.dead);
    this.chagy.setArmed(this.arsenal.current !== null && p.dashT <= 0);
    this.chagy.animate(dt, speed, p.dashT > 0, p.stun > 0 && !p.dead);
    if (p.dead) {
      this.chagy.root.rotation.x = Math.min(this.chagy.root.rotation.x + dt * 2.2, Math.PI / 2 - 0.15);
    }
    if (this.held) {
      this.held.position.copy(this.heldOffset());
    }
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

  private heldOffset(): THREE.Vector3 {
    return this.arsenal.current === 'laser' ? new THREE.Vector3(0, 0.62, -0.1) : new THREE.Vector3(0, 0, 0);
  }

  private moveCircle(o: { x: number; z: number }, dx: number, dz: number, r: number): void {
    o.x += dx;
    o.z += dz;
    for (const c of this.walls) {
      const ax = o.x - c.x;
      const az = o.z - c.z;
      const d = Math.hypot(ax, az);
      const min = c.r + r;
      if (d < min && d > 0.0001) {
        o.x = c.x + (ax / d) * min;
        o.z = c.z + (az / d) * min;
      }
    }
    const rr = Math.hypot(o.x, o.z);
    const lim = ARENA_RADIUS - r;
    if (rr > lim) {
      o.x *= lim / rr;
      o.z *= lim / rr;
    }
  }

  private materialize(id: WeaponId): void {
    if (!isUnlocked(id, this.wavesCleared)) {
      this.hud.toast(`${WEAPONS[id].name} LOCKED · CLEAR WAVE ${WEAPONS[id].unlockAfterWave}`, 1800);
      this.audio.empty();
      return;
    }
    const res = this.arsenal.materialize(id, this.debt, this.wavesCleared);
    if (!res) return;
    this.removeHeld();
    const mesh = createWeaponMesh(id);
    this.hand.add(mesh);
    mesh.position.copy(this.heldOffset());
    mesh.visible = false;
    this.held = mesh;
    this.chagy.draw();
    this.audio.materialize(id);
    this.audio.swarmShimmer();
    const col = WEAPONS[id].color;
    // fragments of light stream in from the air, assemble in his hand, and the world dims for a heartbeat
    this.dimT = 0.45;
    this.arsenal.cooldown = Math.max(this.arsenal.cooldown, 0.4);
    this.fx.ring(this.p.x, this.p.z, col, 2.6, 0.5);
    this.tmpV.set(this.p.x, 1.3, this.p.z);
    this.fx.swarm(46, col, this.tmpV, () => this.hand.getWorldPosition(this.handPos), 0.42, 3.6, () => {
      if (this.held !== mesh) return;
      mesh.visible = true;
      this.materializer.materialize(mesh, 0.25);
      this.audio.weaponClick();
      this.hand.getWorldPosition(this.handPos);
      this.fx.ring(this.handPos.x, this.handPos.z, 0xffffff, 1.8, 0.3);
      this.fx.burst(this.handPos.x, this.handPos.y, this.handPos.z, col, 16, 6, 0.4, 0.2, 0, 0.3);
    });
    if (res.backlash) this.triggerBacklash();
  }

  private removeHeld(): void {
    if (this.held) {
      this.hand.remove(this.held);
      this.held = null;
    }
  }

  private onWeaponEmpty(): void {
    const mesh = this.held;
    this.held = null;
    if (mesh) this.materializer.dematerialize(mesh, () => this.hand.remove(mesh), 0.3);
    this.hud.toast('WEAPON DEMATERIALIZED', 1400);
    this.audio.empty();
  }

  private addDebt(n: number): void {
    if (this.debt.add(n)) this.triggerBacklash();
  }

  // =====================================================================
  // weapons and bullets
  // =====================================================================

  private bulletMat(color: number, echo: boolean): THREE.MeshBasicMaterial {
    const key = `${color}:${echo}`;
    let m = this.bulletMats.get(key);
    if (!m) {
      m = new THREE.MeshBasicMaterial({
        color: new THREE.Color(echo ? 0x4df3ff : color).multiplyScalar(echo ? 2.2 : 3.2),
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
    const ox = x + Math.sin(dir) * 0.95;
    const oz = z + Math.cos(dir) * 0.95;
    this.audio.shoot(id, echo);
    (echo ? this.echo : this.chagy).shoot(id);
    if (!echo) {
      const k = { pistol: 0.12, scatter: 0.42, lance: 0.5, laser: 0.03 }[id];
      this.kickX -= Math.sin(dir) * k;
      this.kickZ -= Math.cos(dir) * k;
    }
    this.fx.burst(ox, 1.2, oz, echo ? 0x4df3ff : def.color, id === 'laser' ? 1 : 5, 4, 0.18, 0.14, 0, 0.1);

    if (def.hitscan) {
      this.fireBeam(def.color, ox, oz, dir, def.damage * mult, echo);
      return;
    }
    for (let i = 0; i < def.pellets; i++) {
      const a = dir + (def.pellets > 1 ? lerp(-def.spread / 2, def.spread / 2, i / (def.pellets - 1)) + (this.rng.next() - 0.5) * 0.06 : (this.rng.next() - 0.5) * def.spread * 2);
      const mesh = this.acquireBullet(def.color, echo, id === 'lance' ? 1.6 : id === 'scatter' ? 0.7 : 1);
      mesh.position.set(ox, 1.2, oz);
      mesh.rotation.y = a;
      this.bullets.push({
        mesh, x: ox, z: oz, vx: Math.sin(a) * def.speed, vz: Math.cos(a) * def.speed, life: def.life,
        dmg: def.damage * mult, pierce: def.pierce, hit: new Set(), echo, hostile: false, debt: 0, r: id === 'lance' ? 0.3 : 0.18,
      });
    }
  }

  private fireBeam(color: number, ox: number, oz: number, dir: number, dmg: number, echo: boolean): void {
    const dx = Math.sin(dir);
    const dz = Math.cos(dir);
    let len = WEAPONS.laser.range;
    let hitSpire: GlassSpire | null = null;
    for (const c of PILLARS) {
      const t = rayCircle({ x: ox, z: oz }, { x: dx, z: dz }, c, c.r);
      if (t !== null && t < len) { len = t; hitSpire = null; }
    }
    for (const sp of this.stage.spires) {
      if (!sp.solid) continue;
      const t = rayCircle({ x: ox, z: oz }, { x: dx, z: dz }, { x: sp.x, z: sp.z }, SPIRE_RADIUS);
      if (t !== null && t < len) { len = t; hitSpire = sp; }
    }
    const ex = ox + dx * len;
    const ez = oz + dz * len;
    // a laser cuts a glowing scar through the grass
    for (let d = 1.4; d < len; d += 1.7) this.stage.grass.addBurn(ox + dx * d, oz + dz * d, 0.8, 0.92);
    if (hitSpire) this.shatterSpire(hitSpire, ex, ez, dx, dz);
    this.fx.beam(ox, oz, ex, ez, echo ? 0x4df3ff : color, echo ? 0.1 : 0.16, 0.09);
    for (const e of this.enemies) {
      if (e.dead || e.spawning) continue;
      if (distToSegment(e, { x: ox, z: oz }, { x: ex, z: ez }) < e.radius + 0.15) {
        this.damageEnemy(e, dmg, dx, dz, echo, 0.4);
      }
    }
  }

  private updateBullets(dt: number, wdt: number): void {
    const p = this.p;
    const remaining: Bullet[] = [];
    for (const b of this.bullets) {
      let alive = true;
      const bdt = b.hostile ? wdt : dt;
      const dist = Math.hypot(b.vx, b.vz) * bdt;
      const steps = Math.max(1, Math.ceil(dist / 0.45));
      const sdt = bdt / steps;
      for (let s = 0; s < steps && alive; s++) {
        b.x += b.vx * sdt;
        b.z += b.vz * sdt;
        for (const c of PILLARS) {
          if (Math.hypot(b.x - c.x, b.z - c.z) < c.r) {
            alive = false;
            this.fx.burst(b.x, 1.1, b.z, 0xaadddd, 4, 4, 0.25, 0.12);
            break;
          }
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
        if (Math.hypot(b.x, b.z) > ARENA_RADIUS + 3) { alive = false; break; }
        if (b.hostile && this.shield > 0 && !p.dead && Math.hypot(b.x - p.x, b.z - p.z) < 1.75) {
          // Aegis throws it back, harder
          b.hostile = false;
          b.vx *= -1.25;
          b.vz *= -1.25;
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
        if (b.hostile) {
          if (!p.dead && Math.hypot(b.x - p.x, b.z - p.z) < PLAYER_RADIUS + b.r) {
            this.hurtPlayer(b.dmg, b.debt, b.x - b.vx, b.z - b.vz, 3);
            alive = false;
          }
        } else {
          for (const e of this.enemies) {
            if (e.dead || e.spawning || b.hit.has(e)) continue;
            if (Math.hypot(b.x - e.x, b.z - e.z) < e.radius + b.r) {
              b.hit.add(e);
              const l = Math.hypot(b.vx, b.vz) || 1;
              this.damageEnemy(e, b.dmg, b.vx / l, b.vz / l, b.echo, b.pierce > 5 ? 0.5 : 1);
              if (b.pierce <= 0) { alive = false; break; }
              b.pierce--;
            }
          }
        }
      }
      b.life -= bdt;
      if (alive && b.life > 0) {
        b.mesh.position.set(b.x, 1.2, b.z);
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
          this.fx.ring(e.x, e.z, 0x6ff7ff, 3, 0.4);
          this.fx.burst(e.x, 1, e.z, 0x6ff7ff, 18, 7, 0.5, 0.2);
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
      this.fx.ring(ev.x, ev.z, 0x6ff7ff, 2.4, 0.35);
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
    if (pose.dashing && this.rng.chance(0.8)) this.fx.mote(pose.x, 0.4 + this.rng.next() * 1.3, pose.z, 0x6ff7ff, 0.2, 0.6);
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
      const mesh = this.acquireBullet(color, false, 0.9);
      mesh.position.set(x, 1.3, z);
      mesh.rotation.y = dir;
      this.bullets.push({ mesh, x, z, vx: Math.sin(dir) * speed, vz: Math.cos(dir) * speed, life: 4, dmg: damage, pierce: 0, hit: new Set(), echo: false, hostile: true, debt, r: 0.28 });
    },
    damagePlayer: (damage, debt, fx, fz, knock) => this.hurtPlayer(damage, debt, fx, fz, knock),
    spawn: (kind, x, z) => this.spawnEnemy(kind, x, z),
    announce: (title, sub) => {
      this.hud.showBanner(title, sub, true, 2200);
      if (title.startsWith('MARU') && title !== 'MARU CALLS') this.earnPower('BOSS PHASE');
    },
    shake: (a) => { this.shakeAmt = Math.max(this.shakeAmt, a); },
    playerDistanceTo: (x, z) => Math.hypot(this.p.x - x, this.p.z - z),
  };

  private spawnEnemy(kind: EnemyKind, x?: number, z?: number): Enemy {
    let sx = x;
    let sz = z;
    if (sx === undefined || sz === undefined) {
      for (let tries = 0; tries < 12; tries++) {
        const a = this.rng.next() * Math.PI * 2;
        sx = Math.cos(a) * (ARENA_RADIUS - 2);
        sz = Math.sin(a) * (ARENA_RADIUS - 2);
        if (Math.hypot(sx - this.p.x, sz - this.p.z) > 12) break;
      }
    }
    const lim = ARENA_RADIUS - 1.5;
    const r = Math.hypot(sx ?? 0, sz ?? 0);
    if (r > lim) { sx = ((sx ?? 0) * lim) / r; sz = ((sz ?? 0) * lim) / r; }
    const hpScale = 1 + 0.1 * (this.wave.n - 1);
    const e = new Enemy(kind, sx ?? 0, sz ?? 0, hpScale, this.rng);
    this.enemies.push(e);
    this.gr.scene.add(e.group);
    this.fx.ring(e.x, e.z, 0xff3b5c, kind === 'maru' ? 6 : 2.2, 0.8);
    this.fx.burst(e.x, 0.3, e.z, 0xff3b5c, kind === 'maru' ? 40 : 8, 5, 0.7, 0.2, -1);
    this.audio.spawn();
    return e;
  }

  private updateEnemies(dt: number): void {
    this.ctx.time = this.time;
    const live = this.enemies;
    for (const e of live) {
      if (!e.dead) updateEnemy(e, this.ctx, insideAny(e.x, e.z, this.riftZones) ? dt * 0.6 : dt);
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
          const wa = a.kind === 'maru' ? 0 : a.kind === 'brute' ? 0.3 : 1;
          const wb = b.kind === 'maru' ? 0 : b.kind === 'brute' ? 0.3 : 1;
          a.x -= (dx / d) * push * wa; a.z -= (dz / d) * push * wa;
          b.x += (dx / d) * push * wb; b.z += (dz / d) * push * wb;
        }
      }
      if (a.kind !== 'drone' && a.kind !== 'maru') {
        for (const c of this.walls) {
          const ax = a.x - c.x;
          const az = a.z - c.z;
          const d = Math.hypot(ax, az);
          const min = c.r + a.radius;
          if (d < min && d > 0.0001) { a.x = c.x + (ax / d) * min; a.z = c.z + (az / d) * min; }
        }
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
      m.geometry.dispose();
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

  private damageEnemy(e: Enemy, dmg: number, dirX: number, dirZ: number, echo: boolean, knock: number): void {
    if (e.dead || e.spawning || e.invuln > 0) return;
    const r = applyDamage(e.hp, dmg);
    e.hp = r.hp;
    e.flash = 1;
    e.stagger = 1;
    const heavy = e.kind === 'brute' || e.kind === 'maru';
    if (!heavy) { e.kx += dirX * 5 * knock; e.kz += dirZ * 5 * knock; }
    this.fx.spray(e.x, 1.1, e.z, dirX, dirZ, echo ? 0x6ff7ff : 0xffe0a0, 4);
    if (this.time - this.lastHitSound > 0.04) { this.audio.hit(); this.lastHitSound = this.time; }
    if (e.hp <= 0) this.killEnemy(e, echo);
  }

  private killEnemy(e: Enemy, echo: boolean): void {
    e.dead = true;
    this.corpses.push({ e, t: 0, dur: e.kind === 'maru' ? 1.4 : e.kind === 'brute' ? 0.8 : 0.55 });
    this.stats.kills++;
    if (echo) this.stats.echoKills++;
    this.awardFlow();
    const mult = scoreMultiplier(this.debt.stage()) * this.flow.multiplier();
    this.stats.score += Math.round(e.stats.score * mult * (echo ? 1.25 : 1));
    this.audio.kill();
    const big = e.kind === 'brute' || e.kind === 'maru';
    this.wreck.add(e.x, e.z, e.kind === 'maru' ? 4 : e.kind === 'brute' ? 2 : 1);
    if (big) this.stage.grass.addBurn(e.x, e.z, e.kind === 'maru' ? 3 : 1.8, 1);
    const remaining = this.enemies.filter((o) => !o.dead).length;
    if (big || (remaining === 0 && this.wave.queue.length === 0)) {
      this.finisherT = Math.max(this.finisherT, big ? 0.32 : 0.4);
      this.audio.finisher();
    }
    this.fx.burst(e.x, 1, e.z, e.kind === 'maru' ? 0xff3b5c : 0xffb347, big ? 50 : 18, big ? 11 : 7, 0.7, big ? 0.34 : 0.22);
    this.fx.burst(e.x, 1, e.z, echo ? 0x6ff7ff : 0xffffff, 8, 5, 0.5, 0.16);
    this.fx.ring(e.x, e.z, echo ? 0x6ff7ff : 0xffb347, big ? 5 : 2.4, 0.45);
    if (big) { this.shakeAmt = Math.max(this.shakeAmt, 0.5); this.hitstop = Math.max(this.hitstop, 0.08); }

    // drops: shards pay the debt down, repair cells heal
    const shardChance = e.kind === 'brute' ? 1 : e.kind === 'drone' ? 0.4 : 0.22;
    if (this.rng.chance(shardChance)) this.dropPickup('shard', e.x, e.z);
    if (this.rng.chance(e.kind === 'brute' ? 0.7 : 0.08)) this.dropPickup('heal', e.x + 0.6, e.z);
    const power = this.director.onKill(e.kind, this.time, this.wave.n, this.orbCount());
    if (power) this.dropPower(power, e.x, e.z, true);

    if (e.kind === 'maru') {
      this.stats.score += 2500;
      this.finish(true, 'robots');
      for (const o of this.enemies) {
        if (o !== e && !o.dead) {
          o.hp = 0;
          o.dead = true;
          this.corpses.push({ e: o, t: 0, dur: 0.5 });
          this.fx.burst(o.x, 1, o.z, 0xff3b5c, 16, 8, 0.6, 0.25);
        }
      }
      this.bullets.forEach((b) => this.releaseBullet(b));
      this.bullets = [];
      this.shakeAmt = 1;
      this.audio.backlash();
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
      const inArena = Math.hypot(x, z) < ARENA_RADIUS - 2;
      const clear = this.walls.every((c) => Math.hypot(x - c.x, z - c.z) > c.r + 1.2);
      if (inArena && clear) break;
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
    let dmg = raw * damageTakenMultiplier(this.debt.stage());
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

  private startWave(n: number): void {
    const def = waveComposition(n);
    this.wave = { n, def, queue: spawnQueue(def), state: 'intro', timer: 2.8, spawnT: 0 };
    this.stage.setWave(n);
    this.closeRifts();
    const t = WAVE_TITLES[n];
    this.hud.showBanner(def.isBoss ? 'MARU' : `WAVE ${n} · ${t.title}`, t.sub, def.isBoss, 2600);
    this.audio.waveStart(def.isBoss);
  }

  private updateWaves(dt: number): void {
    const w = this.wave;
    if (this.ending) return;
    if (w.state === 'intro') {
      w.timer -= dt;
      if (w.timer <= 0) { w.state = 'fight'; w.spawnT = 0; }
    } else if (w.state === 'fight') {
      w.spawnT -= dt;
      const alive = this.enemies.length;
      const cap = w.def.isBoss ? 9 : 12 + w.n;
      if (w.queue.length > 0 && alive < cap && w.spawnT <= 0) {
        const kind = w.queue.shift()!;
        this.spawnEnemy(kind);
        w.spawnT = kind === 'maru' ? 2.5 : 0.6;
      }
      if (w.queue.length === 0 && alive === 0) this.waveCleared();
    } else {
      w.timer -= dt;
      if (w.timer <= 0) this.startWave(w.n + 1);
    }
  }

  private waveCleared(): void {
    const w = this.wave;
    this.wavesCleared = w.n;
    w.state = 'clear';
    w.timer = 5;
    this.p.hp = Math.min(PLAYER_MAX_HP, this.p.hp + 25);
    this.debt.reduce(15);
    this.stats.score += 250 * w.n;
    this.audio.waveClear();
    this.mendDome();
    this.earnPower('WAVE CLEAR');
    this.hud.showBanner(`WAVE ${w.n} CLEAR`, CLEAR_LINES[w.n] ?? '', false, 3200);
    const unlocked = WEAPON_ORDER.find((id) => WEAPONS[id].unlockAfterWave === w.n);
    window.setTimeout(() => this.hud.toast(unlocked ? `${WEAPONS[unlocked].name} ONLINE · ${this.tapWord} ${WEAPONS[unlocked].key}` : 'TIME SETTLES · +25 HP · DEBT −15', 3200), 400);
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

    // camera
    const title = this.phase === 'title';
    let tx = p.x;
    let tz = p.z;
    if (!title && this.phase !== 'ended') {
      tx += clamp((this.aimPoint.x - p.x) * 0.12, -2.5, 2.5) + this.kickX;
      tz += clamp((this.aimPoint.z - p.z) * 0.12, -2.5, 2.5) + this.kickZ;
    }
    this.camTarget.x += (tx - this.camTarget.x) * damp(5, raw);
    this.camTarget.z += (tz - this.camTarget.z) * damp(5, raw);
    const shake = this.shakeAmt * 0.45 + (stage >= 3 ? 0.04 : 0);
    let ox = 0;
    let oz = 18.5;
    let oy = 12.5;
    if (title) {
      const a = this.clock * 0.15;
      ox = Math.sin(a) * 2.5 + 2.4;
      oz = 8.5;
      oy = 3.4;
      this.camTarget.set(-2.4, 0, 0);
    }
    if (this.debugCloseup && !title) { ox = 3.2; oy = 2.4; oz = 5.6; }
    gr.camera.position.set(
      this.camTarget.x + ox + (Math.random() - 0.5) * shake,
      oy + (Math.random() - 0.5) * shake * 0.6,
      this.camTarget.z + oz + (Math.random() - 0.5) * shake,
    );
    gr.camera.lookAt(this.camTarget.x, title ? 1.2 : this.debugCloseup ? 1.0 : 0.5, this.camTarget.z - (title || this.debugCloseup ? 0 : 0.5));
    gr.camera.updateMatrixWorld();

    // world
    const kd = Math.exp(-9 * raw);
    this.kickX *= kd;
    this.kickZ *= kd;
    this.stage.follow(p.x, p.z);
    this.stage.update(raw, this.clock, this.displayDebt, stage, this.inst, this.domeUses, this.collectPushers());
    gr.setBloom(0.38 + this.displayDebt * 0.45 + this.backlashFx * 1.2 + this.stage.pulseAmount * 0.5);
    const glitch = [0, 0.02, 0.1, 0.26][stage] + this.glitchSpike * 0.7 + (Math.random() < 0.004 * stage ? 0.5 : 0);
    this.dilateFx += ((this.powers.isActive('dilation') ? 1 : 0) - this.dilateFx) * damp(5, raw);
    this.pushHaunt(Math.min(glitch, 0.9));
    this.shieldFx.update(raw, this.clock, p.x, p.z, this.shield > 0 && this.phase !== 'title', this.shield / SHIELD_HP);
    // the camera widens with speed and tightens when time slows
    const fovTarget = 50 + (this.powers.isActive('slipstream') ? 5 : 0) + (p.dashT > 0 ? 3 : 0) - this.dilateFx * 3;
    if (Math.abs(gr.camera.fov - fovTarget) > 0.02) {
      gr.camera.fov += (fovTarget - gr.camera.fov) * damp(7, raw);
      gr.camera.updateProjectionMatrix();
    }

    // hud
    if (this.phase === 'playing' || this.phase === 'paused') {
      const boss = this.enemies.find((e) => e.kind === 'maru' && !e.dead);
      const w = this.arsenal.current;
      this.hud.update({
        hp: p.hp, maxHp: PLAYER_MAX_HP, dash01: 1 - clamp(p.dashCd / this.dashCdMax, 0, 1),
        powers: this.powerChips(), flow: this.flow.count >= 2 ? { count: this.flow.count, frac: this.flow.fraction(), mult: this.flow.multiplier() } : null,
        wave: this.wave.n, hostiles: this.enemies.length + this.wave.queue.length, score: this.stats.score,
        mult: scoreMultiplier(stage), best: Math.max(this.best, this.stats.score), debt: this.debt.value, stage,
        weapon: w, ammo01: w ? this.arsenal.ammo / WEAPONS[w].maxAmmo : 0, wavesCleared: this.wavesCleared,
        boss: boss ? { name: ENEMY_NAMES.maru, hp01: boss.hp / boss.maxHp } : null,
      });
      this.hud.setHurt(this.hurtFx * 0.9 + (p.hp < 30 ? 0.25 + 0.15 * Math.sin(this.clock * 7) : 0));
      this.hud.setBacklash(this.backlashFx);
      const empty = !this.arsenal.current;
      this.crosshair.classList.toggle('empty', empty);
      this.touch.update({ weapon: w, ammo01: w ? this.arsenal.ammo / WEAPONS[w].maxAmmo : 0, wavesCleared: this.wavesCleared, dash01: 1 - clamp(p.dashCd / this.dashCdMax, 0, 1) });
      this.audio.update(stage, p.hp < 30);
    } else if (this.phase === 'title') {
      this.audio.update(0, false);
    }
    this.crosshair.style.transform = `translate(${this.input.mouseX}px, ${this.input.mouseY}px)`;
    this.crosshair.style.left = '0';
    this.crosshair.style.top = '0';
  }

  /** Everything that moves through the grass parts it. */
  private collectPushers(): Pusher[] {
    const p = this.p;
    const out: Pusher[] = [{ x: p.x, z: p.z, r: p.dashT > 0 ? 3.4 : 2.0, s: 1 }];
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
    // time rifts: turn each one into a screen-space ellipse for the distortion pass
    for (let i = 0; i < MAX_RIFT_FX; i++) {
      const r = this.rifts[i];
      if (!r || r.strength < 0.02) { gr.haunt.setRift(i, 0.5, 0.5, 0.01, 0.01, 0); continue; }
      this.tmpV.set(r.x, 1.3, r.z).project(cam);
      if (this.tmpV.z > 1) { gr.haunt.setRift(i, 0.5, 0.5, 0.01, 0.01, 0); continue; }
      const cx = this.tmpV.x * 0.5 + 0.5;
      const cy = this.tmpV.y * 0.5 + 0.5;
      this.tmpV.set(r.x + r.r * 1.15, 1.3, r.z).project(cam);
      const rx = Math.abs(this.tmpV.x * 0.5 + 0.5 - cx);
      gr.haunt.setRift(i, cx, cy, rx, rx * hp.aspect * 0.9, r.strength);
    }
  }

  // =====================================================================
  // the world answers back: glass, rifts, the Dome, pizza
  // =====================================================================

  private rebuildWalls(): void {
    this.walls = [...PILLARS];
    for (const sp of this.stage.spires) if (sp.solid) this.walls.push({ x: sp.x, z: sp.z, r: SPIRE_RADIUS + 0.05 });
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
    for (const sp of this.stage.spires) {
      const ev = sp.update(dt, 1);
      const ddx = Math.abs(sp.x - this.p.x);
      const ddz = sp.z - this.p.z;
      sp.setOccluding(ddx < 2.6 && ddz > -0.5 && ddz < 9, dt);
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

  private spawnRift(): void {
    const p = this.p;
    for (let i = 0; i < 24; i++) {
      const a = this.rng.next() * Math.PI * 2;
      const rad = 5 + this.rng.next() * 11;
      const x = Math.cos(a) * rad;
      const z = Math.sin(a) * rad;
      const r = 3.2;
      if (Math.hypot(x - p.x, z - p.z) < 6) continue;
      if (this.walls.some((c) => Math.hypot(x - c.x, z - c.z) < c.r + r + 0.4)) continue;
      if (this.rifts.some((o) => !o.isClosing && Math.hypot(x - o.x, z - o.z) < 8)) continue;
      const rift = new RiftVisual(x, z, r);
      this.rifts.push(rift);
      this.gr.scene.add(rift.group);
      this.audio.telegraph();
      return;
    }
  }

  /** Rifts open from wave 2, more of them as the world frays; stepping in slows everything but you. */
  private updateRifts(dt: number): void {
    const canOpen = !this.ending && this.wave.state !== 'clear';
    if (canOpen) {
      const open = this.rifts.filter((r) => !r.isClosing).length;
      const want = riftCount(this.wave.n, this.inst);
      if (open < want && this.wave.state === 'fight') this.spawnRift();
    }
    for (const r of this.rifts) r.update(dt, this.clock);
    this.rifts = this.rifts.filter((r) => {
      if (!r.done) return true;
      this.gr.scene.remove(r.group);
      r.dispose();
      return false;
    });
    this.riftZones = this.rifts.filter((r) => !r.isClosing && r.strength > 0.5).map((r) => ({ x: r.x, z: r.z, r: r.r }));
    const inside = !this.p.dead && insideAny(this.p.x, this.p.z, this.riftZones);
    this.riftIn += ((inside ? 1 : 0) - this.riftIn) * damp(6, dt);
    for (const r of this.rifts) {
      if (r.isClosing || !this.rng.chance(0.7)) continue;
      const a = this.rng.next() * Math.PI * 2;
      const rad = r.r * (0.35 + this.rng.next() * 0.65);
      this.fx.mote(r.x + Math.cos(a) * rad, 0.2 + this.rng.next() * 2.2, r.z + Math.sin(a) * rad, this.rng.chance(0.5) ? 0x7fe6ff : 0xc88cff, 0.14, 1.1);
    }
  }

  /** The Mend Dome breathes: a shockwave across the city, rifts calm, the sky brightens. */
  private mendDome(): void {
    this.domeUses++;
    this.stage.pulse();
    this.audio.domePulse();
    this.closeRifts();
    this.fx.ring(this.p.x, this.p.z, 0xffd27a, 26, 1.6);
    this.shakeAmt = Math.max(this.shakeAmt, 0.3);
  }

  // ---- hidden pizza (Pizzarophuges easter eggs) ----

  private placePizzas(): void {
    for (const pz of this.pizzas) this.gr.scene.remove(pz.obj);
    this.pizzas = [];
    this.pizzaFound = 0;
    const spots = [...PIZZA_SPOTS];
    for (let i = spots.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng.next() * (i + 1));
      [spots[i], spots[j]] = [spots[j], spots[i]];
    }
    for (const s of spots.slice(0, 5)) {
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
        this.hud.toast(`PIZZA SLICE ${this.pizzaFound}/5 · +500`, 2200);
        if (this.pizzaFound === 5) {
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
  debugApi(): Record<string, unknown> {
    return {
      game: this,
      addDebt: (n: number) => this.addDebt(n),
      setDebt: (n: number) => { this.debt.value = n; },
      skipTo: (n: number) => { this.wavesCleared = n - 1; this.enemies.forEach((e) => { e.dead = true; this.gr.scene.remove(e.group); }); this.startWave(n); },
      kill: () => this.hurtPlayer(9999, 0, 0, 0, 0),
      givePower: (id: PowerUpId) => this.grantPower(id, this.p.x, this.p.z),
      dropPower: (id: PowerUpId, dx = 3, dz = -3) => this.dropPower(id, this.p.x + dx, this.p.z + dz),
      shatter: (i = 0) => { const sp = this.stage.spires[i]; if (sp) this.shatterSpire(sp, sp.x + 1, sp.z + 1, -0.7, -0.7); },
      pulse: () => this.mendDome(),
      pizzas: () => this.pizzas.map((q) => ({ x: q.x, z: q.z, got: q.got })),
      teleport: (x: number, z: number) => { this.p.x = x; this.p.z = z; },
      closeup: (v: boolean) => { this.debugCloseup = v; },
      hurt: () => this.hurtPlayer(5, 0, this.p.x, this.p.z - 2, 2),
      pullBoss: () => { const b = this.enemies.find((e) => e.kind === 'maru'); if (b) { b.x = this.p.x + 1; b.z = this.p.z - 8; } },
      damageBoss: (n: number) => { const b = this.enemies.find((e) => e.kind === 'maru'); if (b) this.damageEnemy(b, n, 0, 1, false, 0); },
      state: () => ({ phase: this.phase, hp: this.p.hp, debt: this.debt.value, enemies: this.enemies.length, wave: this.wave.n, score: this.stats.score, backlashes: this.debt.backlashes, echoShots: this.stats.echoShots, echoStrikes: this.stats.echoStrikes, time: this.time, powers: this.powers.active(), flow: this.flow.count, shield: Math.round(this.shield), powerups: this.stats.powerups, orbs: this.orbCount(), echoAlpha: +this.echoAlpha.toFixed(2), rifts: this.rifts.length, riftIn: +this.riftIn.toFixed(2), inst: +this.inst.toFixed(2), domeUses: this.domeUses, spires: this.stage.spires.map((q) => q.state.phase), shattered: this.stats.shattered, pizza: this.pizzaFound }),
    };
  }
}

void ENEMY_STATS;
