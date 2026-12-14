import { rankOf } from './rank';
import type { EconomyState } from './state';

/**
 * Relics: on-chain collectibles for achievements (Metaplex Core assets in the YAWA ZONE RELICS
 * collection). Free to the player: the server mints and pays, and the player only links a wallet
 * by signing a message. One of each per wallet.
 *
 * Every condition reads the economy state the server keeps (runs, contracts, Daily Challenges,
 * rank, season items), so the server, not the game, decides who has earned what. Pure.
 */

export type RelicId = 'first-light' | 'contract-breaker' | 'daily-runner' | 'time-keeper' | 'legion-captain' | 's1-vanguard' | 's1-legend';

export interface Relic {
  id: RelicId;
  name: string;
  /** How to earn it, in words. */
  how: string;
  /** The collectible's story, in its metadata. */
  lore: string;
  earned(s: EconomyState): boolean;
  /** Art colour (the card's glow), in the player palette. */
  hue: string;
}

export const RELIC_COLLECTION = {
  name: 'YAWA ZONE RELICS',
  symbol: 'YZRELIC',
  description: 'Achievements from YAWA ZONE: Chronicle of CHAGY, earned in the game and minted free to the player.',
} as const;

export const RELICS: readonly Relic[] = [
  { id: 'first-light', name: 'FIRST LIGHT', how: 'Finish your first run.', lore: 'The first time the zone let CHAGY walk out again.', earned: (s) => s.stats.runs >= 1, hue: '#6ff7ff' },
  { id: 'contract-breaker', name: 'CONTRACT BREAKER', how: 'Complete 5 contracts.', lore: 'Five debts collected, five contracts closed.', earned: (s) => s.stats.contracts >= 5, hue: '#19e3c9' },
  { id: 'daily-runner', name: 'DAILY RUNNER', how: 'Complete 3 Daily Challenges.', lore: 'The same world as everyone else, three days running.', earned: (s) => s.stats.dailies >= 3, hue: '#53fc18' },
  { id: 'time-keeper', name: 'TIME KEEPER', how: 'Reach Legion rank 5.', lore: 'Rank 5 of the Legion: time owes you now.', earned: (s) => rankOf(s.xp) >= 5, hue: '#ffd34d' },
  { id: 'legion-captain', name: 'LEGION CAPTAIN', how: 'Reach Legion rank 10.', lore: 'Rank 10. The Legion follows your echo.', earned: (s) => rankOf(s.xp) >= 10, hue: '#ffb347' },
  { id: 's1-vanguard', name: 'SEASON 1 VANGUARD', how: 'Reach tier 15 of the Season 1 track.', lore: 'Halfway through the first season of the zone.', earned: (s) => s.owned.includes('title.s1.vanguard'), hue: '#b89cff' },
  { id: 's1-legend', name: 'SEASON 1 LEGEND', how: 'Finish the whole Season 1 track (tier 30).', lore: 'Every tier of the first season. Few walked that far.', earned: (s) => s.owned.includes('title.s1.legend'), hue: '#ffffff' },
];

export const RELIC_BY_ID: ReadonlyMap<string, Relic> = new Map(RELICS.map((r) => [r.id, r]));

/** Metaplex metadata (the JSON the asset's `uri` points to). */
export function relicMetadata(r: Relic, site: string): Record<string, unknown> {
  return {
    name: r.name,
    symbol: RELIC_COLLECTION.symbol,
    description: `${r.lore} ${r.how}`,
    image: `${site}/relics/art/${r.id}.png`,
    external_url: `${site}/relics/`,
    attributes: [
      { trait_type: 'Game', value: 'YAWA ZONE' },
      { trait_type: 'How', value: r.how },
    ],
    properties: { category: 'image', files: [{ uri: `${site}/relics/art/${r.id}.png`, type: 'image/png' }] },
  };
}
