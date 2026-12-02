import type { Rng } from './rng';
import type { EnemyKind } from './waves';
import type { Region } from './map';

/** Kills needed to reach each tier. Tiers unlock weapons and widen what the world throws at you. */
export const TIER_KILLS = [0, 8, 24, 50, 90] as const;
export const MAX_TIER = TIER_KILLS.length - 1;

export function tierFor(kills: number): number {
  let t = 0;
  for (let i = 0; i < TIER_KILLS.length; i++) if (kills >= TIER_KILLS[i]) t = i;
  return t;
}

export const maxAlive = (tier: number): number => 8 + tier * 2;

/** What a group of hostiles is made of. Heavier groups come with higher tiers, the city fields drones, the coast brutes. */
export function composeGroup(rng: Rng, tier: number, region: Region, size: number): EnemyKind[] {
  const out: EnemyKind[] = [];
  for (let i = 0; i < size; i++) {
    const r = rng.next();
    const droneP = (region === 'city' ? 0.4 : region === 'campus' ? 0.25 : region === 'desert' ? 0.34 : 0.14) + tier * 0.04;
    const bruteP = tier >= 2 ? (region === 'coast' || region === 'industrial' ? 0.3 : 0.1) + (tier - 2) * 0.06 : 0;
    if (r < bruteP) out.push('brute');
    else if (tier >= 1 && r < bruteP + droneP) out.push('drone');
    else out.push('scrapper');
  }
  return out;
}

export function campSize(rng: Rng, tier: number): number {
  return 3 + Math.min(tier, 3) + (rng.chance(0.4) ? 1 : 0);
}

/**
 * Keeps the open world interesting: a roaming patrol every 25 to 40 seconds while the player is
 * not already swamped. Heat climbs with kills in quick succession and bleeds off when things
 * go quiet, so a rampage draws bigger patrols and a quiet stroll gets a breather.
 */
export class ThreatDirector {
  heat = 0;
  private timer = 14;

  constructor(private readonly rng: Rng) {}

  reset(): void {
    this.heat = 0;
    this.timer = 14;
  }

  onKill(): void {
    this.heat = Math.min(1, this.heat + 0.09);
  }

  /** Returns a patrol to spawn now, or null. */
  update(dt: number, alive: number, tier: number, region: Region, safe: boolean): EnemyKind[] | null {
    this.heat = Math.max(0, this.heat - dt * 0.018);
    if (safe) return null;
    this.timer -= dt;
    if (this.timer > 0) return null;
    this.timer = 25 + this.rng.next() * 15 - this.heat * 10;
    if (alive >= maxAlive(tier)) return null;
    const size = 2 + Math.min(3, tier) + (this.heat > 0.5 ? 1 : 0);
    return composeGroup(this.rng, tier, region, size);
  }
}
