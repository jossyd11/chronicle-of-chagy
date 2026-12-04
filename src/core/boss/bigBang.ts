/**
 * BIGBANG, the demolition robot that deletes time anomalies by exploding them (requirement R6, R7).
 * This is the rules half of the fight: phases, anchors, the Singularity Charge countdown and the
 * synchronised-hack rule. The arena, models and effects live in the render layer.
 *
 *   FROZEN_BLAST: the blast hangs mid-detonation. Destroy the temporal anchors to thaw it.
 *   COUNTDOWN:    a visible Singularity Charge climbs toward detonation. Pause it with
 *                 synchronised Hack Pulses (needs min(freedSquirrels, 3) allies hacking inside
 *                 one window) or, with no squirrels freed, with plain damage.
 *   COLLAPSE:     BIGBANG implodes inward. Breaking the final anchor frees PAKO, whose
 *                 Absorb & Release swallows the blast and ends it.
 *
 * Phases only ever move forward. The fight is winnable with no allies: the damage path needs
 * nothing but the player, and a full charge hurts and resets rather than ending the run.
 * Nothing here reads or writes Time Debt.
 */
export type BigBangPhase = 'FROZEN_BLAST' | 'COUNTDOWN' | 'COLLAPSE' | 'DEFEATED';
const ORDER: readonly BigBangPhase[] = ['FROZEN_BLAST', 'COUNTDOWN', 'COLLAPSE', 'DEFEATED'];

export const BIGBANG = {
  /** Temporal anchors that hold the frozen blast (phase 1). */
  phase1Anchors: 4,
  /** The one anchor whose destruction frees PAKO (phase 3). */
  finalAnchors: 1,
  /** Seconds for the Singularity Charge to climb from 0 to 1 unpaused. */
  countdownSeconds: 24,
  /** Hacks from distinct allies must land within this many seconds to count as synchronised. */
  hackWindowSeconds: 1,
  /** How long a successful pause freezes the charge. */
  pauseSeconds: 4,
  /** Successful pauses needed to break the countdown and start the collapse. */
  pausesNeeded: 2,
  /** With no squirrels freed, this much damage counts as one pause. */
  damagePerPause: 220,
  /** A full charge detonates: the player takes this blast and the charge resets to this level. */
  detonationResetCharge: 0.4,
  /** Largest number of allies the sync rule ever asks for. */
  maxSyncAllies: 3,
} as const;

/** Allies that must hack inside one window: min(freed, 3). Zero means "use plain damage". */
export function requiredHackSync(freedSquirrels: number): number {
  const n = Math.floor(freedSquirrels);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(n, BIGBANG.maxSyncAllies);
}

export interface BigBangSnapshot {
  phase: BigBangPhase;
  anchorsRemaining: number;
  /** 0..1 Singularity Charge. */
  charge: number;
  paused: boolean;
  pausesDone: number;
  pakoFreed: boolean;
  detonations: number;
}

export class BigBangMachine {
  private phaseIndex = 0;
  private phase1Left: number = BIGBANG.phase1Anchors;
  private finalLeft: number = BIGBANG.finalAnchors;
  private charge = 0;
  private pauseLeft = 0;
  private pausesDone = 0;
  private damageBank = 0;
  private detonations = 0;
  private pakoFreed = false;
  private readonly recentHacks = new Map<string, number>();
  private clock = 0;

  /** `freedSquirrels` fixes the sync rule for the whole fight. */
  constructor(readonly freedSquirrels: number) {}

  /** Allies that must hack together; 0 means the damage path is in use. */
  get syncRequired(): number {
    return requiredHackSync(this.freedSquirrels);
  }

  get phase(): BigBangPhase {
    return ORDER[this.phaseIndex];
  }

  /** Anchors left across the whole fight (phase 1 anchors plus the final one). */
  get anchorsRemaining(): number {
    return this.phase1Left + this.finalLeft;
  }

  snapshot(): BigBangSnapshot {
    return {
      phase: this.phase,
      anchorsRemaining: this.anchorsRemaining,
      charge: this.charge,
      paused: this.pauseLeft > 0,
      pausesDone: this.pausesDone,
      pakoFreed: this.pakoFreed,
      detonations: this.detonations,
    };
  }

  private advanceTo(p: BigBangPhase): void {
    const i = ORDER.indexOf(p);
    if (i > this.phaseIndex) this.phaseIndex = i; // never backwards
  }

  /** A phase-1 temporal anchor was destroyed. The last one thaws the blast and starts the countdown. */
  destroyAnchor(): void {
    if (this.phase !== 'FROZEN_BLAST' || this.phase1Left <= 0) return;
    this.phase1Left -= 1;
    if (this.phase1Left <= 0) this.advanceTo('COUNTDOWN');
  }

  private completePause(): void {
    this.pausesDone += 1;
    this.pauseLeft = BIGBANG.pauseSeconds;
    if (this.pausesDone >= BIGBANG.pausesNeeded) this.advanceTo('COLLAPSE');
  }

  /**
   * An ally's Hack Pulse landed on BIGBANG at the current time. When `syncRequired` distinct
   * allies have hacked within the window, the countdown pauses. Returns true on that moment.
   * With no squirrels freed there is no sync path, so hacks do nothing (damage is used).
   */
  hack(allyId: string): boolean {
    if (this.phase !== 'COUNTDOWN' || this.syncRequired === 0 || this.pauseLeft > 0) return false;
    this.recentHacks.set(allyId, this.clock);
    for (const [id, t] of this.recentHacks) if (this.clock - t > BIGBANG.hackWindowSeconds) this.recentHacks.delete(id);
    if (this.recentHacks.size < this.syncRequired) return false;
    this.recentHacks.clear();
    this.completePause();
    return true;
  }

  /** Damage dealt to BIGBANG. Only the no-ally fallback path uses it to pause the countdown. */
  damage(amount: number): void {
    if (this.phase !== 'COUNTDOWN' || this.syncRequired !== 0 || !Number.isFinite(amount) || amount <= 0) return;
    this.damageBank += amount;
    while (this.damageBank >= BIGBANG.damagePerPause && this.phase === 'COUNTDOWN') {
      this.damageBank -= BIGBANG.damagePerPause;
      this.completePause();
    }
  }

  /** Advance time. Returns true on the tick the charge detonates (the player takes a blast). */
  tick(dt: number): boolean {
    if (!Number.isFinite(dt) || dt <= 0) return false;
    this.clock += dt;
    if (this.phase !== 'COUNTDOWN') return false;
    let left = dt;
    if (this.pauseLeft > 0) {
      // spend time on the pause first; whatever is left over after it ends still charges
      const used = Math.min(left, this.pauseLeft);
      this.pauseLeft -= used;
      left -= used;
      if (left <= 0) return false;
    }
    this.charge = Math.min(1, this.charge + left / BIGBANG.countdownSeconds);
    if (this.charge >= 1) {
      this.detonations += 1;
      this.charge = BIGBANG.detonationResetCharge;
      return true;
    }
    return false;
  }

  /** The final anchor broke: PAKO is free. Only possible once the collapse has begun. */
  destroyFinalAnchor(): void {
    if (this.phase !== 'COLLAPSE' || this.finalLeft <= 0) return;
    this.finalLeft -= 1;
    this.pakoFreed = true;
  }

  /** PAKO's Absorb & Release swallows the blast and finishes BIGBANG. Needs PAKO freed. */
  absorbRelease(): boolean {
    if (this.phase !== 'COLLAPSE' || !this.pakoFreed) return false;
    this.advanceTo('DEFEATED');
    return true;
  }
}
