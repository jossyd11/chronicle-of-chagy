const TIME_LIMIT = 140;

export type BossHuntState = 'running' | 'won' | 'lost';

/** The marked boss has one big attack that winds up before it lands. */
export const SLAM_MIN_WINDUP = 0.8;

/**
 * Boss Hunt: one marked heavy that must go down before the clock runs out. Pure: it keeps the clock
 * and the verdict. The telegraph cues are cosmetic and come from `WindupEdge`, never from here.
 */
export class BossHunt {
  state: BossHuntState = 'running';
  timeLeft = TIME_LIMIT;

  get progress(): number {
    return this.state === 'won' ? 1 : 0;
  }

  onBossDown(): void {
    if (this.state === 'running') this.state = 'won';
  }

  update(dt: number): void {
    if (this.state !== 'running') return;
    this.timeLeft -= dt;
    if (this.timeLeft <= 0) { this.timeLeft = 0; this.state = 'lost'; }
  }
}

/**
 * Notices the moment an enemy starts a long wind-up, once per wind-up, so a cue can mark it
 * (a light flash and a ground warning). Reads the enemy's `windup` and `windupMax`; changes nothing.
 */
export class WindupEdge {
  private prev = 0;

  /** True on the frame a wind-up of at least `SLAM_MIN_WINDUP` begins. */
  step(windup: number, windupMax: number): boolean {
    const begins = this.prev <= 0 && windup > 0 && windupMax >= SLAM_MIN_WINDUP;
    this.prev = windup;
    return begins;
  }
}
