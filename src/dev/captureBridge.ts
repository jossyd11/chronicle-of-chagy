/**
 * Capture bridge for CHAGY Studio (tools/studio). Loaded only when the build sets
 * `VITE_CAPTURE=1` AND the page is opened with `?capture=1` (see src/app.ts). Production builds
 * never set the flag, so this module and its chunk are compiled out of them.
 *
 * The studio's Director drives time itself (it replaces requestAnimationFrame, performance.now,
 * Date.now, timers and Math.random before the page loads) and calls `beforeFrame` once per
 * virtual frame. This module only knows the game: it stages a shot, plays its scripted input and
 * camera, measures where the cast is on screen, and renders isolation and mask passes.
 *
 * Nothing here changes game rules. It uses the same entry points as the `?debug` API plus a few
 * internal fields, read through a loose interface so the game classes stay untouched.
 */
import * as THREE from 'three';
import type { Game } from '../game/Game';

type V3 = [number, number, number];

export interface ShotCamera {
  mode: 'follow' | 'closeup' | 'orbit' | 'path';
  yaw?: number;
  radius?: number;
  height?: number;
  lookHeight?: number;
  from?: number;
  to?: number;
  keys?: { t: number; pos: V3; look: V3 }[];
  /** Offsets in CHAGY's frame (default): +z behind him, -z in front, +x his right. false = world axes. */
  relative?: boolean;
  /** Portrait frames: how far the look target turns toward CHAGY (0..1, default 0.9; false = off). */
  portraitLook?: number | false;
  /** Portrait shots with more than one character: camera distance multiplier (default 1.45). */
  portraitPullback?: number;
  /** Path cameras: measure offsets from this cast member's live position instead of CHAGY's. */
  subject?: string;
}

export interface ShotSetupStep {
  do: string;
  [k: string]: unknown;
}

export interface ShotAction {
  at: number;
  do: string;
  [k: string]: unknown;
}

export interface ShotSpec {
  durationSec?: number;
  cast?: { id: string; role: string }[];
  seed?: number;
  location?: { x: number; z: number };
  timeOfDay?: number;
  weather?: { rain: number; dust: number; wet?: number } | null;
  storm?: string | null;
  quality?: 'low' | 'medium' | 'high';
  hud?: boolean;
  /** Keep transient banners and toasts on screen with the HUD (default: hidden for clean screenshots). */
  hudBanners?: boolean;
  setup?: ShotSetupStep[];
  actions?: ShotAction[];
  camera?: ShotCamera;
  isolate?: false | 'chagy' | 'pako' | 'squirrel';
  /** false = isolation and masks keep the body only, dropping see-through effects (e.g. PAKO's shield dome). */
  effects?: boolean;
  background?: string;
  /** Setup offsets in world axes instead of CHAGY's frame. */
  worldOffsets?: boolean;
}

export interface ScreenBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Fraction of the frame the box covers after clipping to the frame, 0..1. */
  area: number;
  inFrame: boolean;
}

/** The internals the bridge reads. Kept loose on purpose: the bridge must not force changes in Game. */
interface Internals {
  phase: string;
  p: { x: number; z: number; aim: number; hp: number; invuln: number; dead: boolean };
  gr: { scene: THREE.Scene; camera: THREE.PerspectiveCamera; renderer: THREE.WebGLRenderer; resize(): void };
  input: {
    mouseX: number;
    mouseY: number;
    mouseDown: boolean;
    touchMode: boolean;
    virtualPress(code: string): void;
    virtualRelease(code: string): void;
    reset(): void;
  };
  rng: { reseed(seed: number): void };
  chagy: { root: THREE.Object3D };
  enemies: { x: number; z: number; dead: boolean; group: THREE.Object3D; kind?: string; stats?: { kind?: string } }[];
  squadActors: Map<string, { root: THREE.Object3D }>;
  squad: { getRoster(): { rosterId: string; variantId: string }[] };
  pako: { x: number; z: number; thawT: number | null; rosterId: string | null; actor: { root: THREE.Object3D } } | null;
  vehicles: { st: { x: number; z: number } }[];
  debugCam: [number, number, number, number, number, number] | null;
  debugCloseup: boolean;
  debugCloseupYaw: number;
  startRun(): void;
  applyQuality(q: string, save?: boolean): void;
  spawnPakoBubble(at?: { x: number; z: number }, quick?: boolean): void;
  pakoJoins(k: unknown): void;
  materialize(id: string): void;
  debugApi(): Record<string, (...a: never[]) => unknown>;
}

