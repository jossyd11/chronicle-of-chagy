import { PILOT_SET_SIZE } from './cards';
import { ECONOMY } from './config';
import { SLAB_REWARDS } from './slabRewards';

/** Where a cosmetic comes from. `default` items are owned from the start. */
export type Source =
  | { kind: 'default' }
  | { kind: 'shop'; price: number; minRank?: number }
  | { kind: 'earn'; rule: 'rank' | 'contracts' | 'runs' | 'daily' | 'cards'; n: number }
  /** A season track reward: owned when the player reaches this tier in this season. */
  | { kind: 'season'; season: number; tier: number }
  /** Slab rewards (docs/CARDS_ROUTE.md): owned when the player holds server-attested slabs of this many different cards. See `EconomyState.slabCardIds`. */
  | { kind: 'slab'; distinctCards: number };

export type Slot = 'echo' | 'visor' | 'title';
export const SLOTS: readonly Slot[] = ['echo', 'visor', 'title'];
export const SLOT_NAMES: Record<Slot, string> = { echo: 'ECHO SHADOWS', visor: 'VISORS', title: 'TITLES' };

export interface Cosmetic {
  id: string;
  slot: Slot;
  name: string;
  blurb: string;
  source: Source;
  /** Linear RGB of the glow (echo, visor). Absent for titles. */
  color?: readonly [number, number, number];
  /** Glow strength, at most `ECONOMY.cosmeticEmissiveCap`. */
  emissive?: number;
  /** Text shown under the name (titles). */
  text?: string;
}

const echo = (id: string, name: string, blurb: string, color: [number, number, number], source: Source, emissive = 1.4): Cosmetic => ({ id: `echo.${id}`, slot: 'echo', name, blurb, source, color, emissive });
const visor = (id: string, name: string, blurb: string, color: [number, number, number], source: Source, emissive = 1.1): Cosmetic => ({ id: `visor.${id}`, slot: 'visor', name, blurb, source, color, emissive });
const title = (id: string, name: string, text: string, blurb: string, source: Source): Cosmetic => ({ id: `title.${id}`, slot: 'title', name, blurb, source, text });

/**
 * The first cosmetics. Colours stay in the player side's palette (cyan, teal, green, gold, violet,
 * white): red belongs to MARU and the enemies, so a skin can never be mistaken for a threat.
 * The cheapest costs less than the first run's guaranteed minimum.
 */
