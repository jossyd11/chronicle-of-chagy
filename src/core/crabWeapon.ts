/**
 * The Robotic Crab's twin gatlings, as data and a small state machine. Pure, so it is tested
 * without a renderer. `Game` turns each reported shot into a pooled bullet.
 */
export interface CrabWeaponDef {
  /** Shots per second while the trigger is held and the guns are cool. */
  rate: number;
  damage: number;
  speed: number;
  life: number;
  /** Random aim error in radians, each side. */
  spread: number;
  /** Heat added per shot (0..1 scale) and removed per second while not firing. */
  heatPerShot: number;
  coolPerSecond: number;
  /** Seconds the guns refuse to fire after hitting full heat. */
  lockout: number;
  /** Muzzle positions in the crab's own frame (x right, z forward, y up). */
  muzzles: readonly { x: number; y: number; z: number }[];
}

export const CRAB_WEAPON: CrabWeaponDef = {
  rate: 11,
  damage: 6,
  speed: 36,
  life: 0.85,
  spread: 0.045,
  heatPerShot: 0.04,
  coolPerSecond: 0.3,
  lockout: 1.6,
  muzzles: [
    { x: -0.85, y: 0.85, z: 1.7 },
    { x: 0.85, y: 0.85, z: 1.7 },
  ],
};

export interface CrabShot {
  /** Which muzzle fires. Alternates, so the two guns trade shots. */
  muzzle: number;
}

export class CrabGun {
  heat = 0;
  /** Seconds left in an overheat lockout. */
  lock = 0;
  private cd = 0;
  private next = 0;

  constructor(readonly def: CrabWeaponDef = CRAB_WEAPON) {}

  get overheated(): boolean {
    return this.lock > 0;
  }

  /** Advance by `dt` seconds. Returns the shots to fire this step (usually 0 or 1, more after a long frame). */
  update(dt: number, trigger: boolean): CrabShot[] {
    const shots: CrabShot[] = [];
    this.cd = Math.max(0, this.cd - dt);
    if (this.lock > 0) {
      this.lock = Math.max(0, this.lock - dt);
      if (this.lock === 0) this.heat = 0.35;
    }
    if (trigger && this.lock === 0) {
      const gap = 1 / this.def.rate;
      let guard = 0;
      while (this.cd <= 0 && this.lock === 0 && guard++ < 4) {
        shots.push({ muzzle: this.next });
        this.next = (this.next + 1) % this.def.muzzles.length;
        this.cd += gap;
        this.heat += this.def.heatPerShot;
        if (this.heat >= 1) {
          this.heat = 1;
          this.lock = this.def.lockout;
        }
      }
    } else if (this.lock === 0) {
      this.heat = Math.max(0, this.heat - this.def.coolPerSecond * dt);
    }
    return shots;
  }
}

/** Where a muzzle is in the world for a crab at (x, z) facing `heading`. */
export function muzzleWorld(def: CrabWeaponDef, muzzle: number, x: number, z: number, heading: number): { x: number; y: number; z: number } {
  const m = def.muzzles[muzzle % def.muzzles.length];
  const s = Math.sin(heading);
  const c = Math.cos(heading);
  return { x: x + m.x * c + m.z * s, y: m.y, z: z - m.x * s + m.z * c };
}