const DT_GUARD = 1e-6;
/** Layer used to draw only the isolated cast member. */
const ISO_LAYER = 30;

class CaptureBridge {
  private readonly g: Internals;
  private readonly api: Record<string, (...a: unknown[]) => unknown>;
  private shot: ShotSpec | null = null;
  /** False during warm-up: the world settles, the camera follows, the timeline waits. */
  private rolling = false;
  /** CHAGY's facing when the shot was staged; camera offsets are measured in this frame. */
  private yaw0 = 0;
  private t = 0;
  private held = new Map<string, number>();
  private fireUntil = -1;
  private aimTarget: 'nearest' | { dx: number; dz: number } | null = null;
  private done = new Set<number>();
  private iso: { who: string; bg: THREE.Color } | null = null;
  /** Keep see-through effect meshes in isolation and masks (shot "effects", default true). */
  private keepEffects = true;
  private readonly box = new THREE.Box3();
  private readonly v = new THREE.Vector3();

  constructor(game: Game) {
    this.g = game as unknown as Internals;
    this.api = this.g.debugApi() as unknown as Record<string, (...a: unknown[]) => unknown>;
    this.hookRender();
  }

  /** True once the title screen is up (models that load later are awaited by the Director). */
  ready(): boolean {
    const b = document.getElementById('btn-start') as HTMLButtonElement | null;
    return !!b && !b.disabled;
  }

  phase(): string {
    return this.g.phase;
  }

  /** Stages a shot: a fresh run, fixed seeds, place, time, weather, cast and props. */
  stage(shot: ShotSpec): { ok: true; notes: string[] } {
    const g = this.g;
    const notes: string[] = [];
    this.restoreIsolation();
    this.shot = shot;
    this.rolling = false;
    this.t = 0;
    this.held.clear();
    this.done.clear();
    this.fireUntil = -1;
    this.aimTarget = null;
    if (g.phase !== 'playing') g.startRun();
    g.input.reset();
    g.input.touchMode = false;
    g.applyQuality(shot.quality ?? 'high', false);
    const seed = (shot.seed ?? 1) >>> 0;
    g.rng.reseed(seed);
    this.api.stormSeed(seed ^ 0x5f3759df);
    // a shot is film, not a fight to the death: CHAGY cannot be killed while it rolls
    g.p.invuln = 1e9;
    if (shot.location) this.api.teleport(shot.location.x, shot.location.z);
    this.yaw0 = g.p.aim;
    if (shot.timeOfDay !== undefined) this.api.setTime(shot.timeOfDay);
    if (shot.weather) this.api.weather(shot.weather.rain, shot.weather.dust, shot.weather.wet ?? shot.weather.rain);
    if (shot.storm) this.api.storm(shot.storm);
    for (const step of shot.setup ?? []) {
      try {
        this.setupStep(step, notes);
      } catch (e) {
        notes.push(`setup ${step.do} failed: ${String(e)}`);
      }
    }
    this.hud(shot.hud ?? false, shot.hudBanners ?? false);
    this.applyCamera();
    if (shot.isolate) {
      this.api.clearRifts();
      (g as unknown as { riftT: number }).riftT = 1e9;
      this.isolate(shot.isolate, shot.background ?? '#000000');
    }
    this.keepEffects = shot.effects !== false;
    return { ok: true, notes };
  }

  /** A shot offset (x right, z behind CHAGY) in world axes, unless the shot uses world offsets. */
  private rel(lx: number, lz: number): [number, number] {
    if (this.shot?.worldOffsets) return [lx, lz];
    const fx = Math.sin(this.yaw0), fz = Math.cos(this.yaw0);
    return [lx * fz - lz * fx, -lx * fx - lz * fz];
  }

