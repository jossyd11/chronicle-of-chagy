import type { LightRequest } from '../../core/lights/lightPool';
import { VFX_CATALOG, VfxBudget, effekseerFrames, vfxPolicy, type FallbackCue, type VfxDef, type VfxId, type VfxPolicy, type VfxTier } from '../../core/vfx/catalog';
import type { EffekseerBackend, EffekseerPass } from './effekseerBackend';

/**
 * What the rest of the game sees of effects. Mission code and enemies call `play`; they never touch
 * Effekseer, Three.js or the particle system. Everything here is cosmetic.
 */
export interface VfxPlayer {
  /** Play an effect at a ground position (`y` is the height above the ground there). */
  play(id: VfxId, x: number, z: number, opts?: { y?: number; scale?: number }): void;
  /** One frame: `raw` real seconds, `timeScale` the world's speed this frame (hit-stop, slow-mo). */
  update(raw: number, timeScale: number): void;
  setTier(tier: VfxTier): void;
  /** Stop everything (a run ended, the world reset). */
  clear(): void;
  /** True once the Effekseer backend is loaded and drawing authored effects. */
  readonly backendReady: boolean;
}

/** The slice of `Fx` the built-in cues need (so the player can be tested without Three.js). */
export interface FxCues {
  ring(x: number, z: number, color: number, radius: number, dur: number, y?: number): void;
  burst(x: number, y: number, z: number, color: number, count: number, speed: number, life: number): void;
  telegraph(x: number, z: number, radius: number, dur: number, color?: number): void;
  beam(ax: number, az: number, bx: number, bz: number, color: number, width: number, dur: number, y?: number, ay?: number, by?: number): void;
}

export interface VfxHost {
  fx: FxCues;
  /** Ask the light pool for a light this frame (the pool decides whether it gets one). */
  light(req: LightRequest): void;
  /** Called when the backend loads or is dropped, so the renderer can add or remove its pass. */
  onBackend(pass: EffekseerPass | null): void;
  /** Starts the backend (injected so tests and `?safe` never import the runtime). */
  loadBackend(instances: number): Promise<{ backend: EffekseerBackend; pass: EffekseerPass }>;
  groundY(x: number, z: number): number;
}

interface LiveLight { id: string; def: VfxDef; x: number; y: number; z: number; t: number }

const INSTANCES: Record<VfxTier, number> = { high: 2400, medium: 1000, low: 0 };
const MAX_LIGHTS = 6;

/**
 * The player used everywhere: it draws an effect with the built-in cues unless an authored
 * Effekseer effect exists for it, the backend is ready, and the tier's budget has room. So a
 * low tier, `?safe`, a failed download and "the owner has not authored this effect yet" all end
 * in the same place: the built-in cue plays, and the contract is still readable.
 */
export class VfxHub implements VfxPlayer {
  private tier: VfxTier = 'medium';
  private policy: VfxPolicy;
  private readonly budget: VfxBudget;
  private backend: EffekseerBackend | null = null;
  private starting = false;
  private failed = false;
  private lastError = '';
  private readonly lights: LiveLight[] = [];
  private n = 0;
  /** Counters for the debug API and the probes. */
  readonly counts = { authored: 0, fallback: 0, refused: 0 };

  constructor(private readonly host: VfxHost, private readonly safe: boolean) {
    this.policy = vfxPolicy(this.tier, safe);
    this.budget = new VfxBudget(this.policy.maxActive);
  }

  get backendReady(): boolean {
    return this.backend !== null;
  }

  get state(): { tier: VfxTier; backend: boolean; starting: boolean; failed: boolean; error: string; policy: VfxPolicy; active: number; lights: number } {
    return { tier: this.tier, backend: this.backendReady, starting: this.starting, failed: this.failed, error: this.lastError, policy: this.policy, active: this.budget.active, lights: this.lights.length };
  }

  setTier(tier: VfxTier): void {
    this.tier = tier;
    this.policy = vfxPolicy(tier, this.safe);
    this.budget.setMax(this.policy.maxActive);
    if (!this.policy.backend) this.dropBackend();
    else if (this.wantsBackend()) void this.start();
  }

