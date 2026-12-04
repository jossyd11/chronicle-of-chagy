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
    // the scavenged robot crews: soldiers from the start, duelists and crab-trackers from tier 1, colossi from tier 2
    // soldiers take a share of whatever the other kinds leave, so scrappers never disappear from a group
    const trooperShare = Math.min(0.5, 0.25 + tier * 0.04);
    const sentinelP = tier >= 1 ? 0.1 + tier * 0.025 + (region === 'city' || region === 'campus' ? 0.06 : 0) : 0;
    const trackerP = tier >= 1 ? 0.08 + tier * 0.02 + (region === 'desert' || region === 'coast' ? 0.07 : 0) : 0;
    const colossusP = tier >= 2 ? 0.05 + (tier - 2) * 0.03 + (region === 'industrial' ? 0.08 : 0) : 0;
    let edge = bruteP;
    if (r < edge) { out.push('brute'); continue; }
    edge += colossusP;
    if (r < edge) { out.push('colossus'); continue; }
    edge += tier >= 1 ? droneP : 0;
    if (r < edge) { out.push('drone'); continue; }
    edge += sentinelP;
    if (r < edge) { out.push('sentinel'); continue; }
    edge += trackerP;
    if (r < edge) { out.push('tracker'); continue; }
    out.push(r < edge + (1 - edge) * trooperShare ? 'trooper' : 'scrapper');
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
