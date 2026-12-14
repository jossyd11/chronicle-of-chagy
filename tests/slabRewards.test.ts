import { describe, expect, it } from 'vitest';
import { CATALOG, BY_ID } from '../src/core/economy/catalog';
import { PILOT_SET_SIZE } from '../src/core/economy/cards';
import { grantUnlocks, unlocked } from '../src/core/economy/shop';
import { newEconomy } from '../src/core/economy/state';
import { SLAB_REWARDS, distinctCards, slabRewardsFor, validateSlabRewards } from '../src/core/economy/slabRewards';

// validateSlabRewards' own "not in the catalog" check is meant for a table that is not yet wired in
// (it is how the pre-catalog table caught an id collision); here it is wired in on purpose, against
// the catalog with the slab entries removed, so the check still means something.
const idsWithoutSlabs = new Set(CATALOG.filter((c) => c.source.kind !== 'slab').map((c) => c.id));

describe('slab rewards', () => {
  it('the shipped table is valid, and every row is in the catalog exactly once, as a slab source', () => {
    expect(validateSlabRewards(SLAB_REWARDS, idsWithoutSlabs)).toEqual([]);
    for (const r of SLAB_REWARDS) {
      const c = BY_ID.get(r.id);
      expect(c, r.id).toBeDefined();
      expect(c!.source).toEqual({ kind: 'slab', distinctCards: r.distinctCards });
      expect(c!.slot).toBe(r.slot);
    }
  });
  it('the top reward needs the whole pilot set, in rising order', () => {
    expect(Math.max(...SLAB_REWARDS.map((r) => r.distinctCards))).toBe(PILOT_SET_SIZE);
    const n = SLAB_REWARDS.map((r) => r.distinctCards);
    expect(n).toEqual([...n].sort((a, b) => a - b));
  });
  it('counts different cards, not copies', () => {
    expect(distinctCards(['a', 'a', 'a'])).toBe(1);
    expect(slabRewardsFor(0)).toEqual([]);
    expect(slabRewardsFor(5).map((r) => r.distinctCards)).toEqual([1, 5]);
  });
  it('catches bad edits', () => {
    const bad = (r: object) => validateSlabRewards([{ id: 'x', slot: 'echo', name: 'A', blurb: 'b', distinctCards: 1, color: [0.5, 1, 1], ...r } as never], idsWithoutSlabs);
    expect(bad({ color: [1, 0.1, 0.1] }).join()).toMatch(/red/);
    expect(bad({ emissive: 9 }).join()).toMatch(/emissive/);
    expect(bad({ blurb: 'Raise your portfolio value' }).join()).toMatch(/wording/);
    expect(bad({ distinctCards: 0 }).join()).toMatch(/distinctCards/);
    expect(bad({ id: 'echo.cyan' }).join()).toMatch(/catalog/);
  });
  it('stays unreachable for a real player: slabCardIds is empty on a fresh save and after import', () => {
    const s = newEconomy(0);
    expect(s.slabCardIds).toEqual([]);
    for (const r of SLAB_REWARDS) expect(unlocked(s, BY_ID.get(r.id)!)).toBe(false);
    expect(grantUnlocks(s).granted).toEqual([]);
  });

  it('grants the right rewards once slabs are attested, in the catalog\'s normal way', () => {
    // this is the shape a verified claim would eventually set; nothing in the game can set it today
    const s = { ...newEconomy(0), slabCardIds: ['hero-chagy', 'ally-prime', 'ally-pako', 'ally-rookie', 'ally-hacker'] };
    const { granted } = grantUnlocks(s);
    expect(granted.sort()).toEqual(['echo.slab.glass', 'title.slab.holder'].sort());
  });
});
