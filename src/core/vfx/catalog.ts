/**
 * The effects the game asks for, as data. Pure TypeScript: no Three.js, no DOM, no WASM.
 *
 * A game system never says "play this Effekseer file". It says `play('rift.open', x, z)`. The
 * render side decides how: an authored Effekseer effect when the backend is loaded and the effect
 * has a file, otherwise the built-in `Fx` cue described here. Either way an effect is cosmetic: it
 * never changes damage, Time Debt or scoring (docs/MASTER_PLAN.md rule 2).
 */

export type VfxId =
  | 'rift.open' | 'rift.pulse' | 'rift.seal'
  | 'salvage.crate' | 'salvage.pickup'
  | 'demo.rig' | 'demo.blast'
  | 'boss.mark' | 'boss.slam'
  | 'rescue.mark' | 'rescue.guards';

/** What the built-in `Fx` system draws for an effect when no authored effect is playing. */
export type FallbackCue =
  | { kind: 'ring'; color: number; radius: number; dur: number }
  | { kind: 'burst'; color: number; count: number; speed: number; life: number }
  | { kind: 'telegraph'; color: number; radius: number; dur: number }
  | { kind: 'beam'; color: number; width: number; dur: number; height: number };

/** A short flash on the light pool, so the cue reads on every tier that has lights. */
export interface VfxLight {
  color: number;
  intensity: number;
  distance: number;
  /** 1 to 3; the muzzle flash (4) always wins a slot over an effect. */
  priority: 1 | 2 | 3;
}

export interface VfxDef {
  id: VfxId;
  /** Seconds the effect lives (its cue, its light, and the Effekseer handle's longest life). */
  dur: number;
  /** Built-in drawing: always available, on every tier. */
  fallback: readonly FallbackCue[];
  light?: VfxLight;
  /**
   * The authored Effekseer effect, a path relative to `src/assets/vfx/` without the extension.
   * Absent until the owner authors it in the Effekseer editor (docs/VFX.md); without it the
   * fallback is what plays, on every tier.
   */
  file?: string;
}

const RED = 0xff3b5c;
const TEAL = 0x19e3c9;
const AMBER = 0xffb347;
const VIOLET = 0xb18cff;

export const VFX_CATALOG: Readonly<Record<VfxId, VfxDef>> = {
  'rift.open': {
    id: 'rift.open', dur: 1.6,
    fallback: [{ kind: 'ring', color: VIOLET, radius: 5, dur: 1.2 }, { kind: 'burst', color: VIOLET, count: 22, speed: 5, life: 0.9 }],
    light: { color: VIOLET, intensity: 12.8, distance: 16, priority: 2 },
  },
  'rift.pulse': {
    id: 'rift.pulse', dur: 1.2,
    fallback: [{ kind: 'ring', color: TEAL, radius: 4, dur: 1.0 }],
    light: { color: TEAL, intensity: 7.2, distance: 12, priority: 1 },
  },
  'rift.seal': {
    id: 'rift.seal', dur: 1.8,
    fallback: [{ kind: 'ring', color: TEAL, radius: 7, dur: 1.4 }, { kind: 'burst', color: TEAL, count: 30, speed: 6, life: 1.0 }],
    light: { color: TEAL, intensity: 14.4, distance: 18, priority: 3 },
  },
  'salvage.crate': {
    id: 'salvage.crate', dur: 1.4,
    fallback: [{ kind: 'beam', color: AMBER, width: 0.35, dur: 1.4, height: 7 }, { kind: 'ring', color: AMBER, radius: 2.2, dur: 1.2 }],
    light: { color: AMBER, intensity: 6.4, distance: 10, priority: 1 },
  },
  'salvage.pickup': {
    id: 'salvage.pickup', dur: 0.9,
    fallback: [{ kind: 'burst', color: AMBER, count: 16, speed: 5, life: 0.7 }, { kind: 'ring', color: AMBER, radius: 3, dur: 0.7 }],
    light: { color: AMBER, intensity: 10.4, distance: 12, priority: 2 },
  },
  'demo.rig': {
    id: 'demo.rig', dur: 1.4,
    fallback: [{ kind: 'ring', color: RED, radius: 3.4, dur: 1.2 }],
    light: { color: RED, intensity: 5.6, distance: 10, priority: 1 },
  },
  'demo.blast': {
    id: 'demo.blast', dur: 1.2,
    fallback: [{ kind: 'burst', color: AMBER, count: 34, speed: 8, life: 0.9 }, { kind: 'ring', color: AMBER, radius: 5, dur: 0.8 }],
    light: { color: AMBER, intensity: 16, distance: 18, priority: 3 },
  },
  'boss.mark': {
    id: 'boss.mark', dur: 1.2,
    fallback: [{ kind: 'ring', color: RED, radius: 3, dur: 1.0 }],
  },
  'rescue.mark': {
    id: 'rescue.mark', dur: 1.4,
    fallback: [{ kind: 'beam', color: VIOLET, width: 0.3, dur: 1.4, height: 8 }, { kind: 'ring', color: VIOLET, radius: 3.4, dur: 1.2 }],
    light: { color: VIOLET, intensity: 6.4, distance: 12, priority: 1 },
  },
  'rescue.guards': {
    id: 'rescue.guards', dur: 1.0,
    fallback: [{ kind: 'burst', color: RED, count: 18, speed: 6, life: 0.8 }, { kind: 'ring', color: RED, radius: 3.6, dur: 0.8 }],
    light: { color: RED, intensity: 8, distance: 14, priority: 2 },
  },
  'boss.slam': {
    id: 'boss.slam', dur: 0.9,
    fallback: [],
    light: { color: RED, intensity: 9.6, distance: 14, priority: 2 },
  },
};

