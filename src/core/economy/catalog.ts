import { ECONOMY } from './config';

/** Where a cosmetic comes from. `default` items are owned from the start. */
export type Source =
  | { kind: 'default' }
  | { kind: 'shop'; price: number; minRank?: number }
  | { kind: 'earn'; rule: 'rank' | 'contracts' | 'runs' | 'daily'; n: number }
  /** Earned by finishing a set of Memories in the Debt Exchange (`set` is a set slug, or `knot`). Granted by `grantMemoryRewards`, never derived from this state. */
  | { kind: 'memory'; set: string };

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
  title('captain', 'LEGION CAPTAIN', 'LEGION CAPTAIN', 'Reach rank 10.', { kind: 'earn', rule: 'rank', n: 10 }),

  // Debt Exchange set rewards: a colour and a title for each finished set, a title for the Knot (docs/TIME_MARKET.md)
  visor('prototype', 'PROTOTYPE BLUE', 'The lens from his first prototype. Finish The Lab in the Debt Exchange.', [0.3, 0.6, 1.0], { kind: 'memory', set: 'lab' }),
  title('scientist', 'MAD SCIENTIST', 'MAD SCIENTIST', 'He says it loudly. Finish The Lab in the Debt Exchange.', { kind: 'memory', set: 'lab' }),
  echo('neural', 'NEURAL MAGENTA', 'A port in the skull, glowing. Finish The Singularity in the Debt Exchange.', [0.9, 0.4, 1.0], { kind: 'memory', set: 'singularity' }),
  title('cage', 'CAGE BREAKER', 'CAGE BREAKER', 'The door swings wide. Finish The Singularity in the Debt Exchange.', { kind: 'memory', set: 'singularity' }),
  echo('stasis', 'STASIS LIME', 'Stasis light, thawing. Finish The Garage in the Debt Exchange.', [0.75, 1.0, 0.35], { kind: 'memory', set: 'garage' }),
  title('christmas', 'EXPENSIVE CHRISTMAS', 'EXPENSIVE CHRISTMAS', 'Someone owes someone. Finish The Garage in the Debt Exchange.', { kind: 'memory', set: 'garage' }),
  title('owed', 'OWED AND PAID', 'OWED AND PAID', 'Time was owed. Free The Knot in the Debt Exchange.', { kind: 'memory', set: 'knot' }),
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