  /** Is there any authored effect to play? Without one the runtime (about 340 kB gzip) is never downloaded. */
  private wantsBackend(): boolean {
    return Object.values(VFX_CATALOG).some((d) => d.file);
  }

  /** Loads the backend now (the debug API and the probes use this; the game waits for an authored effect to exist). */
  async start(): Promise<boolean> {
    if (this.backend) return true;
    if (!this.policy.backend || this.starting || this.failed) return false;
    this.starting = true;
    try {
      const { backend, pass } = await this.host.loadBackend(INSTANCES[this.tier]);
      // the tier may have dropped while the runtime downloaded
      if (!this.policy.backend) { backend.dispose(); return false; }
      this.backend = backend;
      this.host.onBackend(pass);
      await Promise.all(Object.values(VFX_CATALOG).filter((d) => d.file).map((d) => backend.load(d.file!)));
      return true;
    } catch (e) {
      this.lastError = e instanceof Error ? e.message : String(e);
      this.failed = true; // the built-in cues keep playing; nothing else is lost
      return false;
    } finally {
      this.starting = false;
    }
  }

  /** The backend, for the debug API and probes only. */
  get raw(): EffekseerBackend | null {
    return this.backend;
  }

  private dropBackend(): void {
    if (!this.backend) return;
    this.host.onBackend(null);
    this.backend.dispose();
    this.backend = null;
    this.budget.clear();
  }

  play(id: VfxId, x: number, z: number, opts?: { y?: number; scale?: number }): void {
    const def = VFX_CATALOG[id];
    const y = opts?.y ?? 0;
    let authored = false;
    if (def.file && this.backend?.has(def.file)) {
      if (this.budget.acquire(def.dur)) authored = this.backend.play(def.file, x, this.host.groundY(x, z) + y, z, opts?.scale ?? 1);
      else this.counts.refused++;
    }
    if (authored) this.counts.authored++;
    else { this.counts.fallback++; for (const c of def.fallback) this.cue(c, x, z, y); }
    if (def.light && this.policy.lights && this.lights.length < MAX_LIGHTS) {
      this.lights.push({ id: `vfx:${id}:${this.n++ % 64}`, def, x, y: this.host.groundY(x, z) + y + 1.2, z, t: 0 });
    }
  }

  private cue(c: FallbackCue, x: number, z: number, y: number): void {
    const fx = this.host.fx;
    switch (c.kind) {
      case 'ring': fx.ring(x, z, c.color, c.radius, c.dur); break;
      case 'burst': fx.burst(x, this.host.groundY(x, z) + y + 0.4, z, c.color, c.count, c.speed, c.life); break;
      case 'telegraph': fx.telegraph(x, z, c.radius, c.dur, c.color); break;
      case 'beam': fx.beam(x, z, x, z, c.color, c.width, c.dur, y, y, y + c.height); break;
    }
  }

  update(raw: number, timeScale: number): void {
    const dt = raw * Math.min(Math.max(timeScale, 0), 1);
    this.budget.update(dt);
    if (this.backend) this.backend.update(effekseerFrames(raw, timeScale));
    // lights fade with world time, and are re-requested every frame (the pool forgets requests each frame)
    for (let i = this.lights.length - 1; i >= 0; i--) {
      const l = this.lights[i];
      l.t += dt;
      if (l.t >= l.def.dur) { this.lights.splice(i, 1); continue; }
      const k = 1 - l.t / l.def.dur;
      const lt = l.def.light!;
      this.host.light({
        id: l.id, priority: lt.priority, intensity: lt.intensity * k * k, x: l.x, y: l.y, z: l.z,
        r: ((lt.color >> 16) & 255) / 255, g: ((lt.color >> 8) & 255) / 255, b: (lt.color & 255) / 255, distance: lt.distance, decay: 2,
      });
    }
  }

  clear(): void {
    this.lights.length = 0;
    this.budget.clear();
    this.backend?.stopAll();
  }
}