export function vfxDef(id: VfxId): VfxDef {
  return VFX_CATALOG[id];
}

/** The graphics tier, as the pure side names it. */
export type VfxTier = 'low' | 'medium' | 'high';

export interface VfxPolicy {
  /** May the Effekseer backend load and draw? Never on low, never under `?safe`. */
  backend: boolean;
  /** Authored effects alive at once. */
  maxActive: number;
  /** Do effects flash the light pool? (The pool itself is capped per tier; this only gates the asking.) */
  lights: boolean;
}

/** What each tier allows. Low keeps only the built-in cues; safe mode keeps those and nothing else. */
export function vfxPolicy(tier: VfxTier, safe: boolean): VfxPolicy {
  if (safe) return { backend: false, maxActive: 0, lights: false };
  if (tier === 'high') return { backend: true, maxActive: 16, lights: true };
  if (tier === 'medium') return { backend: true, maxActive: 8, lights: true };
  return { backend: false, maxActive: 0, lights: false };
}

/**
 * How many Effekseer frames (60 per second) to advance for a real frame of `raw` seconds when the
 * world runs at `timeScale` (1 = normal; below 1 during hit-stop, slow-mo and finishers). An effect
 * slows with the world, so a hit-stop freezes its sparks in place instead of letting them play on.
 */
export function effekseerFrames(raw: number, timeScale: number): number {
  if (!(raw > 0) || !(timeScale > 0)) return 0;
  return Math.min(raw, 0.05) * Math.min(timeScale, 1) * 60;
}

/** Counts the authored effects alive and refuses new ones past the tier's cap. Time passes with the world. */
export class VfxBudget {
  private readonly left: number[] = [];

  constructor(private max: number) {}

  setMax(n: number): void {
    this.max = n;
  }

  get active(): number {
    return this.left.length;
  }

  /** True when an effect lasting `dur` seconds may start now. */
  acquire(dur: number): boolean {
    if (this.left.length >= this.max) return false;
    this.left.push(dur);
    return true;
  }

  /** `dt` is world time: the same scaled step the effects themselves advance by. */
  update(dt: number): void {
    for (let i = this.left.length - 1; i >= 0; i--) {
      this.left[i] -= dt;
      if (this.left[i] <= 0) this.left.splice(i, 1);
    }
  }

  clear(): void {
    this.left.length = 0;
  }
}