export const CATALOG: readonly Cosmetic[] = [
  echo('cyan', 'ECHO CYAN', 'The shadow you started with.', [0.3, 0.95, 1.0], { kind: 'default' }, 1.6),
  echo('aurora', 'AURORA', 'A green wake, like light on northern ice.', [0.3, 1.0, 0.55], { kind: 'shop', price: 80 }),
  echo('sunburst', 'SUNBURST', 'Molten gold, the sun at its lowest.', [1.0, 0.8, 0.3], { kind: 'shop', price: 220 }),
  echo('violet', 'VIOLET DRIFT', 'Lance violet, softened.', [0.7, 0.55, 1.0], { kind: 'shop', price: 220 }),
  echo('ghost', 'GHOST WHITE', 'Almost nothing. Almost.', [0.95, 0.97, 1.0], { kind: 'shop', price: 320, minRank: 3 }, 1.3),

  // the default visor is exactly the beam colour the game always had, so equipping it changes nothing
  visor('cyan', 'VISOR CYAN', 'The beam CHAGY wakes with.', [0.1, 0.95, 1.0], { kind: 'default' }, 1),
  visor('emerald', 'EMERALD', 'A cold green line.', [0.25, 1.0, 0.55], { kind: 'shop', price: 160 }),
  visor('gold', 'SOLAR', 'A beam the colour of golden hour.', [1.0, 0.82, 0.35], { kind: 'shop', price: 240 }),
  visor('violet', 'AMETHYST', 'Violet through the lens.', [0.72, 0.5, 1.0], { kind: 'shop', price: 240 }),
  visor('white', 'WHITE HOT', 'Pure white, edge to edge.', [1.0, 1.0, 1.0], { kind: 'shop', price: 360, minRank: 4 }, 1.2),

  title('debtor', 'TIME DEBTOR', 'TIME DEBTOR', 'Everyone starts owing.', { kind: 'default' }),
  title('first', 'FIRST LIGHT', 'FIRST LIGHT', 'Finish your first run.', { kind: 'earn', rule: 'runs', n: 1 }),
  title('contract', 'CONTRACT BREAKER', 'CONTRACT BREAKER', 'Complete 5 contracts.', { kind: 'earn', rule: 'contracts', n: 5 }),
  title('daily', 'DAILY RUNNER', 'DAILY RUNNER', 'Complete 3 Daily Challenges.', { kind: 'earn', rule: 'daily', n: 3 }),
  title('keeper', 'TIME KEEPER', 'TIME KEEPER', 'Reach rank 5.', { kind: 'earn', rule: 'rank', n: 5 }),
  // the card set's reward (D2): a title, cosmetic only. Earned by unlocking every card (core/economy/cards.ts)
  title('chronicler', 'CHRONICLER', 'CHRONICLER', 'Unlock every card of the Series 1 pilot set.', { kind: 'earn', rule: 'cards', n: PILOT_SET_SIZE }),
  title('captain', 'LEGION CAPTAIN', 'LEGION CAPTAIN', 'Reach rank 10.', { kind: 'earn', rule: 'rank', n: 10 }),

  // Season 1 track (P8 E4): earned on the free season track, never sold
  title('s1.runner', 'RIFT RUNNER', 'RIFT RUNNER · S1', 'Season 1 track, tier 5.', { kind: 'season', season: 1, tier: 5 }),
  echo('s1.tide', 'TIDE TEAL', 'Season 1 track, tier 10.', [0.2, 0.95, 0.78], { kind: 'season', season: 1, tier: 10 }),
  title('s1.vanguard', 'SEASON VANGUARD', 'SEASON 1 VANGUARD', 'Season 1 track, tier 15.', { kind: 'season', season: 1, tier: 15 }),
  visor('s1.verdant', 'VERDANT', 'Season 1 track, tier 20.', [0.55, 1.0, 0.4], { kind: 'season', season: 1, tier: 20 }),
  echo('s1.halo', 'HALO GOLD', 'Season 1 track, tier 25.', [1.0, 0.88, 0.5], { kind: 'season', season: 1, tier: 25 }, 1.3),
  title('s1.legend', 'SEASON LEGEND', 'SEASON 1 LEGEND', 'Season 1 track, tier 30: the whole track.', { kind: 'season', season: 1, tier: 30 }),

  // Slab rewards (docs/CARDS_ROUTE.md): built from SLAB_REWARDS, the single table, so the two can never drift.
  // Stays unreachable in practice: EconomyState.slabCardIds is server-attested and empty until a real claim route
  // exists (gates G-A to G-D in docs/CARDS_ROUTE.md are still open; cards/registry.json is still empty).
  ...SLAB_REWARDS.map((r): Cosmetic => ({ id: r.id, slot: r.slot, name: r.name, blurb: r.blurb, source: { kind: 'slab', distinctCards: r.distinctCards }, color: r.color, emissive: r.emissive, text: r.text })),
];

export const BY_ID: ReadonlyMap<string, Cosmetic> = new Map(CATALOG.map((c) => [c.id, c]));

export function defaults(): Record<Slot, string> {
  const d = {} as Record<Slot, string>;
  for (const s of SLOTS) d[s] = CATALOG.find((c) => c.slot === s && c.source.kind === 'default')!.id;
  return d;
}

/** The glow a cosmetic may show: its colour scaled by its emissive strength, clamped to the cap. */
export function glowOf(c: Cosmetic): [number, number, number] | null {
  if (!c.color) return null;
  const k = Math.min(ECONOMY.cosmeticEmissiveCap, Math.max(0, c.emissive ?? 1));
  return [c.color[0] * k, c.color[1] * k, c.color[2] * k];
}

/** Hue in degrees (0..360) of a linear RGB colour. */
export function hueOf(c: readonly [number, number, number]): number {
  const [r, g, b] = c;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d < 1e-6) return 0;
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  return h < 0 ? h + 360 : h;
}

/** Red and red-magenta are the enemy colour (MARU). A skin may be near white, but never that hue. */
export function isPlayerSafe(c: readonly [number, number, number]): boolean {
  const max = Math.max(...c);
  const min = Math.min(...c);
  const saturation = max <= 0 ? 0 : (max - min) / max;
  if (saturation < 0.12) return true; // white and near white
  const h = hueOf(c);
  return !(h <= 25 || h >= 330);
}
