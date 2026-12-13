import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { CATALOG } from '../src/core/economy/catalog';
import { PILOT_SET_SIZE } from '../src/core/economy/cards';
import { SLAB_REWARDS, distinctCards, slabRewardsFor, validateSlabRewards } from '../src/core/economy/slabRewards';

const ids = new Set(CATALOG.map((c) => c.id));

describe('slab rewards', () => {
  it('the shipped table is valid and not in the catalog', () => {
    expect(validateSlabRewards(SLAB_REWARDS, ids)).toEqual([]);
    for (const r of SLAB_REWARDS) expect(ids.has(r.id)).toBe(false);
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
    const bad = (r: object) => validateSlabRewards([{ id: 'x', slot: 'echo', name: 'A', blurb: 'b', distinctCards: 1, color: [0.5, 1, 1], ...r } as never], ids);
    expect(bad({ color: [1, 0.1, 0.1] }).join()).toMatch(/red/);
    expect(bad({ emissive: 9 }).join()).toMatch(/emissive/);
    expect(bad({ blurb: 'Raise your portfolio value' }).join()).toMatch(/wording/);
    expect(bad({ distinctCards: 0 }).join()).toMatch(/distinctCards/);
    expect(bad({ id: 'echo.cyan' }).join()).toMatch(/catalog/);
  });
  it('is not imported by the game yet', () => {
    const src = readFileSync('src/core/economy/catalog.ts', 'utf8') + readFileSync('src/core/economy/shop.ts', 'utf8');
    expect(src).not.toMatch(/slabRewards/);
  });
});