  private setupStep(s: ShotSetupStep, notes: string[]): void {
    const g = this.g;
    const raw = (k: string, d = 0): number => (typeof s[k] === 'number' ? (s[k] as number) : d);
    // dx/dz are in CHAGY's frame: -dz is in front of him, +dx his right
    const off = (ddx: number, ddz: number): [number, number] => this.rel(raw('dx', ddx), raw('dz', ddz));
    const n = (k: string, d = 0): number => raw(k, d);
    switch (s.do) {
      case 'weapon':
        g.materialize(String(s.id ?? 'pistol'));
        break;
      case 'spawn': {
        const [x, z] = off(0, -10);
        this.api.spawn(String(s.kind ?? 'scrapper'), x, z, String(s.mode ?? 'hunt'));
        break;
      }
      case 'squirrel': {
        const [x, z] = off(3, 2);
        this.api.joinSquad(String(s.variant ?? 'prime'), x, z);
        break;
      }
      case 'pako': {
        const state = String(s.state ?? 'squad');
        const [ox, oz] = off(3, -3);
        const at = { x: g.p.x + ox, z: g.p.z + oz };
        if (!g.pako) g.spawnPakoBubble(at, true);
        if (g.pako) {
          g.pako.x = at.x;
          g.pako.z = at.z;
          if (state === 'thaw') g.pako.thawT = 0;
          if (state === 'squad' && !g.pako.rosterId) g.pakoJoins(g.pako);
        } else notes.push('PAKO could not be placed');
        break;
      }
      case 'enter':
        this.api.enter(n('vehicle'));
        break;
      case 'pakoRide':
        if (!this.api.pakoRide(n('vehicle', 1))) notes.push('PAKO ride refused (needs PAKO in the squad and a free vehicle)');
        break;
      case 'rift': {
        const [x, z] = off(0, -8);
        this.api.spawnRift(g.p.x + x, g.p.z + z, true);
        break;
      }
      case 'fire': {
        const [x, z] = off(0, -4);
        this.api.fire(g.p.x + x, g.p.z + z, n('r', 2), n('heat', 1));
        break;
      }
      case 'tornado': {
        const [x, z] = off(0, -30);
        this.api.tornado(x, z);
        break;
      }
      case 'lightning': {
        const [x, z] = off(0, -12);
        this.api.lightning(x, z);
        break;
      }
      case 'power':
        this.api.givePower(String(s.id ?? 'echo'));
        break;
      case 'scenic':
        this.api.scenicShot(s.on !== false);
        break;
      case 'gunship':
        this.api.gunshipAt(n('t', 0));
        break;
      default:
        notes.push(`unknown setup step "${s.do}"`);
    }
  }

  /** Starts the shot's timeline (actions, camera path, fire) from t = 0. */
  roll(): void {
    this.rolling = true;
    this.t = 0;
  }

  /** Called by the Director before every virtual frame, with that frame's game-time step. */
  beforeFrame(dtSec: number): void {
    const shot = this.shot;
    if (!shot) return;
    this.g.p.invuln = 1e9;
    if (!this.rolling) {
      this.aim({ dx: Math.sin(this.yaw0) * 8, dz: Math.cos(this.yaw0) * 8 });
      this.applyCamera();
      return;
    }
    const g = this.g;
    const t = this.t;
    (shot.actions ?? []).forEach((a, i) => {
      if (this.done.has(i) || a.at > t + DT_GUARD) return;
      this.done.add(i);
      this.runAction(a);
    });
    for (const [code, until] of this.held) {
      if (t >= until) {
        g.input.virtualRelease(code);
        this.held.delete(code);
      }
    }
    g.input.mouseDown = t < this.fireUntil;
    // the game aims at the cursor every frame: hold it straight ahead unless the shot aims elsewhere
    this.aim(this.aimTarget ?? { dx: Math.sin(this.yaw0) * 8, dz: Math.cos(this.yaw0) * 8 });
    this.applyCamera();
    this.t += dtSec;
  }

  private runAction(a: ShotAction): void {
    const g = this.g;
    const num = (k: string, d = 0): number => (typeof a[k] === 'number' ? (a[k] as number) : d);
    switch (a.do) {
      case 'key':
      case 'tap': {
        const code = String(a.code);
        g.input.virtualPress(code);
        this.held.set(code, this.t + (a.do === 'tap' ? 0.05 : num('hold', 0.5)));
        break;
      }
      case 'fire':
        this.fireUntil = this.t + num('hold', 0.5);
        if (!this.aimTarget) this.aimTarget = 'nearest';
        break;
      case 'aim':
        if (a.target === 'nearest' || a.target === undefined) this.aimTarget = 'nearest';
        else { const [x, z] = this.rel(num('dx'), num('dz', -6)); this.aimTarget = { dx: x, dz: z }; }
        break;
      case 'weapon':
        g.materialize(String(a.id ?? 'pistol'));
        break;
      default:
        // every setup step can also be cued on the timeline (lightning, spawn, tornado ...)
        this.setupStep(a as unknown as ShotSetupStep, []);
    }
  }

