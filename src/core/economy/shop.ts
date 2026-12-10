import { BY_ID, CATALOG, SLOTS, type Cosmetic, type Slot } from './catalog';
import { post, type EconomyState } from './state';
import { rankOf } from './rank';

export type Verdict = { ok: true } | { ok: false; reason: string };
const no = (reason: string): Verdict => ({ ok: false, reason });

export function canBuy(s: EconomyState, id: string): Verdict {
  const c = BY_ID.get(id);
  if (!c) return no('unknown item');
  if (s.owned.includes(id)) return no('owned');
  if (c.source.kind !== 'shop') return no('not for sale');
  if (c.source.minRank && rankOf(s.xp) < c.source.minRank) return no(`rank ${c.source.minRank}`);
  if (s.shards < c.source.price) return no('not enough shards');
  return { ok: true };
}

/** Buy an item: one spend line, then it is owned (and equipped if its slot still wears the default). */
export function buy(s: EconomyState, id: string, now: number): EconomyState {
  if (!canBuy(s, id).ok) return s;
  const c = BY_ID.get(id)!;
  const price = (c.source as { price: number }).price;
  const paid = post(s, { k: `buy:${id}`, t: 'spend', c: 'shards', n: price, why: `buy ${id}`, at: now });
  if (paid === s) return s;
  return { ...paid, owned: [...paid.owned, id] };
}

export function equip(s: EconomyState, id: string): EconomyState {
  const c = BY_ID.get(id);
  if (!c || !s.owned.includes(id)) return s;
  return { ...s, equipped: { ...s.equipped, [c.slot]: id } };
}

/** Has the player met an earned item's condition? */
export function unlocked(s: EconomyState, c: Cosmetic): boolean {
  const src = c.source;
  if (src.kind === 'default') return true;
  if (src.kind !== 'earn') return false;
  switch (src.rule) {
    case 'rank': return rankOf(s.xp) >= src.n;
    case 'contracts': return s.stats.contracts >= src.n;
    case 'runs': return s.stats.runs >= src.n;
    case 'daily': return s.stats.dailies >= src.n;
  }
}

/** Grant every earned item whose condition is now met. Returns the new state and the ids granted this time. */
export function grantUnlocks(s: EconomyState): { state: EconomyState; granted: string[] } {
  const granted: string[] = [];
  let owned = s.owned;
  for (const c of CATALOG) if (c.source.kind === 'earn' && !owned.includes(c.id) && unlocked(s, c)) { owned = [...owned, c.id]; granted.push(c.id); }
  return granted.length ? { state: { ...s, owned }, granted } : { state: s, granted };
}

/**
 * Grant the rewards of the sets the player has finished in the Debt Exchange. `sets` comes from outside the
 * game (the market page writes it), so it is not trusted: unknown names grant nothing, and what a name
 * grants is cosmetic only, the same items the shop sells, added to `owned` and nothing else.
 */
export function grantMemoryRewards(s: EconomyState, sets: readonly string[]): { state: EconomyState; granted: string[] } {
  const granted: string[] = [];
  let owned = s.owned;
  for (const c of CATALOG) if (c.source.kind === 'memory' && sets.includes(c.source.set) && !owned.includes(c.id)) { owned = [...owned, c.id]; granted.push(c.id); }
  return granted.length ? { state: { ...s, owned }, granted } : { state: s, granted };
}

export interface BookEntry {
  item: Cosmetic;
  owned: boolean;
  equipped: boolean;
  /** For an item not yet owned: how to get it, in words. */
  how: string;
}

export interface BookSet {
  slot: Slot;
  entries: BookEntry[];
  owned: number;
}

function howTo(c: Cosmetic): string {
  const src = c.source;
  if (src.kind === 'default') return 'Yours from the start';
  if (src.kind === 'shop') return `${src.price} shards${src.minRank ? ` · rank ${src.minRank}` : ''}`;
  return c.blurb;
}

/** The collection book: every cosmetic by set, owned or not, with how to get the missing ones. */
/** `market: false` hides Debt Exchange items the player does not own: builds without the market cannot earn them. */
export function collectionBook(s: EconomyState, market = true): BookSet[] {
  return SLOTS.map((slot) => {
    const entries = CATALOG.filter((c) => c.slot === slot && (market || c.source.kind !== 'memory' || s.owned.includes(c.id))).map((item) => ({ item, owned: s.owned.includes(item.id), equipped: s.equipped[slot] === item.id, how: howTo(item) }));
    return { slot, entries, owned: entries.filter((e) => e.owned).length };
  });
}
