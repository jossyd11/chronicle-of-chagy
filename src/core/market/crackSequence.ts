/**
 * The crack sequence of a Stasis Bubble, pure: hold to charge, cracks grow while the result is
 * pending, a 120 ms freeze, the shatter, the reveal.
 *
 * The one rule that matters (TM-R15): the sequence cannot leave `pending` without a result, so a
 * reveal never shows something that does not exist yet. The DOM layer (`src/market/crack.ts`)
 * only reads this state.
 */

export const HOLD_MS = 700;
/** Haptic ticks while charging. */
export const TICKS = 6;
/** Cracks need time to be seen even when the result is already there (practice rolls). */
export const MIN_PENDING_MS = 700;
export const CRACK_STEP_MS = 500;
export const CRACK_MAX = 5;
export const FREEZE_MS = 120;
export const SHATTER_MS = 450;

export type Phase = 'idle' | 'charging' | 'pending' | 'freeze' | 'shatter' | 'reveal';

/** What was rolled. `practice` rolls are labelled as such in the UI. */
export interface Result {
  /** Index into `MEMORIES`. */
  memory: number;
  practice: boolean;
}

export interface Sequence {
  phase: Phase;
  heldMs: number;
  pendingMs: number;
  /** Time spent in freeze, shatter or reveal. */
  phaseMs: number;
  result: Result | null;
}

export type SequenceEvent =
  | { type: 'press'; instant?: boolean }
  | { type: 'release' }
  | { type: 'tick'; dt: number }
  | { type: 'result'; result: Result }
  | { type: 'fail' };

export const START: Sequence = { phase: 'idle', heldMs: 0, pendingMs: 0, phaseMs: 0, result: null };

/** Which phases may follow which. `tests/crackSequence.test.ts` checks every step against this. */
export const NEXT: Readonly<Record<Phase, readonly Phase[]>> = {
  idle: ['idle', 'charging', 'pending'],
  charging: ['charging', 'idle', 'pending'],
  pending: ['pending', 'idle', 'freeze'],
  freeze: ['freeze', 'shatter'],
  shatter: ['shatter', 'reveal'],
  reveal: ['reveal', 'charging', 'pending'],
};

const fresh = (over: Partial<Sequence>): Sequence => ({ ...START, ...over });

export function step(s: Sequence, e: SequenceEvent): Sequence {
  switch (e.type) {
    case 'press':
      if (s.phase !== 'idle' && s.phase !== 'reveal') return s;
      return e.instant ? fresh({ phase: 'pending' }) : fresh({ phase: 'charging' });
    case 'release':
      return s.phase === 'charging' ? START : s;
    case 'fail':
      return s.phase === 'charging' || s.phase === 'pending' ? START : s;
    case 'result':
      return s.phase === 'pending' && !s.result ? { ...s, result: e.result } : s;
    case 'tick': {
      const dt = Math.max(0, e.dt);
      if (s.phase === 'charging') {
        const heldMs = s.heldMs + dt;
        return heldMs >= HOLD_MS ? fresh({ phase: 'pending' }) : { ...s, heldMs };
      }
      if (s.phase === 'pending') {
        const pendingMs = s.pendingMs + dt;
        return s.result && pendingMs >= MIN_PENDING_MS ? { ...s, phase: 'freeze', pendingMs, phaseMs: 0 } : { ...s, pendingMs };
      }
      if (s.phase === 'freeze') {
        const phaseMs = s.phaseMs + dt;
        return phaseMs >= FREEZE_MS ? { ...s, phase: 'shatter', phaseMs: 0 } : { ...s, phaseMs };
      }
      if (s.phase === 'shatter') {
        const phaseMs = s.phaseMs + dt;
        return phaseMs >= SHATTER_MS ? { ...s, phase: 'reveal', phaseMs: 0 } : { ...s, phaseMs };
      }
      return s.phase === 'reveal' ? { ...s, phaseMs: s.phaseMs + dt } : s;
    }
  }
}

/** 0 to 1 while charging. */
export const chargeLevel = (s: Sequence): number => (s.phase === 'charging' ? Math.min(1, s.heldMs / HOLD_MS) : 0);

/** How many haptic and audio ticks the charge crossed between two hold times. */
export function ticksBetween(fromMs: number, toMs: number): number {
  const at = (ms: number): number => Math.floor(Math.min(ms, HOLD_MS) / (HOLD_MS / TICKS));
  return Math.max(0, at(toMs) - at(fromMs));
}

/** Cracks on the surface: the first appears the moment the bubble is cracked, then one per step. */
export function crackCount(s: Sequence): number {
  if (s.phase === 'pending') return Math.min(CRACK_MAX, 1 + Math.floor(s.pendingMs / CRACK_STEP_MS));
  return s.phase === 'freeze' || s.phase === 'shatter' || s.phase === 'reveal' ? CRACK_MAX : 0;
}

/** What each rarity's reveal looks and sounds like. Index = rarity index (common, rare, epic, legendary). */
export interface RevealProfile {
  /** 0 to 1: strength of the light around the Memory. */
  light: number;
  /** Rotating rays behind the Memory. */
  rays: boolean;
  /** Notes of the reveal chime, in semitones above A5 (880 Hz). */
  notes: readonly number[];
  /** Haptic pattern in ms. */
  haptic: readonly number[];
}

export const REVEAL: readonly RevealProfile[] = [
  { light: 0.3, rays: false, notes: [0], haptic: [20] },
  { light: 0.55, rays: false, notes: [0, 7], haptic: [20, 40, 30] },
  { light: 0.8, rays: true, notes: [0, 4, 7, 12], haptic: [25, 40, 25, 40, 40] },
  { light: 1, rays: true, notes: [0, 4, 7, 12, 16, 19], haptic: [30, 40, 30, 40, 30, 40, 80] },
];