  private aim(target: 'nearest' | { dx: number; dz: number }): void {
    const g = this.g;
    let dx = Math.sin(g.p.aim), dz = Math.cos(g.p.aim), dist = 6;
    if (target === 'nearest') {
      let best = Infinity;
      for (const e of g.enemies) {
        if (e.dead) continue;
        const d = Math.hypot(e.x - g.p.x, e.z - g.p.z);
        if (d < best) { best = d; dx = (e.x - g.p.x) / Math.max(1e-6, d); dz = (e.z - g.p.z) / Math.max(1e-6, d); dist = d; }
      }
    } else {
      dist = Math.max(1e-6, Math.hypot(target.dx, target.dz));
      dx = target.dx / dist;
      dz = target.dz / dist;
    }
    // The game aims at whatever ground point is under the cursor. Pick a point along the wanted
    // direction that is in front of the camera and on screen (a point behind the camera would
    // project mirrored and turn CHAGY around).
    const cam = g.gr.camera;
    cam.updateMatrixWorld();
    const W = window.innerWidth, H = window.innerHeight;
    for (const r of [dist, 6, 4, 2.5, 1.6, 1.0, 0.6, 0.35]) {
      this.v.set(g.p.x + dx * r, 0.05, g.p.z + dz * r);
      const view = this.v.clone().applyMatrix4(cam.matrixWorldInverse);
      if (view.z > -0.3) continue;
      this.v.project(cam);
      const sx = ((this.v.x + 1) / 2) * W, sy = ((1 - this.v.y) / 2) * H;
      if (sx < 0 || sx > W || sy < 0 || sy > H) continue;
      g.input.mouseX = sx;
      g.input.mouseY = sy;
      return;
    }
  }

  private applyCamera(): void {
    const g = this.g;
    const c = this.shot?.camera;
    g.debugCloseup = false;
    g.debugCam = null;
    if (!c || c.mode === 'follow') return;
    let px = g.p.x;
    let pz = g.p.z;
    // a supporting character as the subject: follow its live position (it walks to its squad slot)
    const subj = c.subject && c.subject !== 'chagy' ? this.castRoots()[c.subject]?.[0] : undefined;
    if (subj) {
      subj.getWorldPosition(this.v);
      px = this.v.x;
      pz = this.v.z;
    }
    const rel = c.relative !== false;
    // CHAGY faces his aim vector (sin aim, cos aim); local +z is behind him
    const fx = Math.sin(this.yaw0), fz = Math.cos(this.yaw0);
    // local (x right, z behind) to world; identity when the shot asks for world axes
    const wx = (lx: number, lz: number): number => (rel ? lx * fz - lz * fx : lx);
    const wz = (lx: number, lz: number): number => (rel ? -lx * fx - lz * fz : lz);
    if (c.mode === 'closeup') {
      g.debugCloseup = true;
      g.debugCloseupYaw = c.yaw ?? 0.52;
      return;
    }
    if (c.mode === 'orbit') {
      const dur = Math.max(0.001, this.totalDuration());
      const k = Math.min(1, this.t / dur);
      const a = (c.from ?? 0) + ((c.to ?? Math.PI / 2) - (c.from ?? 0)) * k;
      const r = c.radius ?? 6;
      const lx = Math.sin(a) * r, lz = Math.cos(a) * r;
      g.debugCam = [px + wx(lx, lz), c.height ?? 2.2, pz + wz(lx, lz), px, c.lookHeight ?? 1.1, pz];
      return;
    }
    const keys = c.keys ?? [];
    if (!keys.length) return;
    let i = 0;
    while (i < keys.length - 1 && keys[i + 1].t <= this.t) i++;
    const a = keys[i];
    const b = keys[Math.min(i + 1, keys.length - 1)];
    const span = b.t - a.t;
    const k = span > 0 ? Math.min(1, Math.max(0, (this.t - a.t) / span)) : 0;
    const e = k * k * (3 - 2 * k);
    const lerp = (x: number, y: number): number => x + (y - x) * e;
    // portrait + several characters: pull the camera back so the whole cast fits the narrow frame
    const pull = window.innerWidth < window.innerHeight && (this.shot?.cast?.length ?? 1) > 1 ? (c.portraitPullback ?? 1.45) : 1;
    const cx = lerp(a.pos[0], b.pos[0]) * pull, cz = lerp(a.pos[2], b.pos[2]) * pull;
    const lx = lerp(a.look[0], b.look[0]), lz = lerp(a.look[2], b.look[2]);
    let tx = px + wx(lx, lz), ty = lerp(a.look[1], b.look[1]), tz = pz + wz(lx, lz);
    // portrait frames are narrow: turn the camera toward CHAGY so he stays in frame (per-aspect rule)
    if (window.innerWidth < window.innerHeight && c.portraitLook !== false) {
      const k2 = typeof c.portraitLook === 'number' ? c.portraitLook : 0.9;
      tx += (px - tx) * k2; ty += (1.1 - ty) * k2; tz += (pz - tz) * k2;
    }
    g.debugCam = [px + wx(cx, cz), lerp(a.pos[1], b.pos[1]), pz + wz(cx, cz), tx, ty, tz];
  }

