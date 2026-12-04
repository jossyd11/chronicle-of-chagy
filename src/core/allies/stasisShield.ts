import { clamp } from '../math';

/** Balance numbers for PAKO's Stasis Shield. Data, not logic. */
export const STASIS_SHIELD = {
  capacity: 60,
  /** Fraction of absorbed damage returned as a pulse. */
  reflectFraction: 0.25,
  /** Cap on a single reflected pulse, so a huge hit cannot return a huge hit. */
  maxPulse: 12,
  /** Seconds before the shield can be raised again once it breaks or is lowered. */
  cooldownSeconds: 8,
} as const;

export interface AbsorbResult {
  /** Damage the shield soaked. */
  absorbed: number;
  /** Damage that got through. `absorbed + remaining` always equals the incoming damage. */
  remaining: number;
  /** Size of the small pulse reflected at the attacker. */
  reflected: number;
}

/**
 * PAKO's Stasis Shield (requirement L6): soaks damage up to a capped amount and reflects a small
 * pulse. Pure logic with hard bounds: the stored value is always within [0, capacity], `absorbed`
 * is never negative, and non-finite or negative incoming damage is ignored rather than trusted.
 * Never reads or writes Time Debt.
 */
export class StasisShield {
  private current = 0;
  private cooldown = 0;
  private up = false;

  constructor(
    readonly capacity: number = STASIS_SHIELD.capacity,
    private readonly cfg: Pick<typeof STASIS_SHIELD, 'reflectFraction' | 'maxPulse' | 'cooldownSeconds'> = STASIS_SHIELD,
  ) {}

  get value(): number {
    return this.current;
  }

  get active(): boolean {
    return this.up;
  }

  get ready(): boolean {
    return !this.up && this.cooldown <= 0;
  }

  /** Raises the shield at full capacity. Returns false (and does nothing) if it is not ready. */
  raise(): boolean {
    if (!this.ready) return false;
    this.up = true;
    this.current = this.capacity;
    return true;
  }

  /** Lowers the shield on purpose; the remaining charge is discarded and the cooldown starts. */
  lower(): void {
    if (!this.up) return;
    this.up = false;
    this.current = 0;
    this.cooldown = this.cfg.cooldownSeconds;
  }

  tick(dt: number): void {
    if (Number.isFinite(dt) && dt > 0) this.cooldown = Math.max(0, this.cooldown - dt);
  }

  /** Soaks as much of `damage` as the shield holds. A shield that is down soaks nothing. */
  absorb(damage: number): AbsorbResult {
    const incoming = Number.isFinite(damage) && damage > 0 ? damage : 0;
    if (!this.up || incoming === 0) return { absorbed: 0, remaining: incoming, reflected: 0 };
    const absorbed = Math.min(this.current, incoming);
    this.current = clamp(this.current - absorbed, 0, this.capacity);
    const reflected = Math.min(absorbed * this.cfg.reflectFraction, this.cfg.maxPulse);
    if (this.current <= 0) {
      this.up = false;
      this.cooldown = this.cfg.cooldownSeconds;
    }
    return { absorbed, remaining: incoming - absorbed, reflected };
  }
}
