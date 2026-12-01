import type { TimeDebt } from './timeDebt';

export type WeaponId = 'pistol' | 'scatter' | 'lance' | 'laser';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  key: string;
  /** Time Debt gained when this weapon is materialized. */
  debtCost: number;
  /** Time Debt gained each time the Echo Shadow repeats a shot. */
  echoDebt: number;
  maxAmmo: number;
  fireInterval: number;
  damage: number;
  pellets: number;
  spread: number;
  speed: number;
  /** Projectile lifetime in seconds (hitscan weapons use `range`). */
  life: number;
  pierce: number;
  hitscan: boolean;
  range: number;
  /** Wave that must be cleared before this weapon exists. */
  unlockAfterWave: number;
  color: number;
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  pistol: {
    id: 'pistol', name: 'CHRONO PISTOL', key: '1', debtCost: 7, echoDebt: 0.25, maxAmmo: 40,
    fireInterval: 0.15, damage: 12, pellets: 1, spread: 0.025, speed: 30, life: 0.9, pierce: 0,
    hitscan: false, range: 0, unlockAfterWave: 0, color: 0x6ff7ff,
  },
  scatter: {
    id: 'scatter', name: 'SCATTER COIL', key: '2', debtCost: 12, echoDebt: 0.9, maxAmmo: 14,
    fireInterval: 0.55, damage: 8, pellets: 7, spread: 0.5, speed: 26, life: 0.45, pierce: 0,
    hitscan: false, range: 0, unlockAfterWave: 0, color: 0xffc14d,
  },
  lance: {
    id: 'lance', name: 'TEMPORAL LANCE', key: '3', debtCost: 18, echoDebt: 1.8, maxAmmo: 7,
    fireInterval: 0.8, damage: 60, pellets: 1, spread: 0, speed: 46, life: 0.7, pierce: 99,
    hitscan: false, range: 0, unlockAfterWave: 0, color: 0xb18cff,
  },
  laser: {
    id: 'laser', name: 'VISOR LASER', key: '4', debtCost: 12, echoDebt: 0.06, maxAmmo: 70,
    fireInterval: 0.07, damage: 5.5, pellets: 1, spread: 0, speed: 0, life: 0, pierce: 99,
    hitscan: true, range: 17, unlockAfterWave: 2, color: 0xff3b6b,
  },
};

export const WEAPON_ORDER: WeaponId[] = ['pistol', 'scatter', 'lance', 'laser'];

export function isUnlocked(id: WeaponId, wavesCleared: number): boolean {
  return wavesCleared >= WEAPONS[id].unlockAfterWave;
}

/** Ammo and cooldown state for the single weapon CHAGY can hold at a time. */
export class Arsenal {
  current: WeaponId | null = null;
  ammo = 0;
  cooldown = 0;

  /** Materialize a weapon. Costs debt; refills ammo. Returns whether a Backlash was triggered, or null if refused. */
  materialize(id: WeaponId, debt: TimeDebt, wavesCleared: number): { backlash: boolean } | null {
    if (!isUnlocked(id, wavesCleared)) return null;
    const def = WEAPONS[id];
    this.current = id;
    this.ammo = def.maxAmmo;
    this.cooldown = 0.12;
    return { backlash: debt.add(def.debtCost) };
  }

  dematerialize(): void {
    this.current = null;
    this.ammo = 0;
  }

  update(dt: number): void {
    if (this.cooldown > 0) this.cooldown = Math.max(0, this.cooldown - dt);
  }

  canFire(): boolean {
    return this.current !== null && this.ammo > 0 && this.cooldown <= 0;
  }

  /**
   * Spend one shot. Returns the weapon fired, or null if it could not fire. Empties the weapon at
   * zero ammo. `rate` scales the cooldown (0.6 = 40% faster) and `free` skips the ammo cost.
   */
  consumeShot(opts: { rate?: number; free?: boolean } = {}): WeaponId | null {
    if (!this.canFire() || this.current === null) return null;
    const id = this.current;
    if (!opts.free) this.ammo -= 1;
    this.cooldown = WEAPONS[id].fireInterval * (opts.rate ?? 1);
    if (this.ammo <= 0) {
      this.current = null;
      this.ammo = 0;
    }
    return id;
  }
}