  private totalDuration(): number {
    return this.shot?.durationSec ?? 3;
  }

  /** Shows or hides the HUD and every on-screen panel. */
  hud(on: boolean, banners = false): void {
    document.body.classList.toggle('capture-no-hud', !on);
    document.body.classList.toggle('capture-clean-hud', on && !banners);
    let st = document.getElementById('capture-style');
    if (!st) {
      st = document.createElement('style');
      st.id = 'capture-style';
      st.textContent = 'body.capture-no-hud > *:not(canvas):not(#capture-style){visibility:hidden!important} body.capture-clean-hud #banner, body.capture-clean-hud #toast, body.capture-clean-hud #dialogue{visibility:hidden!important}';
      document.head.appendChild(st);
    }
  }

  /** Root objects for each cast member currently in the world. */
  castRoots(): Record<string, THREE.Object3D[]> {
    const g = this.g;
    const out: Record<string, THREE.Object3D[]> = { chagy: [g.chagy.root], pako: [], 'hedonistic-squirrel': [] };
    const roster = g.squad.getRoster();
    for (const m of roster) {
      const a = g.squadActors.get(m.rosterId);
      if (!a) continue;
      (m.variantId === 'pako' ? out.pako : out['hedonistic-squirrel']).push(a.root);
    }
    if (g.pako && !g.pako.rosterId) out.pako.push(g.pako.actor.root);
    return out;
  }

