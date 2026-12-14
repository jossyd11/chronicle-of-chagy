import { rankOf } from './rank';
import type { EconomyState } from './state';

/**
 * The trading cards of Series 1 as the game sees them (docs/CARDS_BLUEPRINT.md, D1 and D2): which
 * milestone unlocks each card, and what completing the set earns.
 *
 * Nothing here is saved. A card is unlocked when the player's existing, synced numbers (rescues,
 * contracts, runs, kills, Daily Challenges, rank) meet its rule, so cards work offline, survive the
 * server ledger and the one-time import, and can never be gained or lost by anything but play.
 * Owning a card, or the set reward, is cosmetic only: it never touches combat, Time Debt or the
 * Daily Challenge (this module imports nothing from them, and a test keeps it that way).
 *
 * Names, stats and art live in the UI chunk (`ui/economy/cardsData.ts`, generated from
 * `cards/series1.json`); this file keeps only what the rules need. `tests/economy.cards.test.ts`
 * checks the two against the card data.
 */
export type CardRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';

export type CardRule =
  | { rule: 'start' }
  | { rule: 'rescues' | 'contracts' | 'runs' | 'kills' | 'dailies' | 'rank'; n: number };

export interface CardEntry {
  id: string;
  number: number;
  rarity: CardRarity;
  unlock: CardRule;
}

/** The size of the full series. The pilot set is the first 18 cards; wave 1 adds cards 19 to 29. */
export const CARD_SERIES_SIZE = 72;
/** The pilot set the CHRONICLER title is tied to: cards 1 to 18. It stays 18 as the series grows, so the title's rule never moves under players who earned it. */
export const PILOT_SET_SIZE = 18;

const at = (id: string, number: number, rarity: CardRarity, unlock: CardRule): CardEntry => ({ id, number, rarity, unlock });

/**
 * Pilot set. The thresholds are tuning, set with `tools/card-foundry/pacing.ts` (docs/ECONOMY.md,
 * "Card pacing"): about four cards on the first day to hook, common and uncommon cards early, the
 * epic and legendary ones behind rank or volume, and the last card out of reach for a few weeks of
 * regular play. The pacing test keeps these inside those bands. Change a row, run the simulator,
 * read the table.
 */
export const CARDS: readonly CardEntry[] = [
  at('hero-chagy', 1, 'legendary', { rule: 'start' }),
  at('ally-prime', 2, 'legendary', { rule: 'rescues', n: 1 }),
  at('ally-pako', 3, 'legendary', { rule: 'dailies', n: 10 }),
  at('ally-rookie', 4, 'common', { rule: 'rescues', n: 3 }),
  at('ally-hacker', 5, 'uncommon', { rule: 'rescues', n: 15 }),
  at('ally-brawler', 6, 'uncommon', { rule: 'dailies', n: 5 }),
  at('ally-overclocked', 7, 'rare', { rule: 'dailies', n: 8 }),
  at('enemy-maru', 8, 'legendary', { rule: 'rank', n: 12 }),
  at('enemy-bigbang', 9, 'epic', { rule: 'rank', n: 18 }),
  at('enemy-hunter-drone', 10, 'common', { rule: 'kills', n: 60 }),
  at('weapon-horizon-rail', 11, 'epic', { rule: 'runs', n: 6 }),
  at('weapon-temporal-lance', 12, 'rare', { rule: 'kills', n: 600 }),
  at('vehicle-robotic-crab', 13, 'rare', { rule: 'contracts', n: 6 }),
  at('region-mend-dome', 14, 'epic', { rule: 'dailies', n: 6 }),
  at('region-yawa-zone', 15, 'rare', { rule: 'runs', n: 36 }),
  at('moment-unbinding', 16, 'epic', { rule: 'rescues', n: 10 }),
  at('moment-thaw', 17, 'epic', { rule: 'dailies', n: 4 }),
  at('relic-echo-shadow', 18, 'rare', { rule: 'runs', n: 1 }),

  // Wave 1 (C8): CHAGY and the allies in action, and the rest of the arsenal. Tuned with the simulator like the pilot,
  // and kept off the first day: the hook is the pilot's, these are the long tail.
  at('hero-chagy-lance', 19, 'rare', { rule: 'runs', n: 40 }),
  at('hero-chagy-scatter', 20, 'rare', { rule: 'rescues', n: 45 }),
  at('hero-chagy-hammer', 21, 'rare', { rule: 'contracts', n: 40 }),
  at('moment-hack-heist', 22, 'rare', { rule: 'contracts', n: 20 }),
  at('moment-hold-the-line', 23, 'epic', { rule: 'dailies', n: 14 }),
  at('moment-roaming-cages', 24, 'uncommon', { rule: 'rescues', n: 12 }),
  at('weapon-pistol', 25, 'common', { rule: 'runs', n: 8 }),
  at('weapon-scatter', 26, 'uncommon', { rule: 'kills', n: 900 }),
  at('weapon-laser', 27, 'rare', { rule: 'runs', n: 28 }),
  at('weapon-hammer', 28, 'rare', { rule: 'kills', n: 2000 }),
  at('weapon-seeker', 29, 'epic', { rule: 'rank', n: 24 }),
];

