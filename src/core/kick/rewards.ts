import type { EffectKind } from './kickTypes';

export interface KickRewardDef {
  effect: EffectKind;
  title: string;
  description: string;
  cost: number;
  color: string;
}

/**
 * The channel point rewards Streamer Mode can add to a streamer's channel. Redemptions stay
 * pending until the game either plays the effect (accept) or cannot (reject, which refunds the
 * viewer's points), so they must not skip the request queue.
 */
export const KICK_REWARDS: readonly KickRewardDef[] = [
  { effect: 'swarm', title: 'YZG: Send a robot swarm', description: 'Sends a robot swarm at the streamer in YAWA ZONE GENESIS. Refunded if no run is in progress.', cost: 500, color: '#ff3b5c' },
  { effect: 'heal', title: 'YZG: Heal the streamer', description: 'Repairs the streamer in YAWA ZONE GENESIS. Refunded if no run is in progress.', cost: 300, color: '#53fc18' },
  { effect: 'power', title: 'YZG: Supply drop', description: 'Drops a power-up next to the streamer in YAWA ZONE GENESIS. Refunded if no run is in progress.', cost: 400, color: '#ffb347' },
];

/** The effect a redeemed reward plays, by its title (null for the streamer's other rewards). */
export function rewardEffect(title: unknown): EffectKind | null {
  if (typeof title !== 'string') return null;
  return KICK_REWARDS.find((r) => r.title === title)?.effect ?? null;
}
