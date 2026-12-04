import { clamp } from './math';

export const DEBT_MAX = 100;
/** Debt right after a Temporal Backlash. Time does not forgive, but it does reset. */
export const BACKLASH_RESET = 45;
/** Seconds without gaining debt before it starts to bleed off. */
export const DECAY_GRACE = 2.5;
export const DECAY_PER_SECOND = 3;

export type DebtStage = 0 | 1 | 2 | 3;
export const STAGE_NAMES = ['STABLE', 'FLICKER', 'FRACTURE', 'COLLAPSE'] as const;
export const STAGE_THRESHOLDS = [0, 25, 50, 75] as const;

export function stageOf(value: number): DebtStage {
  if (value >= STAGE_THRESHOLDS[3]) return 3;
  if (value >= STAGE_THRESHOLDS[2]) return 2;
  if (value >= STAGE_THRESHOLDS[1]) return 1;
  return 0;
}

export class TimeDebt {
  value = 0;
  peak = 0;
  backlashes = 0;
  private sinceGain = 0;

  /**
   * Add debt. Returns true when this call triggered a Temporal Backlash, in which case the
   * value has already been reset to BACKLASH_RESET. Invalid or negative amounts are ignored.
   */
  add(amount: number): boolean {
    if (!Number.isFinite(amount) || amount <= 0) return false;
    this.sinceGain = 0;
    const next = this.value + amount;
    if (next >= DEBT_MAX) {
      this.peak = DEBT_MAX;
      this.backlashes++;
      this.value = BACKLASH_RESET;
      return true;
    }
    this.value = next;
    if (next > this.peak) this.peak = next;
    return false;
  }

  /** Pay debt back (shards, wave clears). Never drops below zero. */
  reduce(amount: number): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    this.value = clamp(this.value - amount, 0, DEBT_MAX);
  }

  /** Passive bleed-off once the grace period has passed. */
  update(dt: number): void {
    if (!(dt > 0)) return;
    this.sinceGain += dt;
    if (this.sinceGain > DECAY_GRACE) this.value = clamp(this.value - DECAY_PER_SECOND * dt, 0, DEBT_MAX);
  }

  stage(): DebtStage {
    return stageOf(this.value);
  }

  normalized(): number {
    return clamp(this.value / DEBT_MAX, 0, 1);
  }

  reset(): void {
    this.value = 0;
    this.peak = 0;
    this.backlashes = 0;
    this.sinceGain = 0;
  }
}