/** The pilot set: cards 1 to 18. */
export const PILOT_CARDS: readonly CardEntry[] = CARDS.filter((c) => c.number <= PILOT_SET_SIZE);

/** How many of the pilot cards the player has: what the CHRONICLER title counts, so later waves never change it. */
export function pilotUnlockedCount(s: EconomyState): number {
  return PILOT_CARDS.filter((c) => cardUnlocked(s, c)).length;
}

export const CARD_BY_ID: ReadonlyMap<string, CardEntry> = new Map(CARDS.map((c) => [c.id, c]));

/** Where each listed card can be found, by card id. Empty until real listings exist (docs/CARDS_BLUEPRINT.md, Addendum A). */
export const CARD_LISTINGS: Readonly<Record<string, string>> = {};

/** A listing link is shown only if it is a plain https address. */
export function safeListing(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && !u.username && !u.password ? u.href : null;
  } catch {
    return null;
  }
}

/** How far a rule is: what the player has and what it needs. */
export function ruleProgress(s: EconomyState, r: CardRule): { have: number; need: number } {
  switch (r.rule) {
    case 'start': return { have: 1, need: 1 };
    case 'rescues': return { have: s.stats.rescues, need: r.n };
    case 'contracts': return { have: s.stats.contracts, need: r.n };
    case 'runs': return { have: s.stats.runs, need: r.n };
    case 'kills': return { have: s.stats.kills, need: r.n };
    case 'dailies': return { have: s.stats.dailies, need: r.n };
    case 'rank': return { have: rankOf(s.xp), need: r.n };
  }
}

/** The unlock condition in words, for a card the player does not have yet. */
export function ruleText(r: CardRule): string {
  switch (r.rule) {
    case 'start': return 'Yours from the start';
    case 'rescues': return `Free ${r.n} ${r.n === 1 ? 'ally' : 'allies'} from the rift`;
    case 'contracts': return `Complete ${r.n} contracts`;
    case 'runs': return `Finish ${r.n} ${r.n === 1 ? 'run' : 'runs'}`;
    case 'kills': return `Defeat ${r.n} enemies`;
    case 'dailies': return `Play the Daily Challenge on ${r.n} ${r.n === 1 ? 'day' : 'different days'}`;
    case 'rank': return `Reach rank ${r.n}`;
  }
}

export function cardUnlocked(s: EconomyState, c: CardEntry): boolean {
  const p = ruleProgress(s, c.unlock);
  return p.have >= p.need;
}

export function unlockedCardIds(s: EconomyState): string[] {
  return CARDS.filter((c) => cardUnlocked(s, c)).map((c) => c.id);
}

export interface CardBookEntry {
  card: CardEntry;
  unlocked: boolean;
  /** Progress toward the unlock, capped at the need. */
  have: number;
  need: number;
  how: string;
  /** A safe https listing link, or null. */
  find: string | null;
}

export interface CardBookView {
  entries: CardBookEntry[];
  unlocked: number;
  total: number;
  complete: boolean;
}

export function cardBook(s: EconomyState, listings: Readonly<Record<string, string>> = CARD_LISTINGS): CardBookView {
  const entries = CARDS.map((card) => {
    const p = ruleProgress(s, card.unlock);
    return { card, unlocked: p.have >= p.need, have: Math.min(p.have, p.need), need: p.need, how: ruleText(card.unlock), find: safeListing(listings[card.id]) };
  });
  const unlocked = entries.filter((e) => e.unlocked).length;
  return { entries, unlocked, total: entries.length, complete: unlocked === entries.length };
}

/**
 * Which unlocked cards the player has not been shown yet (the free first card never counts).
 * `seen` is null until the Cards tab has been opened once.
 */
export function unseenCards(unlocked: readonly string[], seen: ReadonlySet<string> | null): string[] {
  return unlocked.filter((id) => CARD_BY_ID.get(id)?.unlock.rule !== 'start' && !seen?.has(id));
}

/** Reads the saved "seen" list: unknown ids dropped, a missing or damaged value is null (never opened). */
export function parseSeenCards(raw: string | null): Set<string> | null {
  if (!raw) return null;
  try {
    const v: unknown = JSON.parse(raw);
    if (!Array.isArray(v)) return null;
    return new Set(v.filter((id): id is string => typeof id === 'string' && CARD_BY_ID.has(id)).slice(0, 500));
  } catch {
    return null;
  }
}

export function serializeSeenCards(ids: Iterable<string>): string {
  return JSON.stringify([...new Set(ids)].filter((id) => CARD_BY_ID.has(id)).sort());
}
