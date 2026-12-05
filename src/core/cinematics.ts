/**
 * The terrain's cinematic moments (requirements K4 to K8), as a small pure state machine. The
 * director decides which moment plays, for how long, and what it asks of the camera, the clock
 * and the HUD; `Game` applies the answers. No rendering, no DOM, fully testable.
 *
 *  - summit: first time CHAGY stands on a summit this run. A slow orbit and a name banner.
 *  - longShot: a Horizon Rail kill from far away or from high above. Brief slow motion, a punch
 *    toward the target and a distance callout.
 *  - dive: a glide that starts high above the ground. A wider lens and wind streaks while it lasts.
 *  - splash: landing in the plunge pool after a real fall. A splash, a short slow-down.
 *
 * Reduced motion keeps the banners and callouts but drops the orbit, the punch, the slow motion
 * and the lens changes.
 */

export type MomentKind = 'summit' | 'longShot' | 'dive' | 'splash';

export interface Moment {
  kind: MomentKind;
  /** Seconds since it started. */
  t: number;
  /** Total length in seconds. */
  dur: number;
  /** Where the moment is centred (summit, victim, splash point). */
  x: number;
  z: number;
  /** Banner or callout text, shown once when the moment starts. */
  title: string;
  sub: string;
}

export const CINE = {
  summitDur: 3.6,
  /** How far the summit orbit turns, radians. */
  summitTurn: Math.PI * 0.9,
  longShotDur: 1.1,
  /** A kill at least this far away (m), or from at least `longShotDrop` above, is a long shot. */
  longShotDist: 30,
  longShotDrop: 9,
  longShotCooldown: 7,
  /** Time scale at the deepest point of the long shot. */
  longShotScale: 0.22,
  /** A glide that starts at least this high above the ground is a dive. */
  diveHeight: 9,
  diveMaxDur: 7,
  diveCooldown: 9,
  splashDur: 0.8,
  /** Fall height needed for a splash moment. */
  splashApex: 3,
  splashScale: 0.45,
} as const;

const PRIORITY: Record<MomentKind, number> = { dive: 1, summit: 2, longShot: 3, splash: 3 };

/** What the camera should do this frame. All values are neutral (0 or 1) with no moment. */
export interface CameraAsk {
  /** Extra yaw for the orbit, radians. */
  orbit: number;
  /** Multiplier on the camera distance. */
  zoom: number;
  /** Degrees added to the field of view. */
  fov: number;
  /** 0..1: how far the camera's focus slides toward the moment's point. */
  punch: number;
}

export class CinematicDirector {
  active: Moment | null = null;
  private readonly seenSummits = new Set<string>();
  private longShotCd = 0;
  private diveCd = 0;

  constructor(public reducedMotion = false) {}

  /** Advances the clock. `dt` is real (unscaled) time, so slow motion does not stretch itself. */
  update(dt: number): void {
    if (!Number.isFinite(dt) || dt <= 0) return;
    this.longShotCd = Math.max(0, this.longShotCd - dt);
    this.diveCd = Math.max(0, this.diveCd - dt);
    const m = this.active;
    if (!m) return;
    m.t += dt;
    if (m.t >= m.dur) this.active = null;
  }

  /** A new run: every summit can be discovered again. */
  reset(): void {
    this.active = null;
    this.seenSummits.clear();
    this.longShotCd = 0;
    this.diveCd = 0;
  }

  onSummit(id: string, name: string, x: number, z: number): Moment | null {
    if (this.seenSummits.has(id)) return null;
    const m = this.start({ kind: 'summit', dur: CINE.summitDur, x, z, title: name, sub: 'SUMMIT · THE WHOLE VALLEY IN SIGHT' });
    // only a summit that actually got its moment counts as seen, so a busy arrival retries
    if (m) this.seenSummits.add(id);
    return m;
  }

  /** A Horizon Rail kill. `dist` is the horizontal range, `drop` how far above the target CHAGY was. */
  onSniperKill(dist: number, drop: number, x: number, z: number): Moment | null {
    if (this.longShotCd > 0) return null;
    if (dist < CINE.longShotDist && drop < CINE.longShotDrop) return null;
    const sub = drop >= CINE.longShotDrop ? `${Math.round(dist)} M · ${Math.round(drop)} M DROP` : `${Math.round(dist)} M`;
    const m = this.start({ kind: 'longShot', dur: CINE.longShotDur, x, z, title: 'LONG SHOT', sub });
    if (m) this.longShotCd = CINE.longShotCooldown;
    return m;
  }

  onGlideStart(height: number, x: number, z: number): Moment | null {
    if (this.diveCd > 0 || height < CINE.diveHeight) return null;
    const m = this.start({ kind: 'dive', dur: CINE.diveMaxDur, x, z, title: '', sub: '' });
    if (m) this.diveCd = CINE.diveCooldown;
    return m;
  }

  /** The glide ended (landed, or the meter ran out): a dive stops with it. */
  onGlideEnd(): void {
    if (this.active?.kind === 'dive') this.active = null;
  }

  onLand(inPool: boolean, apex: number, x: number, z: number): Moment | null {
    if (this.active?.kind === 'dive') this.active = null;
    if (!inPool || apex < CINE.splashApex) return null;
    return this.start({ kind: 'splash', dur: CINE.splashDur, x, z, title: '', sub: '' });
  }

  /** Multiplier for the game clock. */
  timeScale(): number {
    const m = this.active;
    if (!m || this.reducedMotion) return 1;
    const k = m.t / m.dur;
    if (m.kind === 'longShot') {
      // snap down, hold, then ease back
      const depth = k < 0.12 ? k / 0.12 : k > 0.6 ? 1 - (k - 0.6) / 0.4 : 1;
      return 1 - (1 - CINE.longShotScale) * smooth(depth);
    }
    if (m.kind === 'splash') return 1 - (1 - CINE.splashScale) * (1 - smooth(k));
    return 1;
  }

  /** 0..1 height of the letterbox bars. */
  letterbox(): number {
    const m = this.active;
    if (!m || (m.kind !== 'summit' && m.kind !== 'longShot')) return 0;
    const k = m.t / m.dur;
    return smooth(Math.min(1, k / 0.15, (1 - k) / 0.2));
  }

  camera(): CameraAsk {
    const m = this.active;
    const ask: CameraAsk = { orbit: 0, zoom: 1, fov: 0, punch: 0 };
    if (!m || this.reducedMotion) return ask;
    const k = m.t / m.dur;
    const env = smooth(Math.min(1, k / 0.15, (1 - k) / 0.25));
    if (m.kind === 'summit') {
      ask.orbit = CINE.summitTurn * smooth(k);
      ask.zoom = 1 + 0.3 * env;
    } else if (m.kind === 'longShot') {
      ask.punch = 0.55 * env;
      ask.zoom = 1 - 0.25 * env;
    } else if (m.kind === 'dive') {
      const ramp = smooth(Math.min(1, m.t / 0.6));
      ask.zoom = 1 + 0.25 * ramp;
      ask.fov = 9 * ramp;
    } else if (m.kind === 'splash') {
      ask.zoom = 1 - 0.12 * (1 - k);
    }
    return ask;
  }

  private start(m: Omit<Moment, 't'>): Moment | null {
    if (this.active && PRIORITY[this.active.kind] > PRIORITY[m.kind]) return null;
    this.active = { ...m, t: 0 };
    return this.active;
  }
}

function smooth(x: number): number {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
}