  /** Screen-space box of a set of objects, in pixels, clipped to the frame. */
  screenBox(objs: THREE.Object3D[]): ScreenBox | null {
    const cam = this.g.gr.camera;
    cam.updateMatrixWorld();
    const W = window.innerWidth;
    const H = window.innerHeight;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    let any = false;
    for (const o of objs) {
      if (!o.visible) continue;
      this.box.setFromObject(o);
      if (this.box.isEmpty()) continue;
      const { min, max } = this.box;
      for (let i = 0; i < 8; i++) {
        this.v.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z);
        const behind = this.v.clone().applyMatrix4(cam.matrixWorldInverse).z > 0;
        if (behind) continue;
        this.v.project(cam);
        const sx = ((this.v.x + 1) / 2) * W;
        const sy = ((1 - this.v.y) / 2) * H;
        x0 = Math.min(x0, sx); y0 = Math.min(y0, sy); x1 = Math.max(x1, sx); y1 = Math.max(y1, sy);
        any = true;
      }
    }
    if (!any) return null;
    const cx0 = Math.max(0, x0), cy0 = Math.max(0, y0), cx1 = Math.min(W, x1), cy1 = Math.min(H, y1);
    const inFrame = cx1 > cx0 && cy1 > cy0;
    const area = inFrame ? ((cx1 - cx0) * (cy1 - cy0)) / (W * H) : 0;
    return { x0, y0, x1, y1, area, inFrame };
  }

  /** Where each cast member and the enemies are on screen this frame. */
  measure(): { w: number; h: number; t: number; cast: Record<string, ScreenBox | null>; enemiesOnScreen: number; enemiesAlive: number; phase: string; rig: { aim: number; yaw0: number; player: number[]; cam: number[] } } {
    const roots = this.castRoots();
    const cast: Record<string, ScreenBox | null> = {};
    for (const [id, objs] of Object.entries(roots)) cast[id] = objs.length ? this.screenBox(objs) : null;
    let on = 0;
    let alive = 0;
    for (const e of this.g.enemies) {
      if (e.dead) continue;
      alive++;
      const b = this.screenBox([e.group]);
      if (b?.inFrame) on++;
    }
    const c = this.g.gr.camera.position;
    return { w: window.innerWidth, h: window.innerHeight, t: this.t, cast, enemiesOnScreen: on, enemiesAlive: alive, phase: this.g.phase,
      rig: { aim: +this.g.p.aim.toFixed(3), yaw0: +this.yaw0.toFixed(3), player: [+this.g.p.x.toFixed(2), +this.g.p.z.toFixed(2)], cam: [+c.x.toFixed(2), +c.y.toFixed(2), +c.z.toFixed(2)] } };
  }

  /** The WebGL canvas as an image (call in the same task as the frame that drew it). */
  grab(type = 'image/png', quality = 0.95): string {
    return this.g.gr.renderer.domElement.toDataURL(type, quality);
  }

  /** Isolation: only one cast member (plus lights) is drawn, on a flat background (logo and mark captures). */
  isolate(who: 'chagy' | 'pako' | 'squirrel', bg: string): void {
    this.iso = { who: who === 'squirrel' ? 'hedonistic-squirrel' : who, bg: new THREE.Color(bg) };
  }

  private restoreIsolation(): void {
    this.iso = null;
  }

  /** Wraps the game's render call once: isolation is applied right before drawing and undone after. */
  private hookRender(): void {
    const gr = this.g.gr as unknown as { render(): void };
    const orig = gr.render.bind(gr);
    gr.render = () => {
      const iso = this.iso;
      if (!iso) { orig(); return; }
      const scene = this.g.gr.scene;
      const cam = this.g.gr.camera;
      const keep = this.castRoots()[iso.who] ?? [];
      for (const k of keep) k.traverse((o) => { if (this.isEffect(o)) o.layers.disable(ISO_LAYER); else o.layers.enable(ISO_LAYER); });
      scene.traverse((o) => { if ((o as THREE.Light).isLight) o.layers.enable(ISO_LAYER); });
      const bg = scene.background, fog = scene.fog, mask = cam.layers.mask;
      scene.background = iso.bg;
      scene.fog = null;
      cam.layers.set(ISO_LAYER);
      try { orig(); } finally {
        cam.layers.mask = mask;
        scene.background = bg;
        scene.fog = fog;
      }
    };
  }

  /** A see-through effect mesh (transparent, no depth write), skipped when the shot sets effects:false. */
  private isEffect(o: THREE.Object3D): boolean {
    if (this.keepEffects || !(o as THREE.Mesh).isMesh) return false;
    const m = (o as THREE.Mesh).material;
    const mats = Array.isArray(m) ? m : [m];
    return mats.some((x) => x.transparent && !x.depthWrite);
  }

  /**
   * A white-on-black mask of one cast member, rendered from the current camera straight after
   * the normal frame. Used for aura overlays, cut-outs and the exact on-screen share.
   */
  mask(who: string): string {
    const g = this.g;
    const roots = this.castRoots()[who] ?? [];
    const keepSet = new Set<THREE.Object3D>();
    for (const k of roots) k.traverse((o) => { if (!this.isEffect(o)) keepSet.add(o); });
    const scene = g.gr.scene;
    const r = g.gr.renderer;
    const changed: THREE.Object3D[] = [];
    scene.traverse((o) => {
      const drawable = (o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints || (o as THREE.Line).isLine || (o as THREE.Sprite).isSprite;
      if (drawable && !keepSet.has(o) && o.visible) { o.visible = false; changed.push(o); }
    });
    const bg = scene.background;
    const fog = scene.fog;
    const tm = r.toneMapping;
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
    scene.background = new THREE.Color(0x000000);
    scene.fog = null;
    scene.overrideMaterial = white;
    r.toneMapping = THREE.NoToneMapping;
    r.setRenderTarget(null);
    r.render(scene, g.gr.camera);
    const url = r.domElement.toDataURL('image/png');
    scene.overrideMaterial = null;
    scene.background = bg;
    scene.fog = fog;
    r.toneMapping = tm;
    white.dispose();
    for (const o of changed) o.visible = true;
    return url;
  }

  /** Re-fits the renderer after the Director changes the viewport. */
  resize(): void {
    this.g.gr.resize();
  }
}

export function installCaptureBridge(game: Game): void {
  (window as unknown as { __capture: CaptureBridge }).__capture = new CaptureBridge(game);
  document.documentElement.dataset.capture = '1';
}
