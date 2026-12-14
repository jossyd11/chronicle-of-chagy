import { ECONOMY } from './config';
import type { Slot } from './catalog';

/**
 * Rewards for owning real graded slabs of the card set (the slab view, docs/CARDS_ROUTE.md).
 * The table is wired into CATALOG (`catalog.ts` builds its `kind: 'slab'` entries from this one, so
 * the two can never drift) and `unlocked()`/`grantUnlocks()` in `shop.ts` read it like any other
 * earned item. It stays unreachable in practice, because `EconomyState.slabCardIds` (what this
 * reads) is server-attested and empty for every player until a real claim route exists: the gates
 * in `docs/CARDS_ROUTE.md` (G-A to G-D) are still open, and `cards/registry.json` is still empty.
 * Rules, enforced by tests:
 *  - cosmetic only: a title or an echo shadow, never currency, rank, Time Debt, score or any combat value;
 *  - the trigger is how many different cards the player holds as slabs, never the grade, the price or the number of copies,
 *    so a bigger spend cannot buy a better look;
 *  - colours stay in the player-side palette (no red) and under the emissive cap;
 *  - wording describes the look and the collection, never value, profit or returns.
 */
export interface SlabReward {
  id: string;
  slot: Extract<Slot, 'title' | 'echo'>;
  name: string;
  blurb: string;
  /** Different cards held as slabs that unlock this. */
  distinctCards: number;
  color?: readonly [number, number, number];
  emissive?: number;
  text?: string;
}

export const SLAB_REWARDS: readonly SlabReward[] = [
  { id: 'title.slab.holder', slot: 'title', name: 'SLAB HOLDER', blurb: 'Hold a slab of any card in the set.', distinctCards: 1, text: 'SLAB HOLDER' },
  { id: 'echo.slab.glass', slot: 'echo', name: 'CLEAR CASE', blurb: 'A pale wake, like light through glass. For five different cards.', distinctCards: 5, color: [0.85, 0.95, 1.0], emissive: 1.3 },
  { id: 'title.slab.curator', slot: 'title', name: 'CURATOR', blurb: 'Hold slabs of ten different cards.', distinctCards: 10, text: 'CURATOR' },
  { id: 'title.slab.archivist', slot: 'title', name: 'ARCHIVIST', blurb: 'Hold slabs of every card in the Series 1 pilot set.', distinctCards: 18, text: 'ARCHIVIST' },
];

/** Rewards unlocked by holding slabs of `distinct` different cards. */
export function slabRewardsFor(distinct: number): SlabReward[] {
  return SLAB_REWARDS.filter((r) => distinct >= r.distinctCards);
}

/** Different cards in a list of owned card ids (copies do not count twice). */
export function distinctCards(ownedCardIds: readonly string[]): number {
  return new Set(ownedCardIds).size;
}

/** Problems with the table: used by tests so a bad edit cannot ship. */
export function validateSlabRewards(table: readonly SlabReward[], catalogIds: ReadonlySet<string>): string[] {
  const errs: string[] = [];
  const seen = new Set<string>();
  for (const r of table) {
    if (seen.has(r.id) || catalogIds.has(r.id)) errs.push(`${r.id}: id is repeated or already in the catalog`);
    seen.add(r.id);
    if (r.slot === 'echo') {
      if (!r.color) errs.push(`${r.id}: an echo needs a colour`);
      else {
        const [R, G, B] = r.color;
        if (R > 0.8 && G < 0.5 && B < 0.5) errs.push(`${r.id}: red belongs to the enemies`);
      }
      if ((r.emissive ?? 1) > ECONOMY.cosmeticEmissiveCap) errs.push(`${r.id}: emissive is over the cap`);
    }
    if (r.slot === 'title' && !r.text) errs.push(`${r.id}: a title needs text`);
    if (!Number.isInteger(r.distinctCards) || r.distinctCards < 1) errs.push(`${r.id}: distinctCards must be a whole number of at least 1`);
    if (/\b(worth|value|profit|return|invest|price|earn|buy|cash)\b/i.test(`${r.name} ${r.blurb}`)) errs.push(`${r.id}: wording must not talk about value or money`);
  }
  return errs;
}
