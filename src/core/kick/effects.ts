import type { EffectKind } from './kickTypes';

/** How often chat may change the run. The streamer picks one in the panel. */
export type Intensity = 'low' | 'normal' | 'high';

export const INTENSITIES: readonly Intensity[] = ['low', 'normal', 'high'];

/** Seconds of play between two chat-command uses of the same effect (shared by all viewers). */
export const EFFECT_COOLDOWN_S: Readonly<Record<Intensity, Readonly<Record<EffectKind, number>>>> = {
  low: { heal: 45, swarm: 60, power: 50 },
  normal: { heal: 25, swarm: 35, power: 30 },
  high: { heal: 12, swarm: 18, power: 15 },
};

/** Seconds before the same viewer can trigger any effect again. */
export const VIEWER_COOLDOWN_S: Readonly<Record<Intensity, number>> = { low: 120, normal: 60, high: 30 };

/** Seconds of play between chat votes, and how long a vote stays open. */
export const POLL_EVERY_S: Readonly<Record<Intensity, number>> = { low: 180, normal: 120, high: 75 };
export const POLL_OPEN_S = 30;
/** The first vote of a run waits this long, so the streamer can settle in. */
export const POLL_FIRST_S = 45;

/** HP a heal restores, and robots in a swarm (paid events send a bigger one). */
export const HEAL_HP = 35;
export const SWARM_SIZE = 4;
export const ELITE_SWARM_SIZE = 6;

export type GateResult = { ok: true } | { ok: false; reason: 'cooldown' | 'viewer'; wait: number };

/**
 * Cooldowns for chat commands. Times are seconds of play (the caller only advances its clock
 * while a run is being played), so a paused game never banks effects.
 */
export class EffectGate {
  private readonly lastEffect = new Map<EffectKind, number>();
  private readonly lastViewer = new Map<string, number>();

  constructor(private intensity: Intensity = 'normal') {}

  setIntensity(i: Intensity): void {
    this.intensity = i;
  }

  /** Seconds until `kind` can be used again (0 when ready). */
  remaining(kind: EffectKind, now: number): number {
    const last = this.lastEffect.get(kind);
    if (last === undefined) return 0;
    return Math.max(0, last + EFFECT_COOLDOWN_S[this.intensity][kind] - now);
  }

  /** Checks, and on success records, one use of `kind` by `viewer`. */
  tryUse(kind: EffectKind, viewer: string, now: number): GateResult {
    const lastV = this.lastViewer.get(viewer);
    if (lastV !== undefined && now - lastV < VIEWER_COOLDOWN_S[this.intensity]) {
      return { ok: false, reason: 'viewer', wait: lastV + VIEWER_COOLDOWN_S[this.intensity] - now };
    }
    const wait = this.remaining(kind, now);
    if (wait > 0) return { ok: false, reason: 'cooldown', wait };
    this.lastEffect.set(kind, now);
    this.lastViewer.set(viewer, now);
    return { ok: true };
  }

  /** A new run starts with every effect ready (the clock restarts with each run). */
  resetEffects(): void {
    this.lastEffect.clear();
    this.lastViewer.clear();
  }
}
