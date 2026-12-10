import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MEMORIES, SETS, memoryFile } from '../src/core/market/memories';
import { RARITIES } from '../src/core/market/rules';
import { KNOT_TITLE, SET_REWARDS, SPARE_PRICE_SOL, completedBy, setProgress, spareIds } from '../src/core/market/sets';

const files = (set: string): string[] => MEMORIES.filter((m) => m.set === set).map(memoryFile);

describe('set progress', () => {
  it('has three sets of six slots, empty at the start', () => {
    const progress = setProgress(new Set());
    expect(progress.map((p) => [p.set, p.have, p.total, p.complete])).toEqual([['lab', 0, 6, false], ['singularity', 0, 6, false], ['garage', 0, 6, false]]);
  });

  it('lists the slots in table order: Commons, Rares, then the Epic', () => {
    for (const p of setProgress(new Set())) expect(p.slots.map((s) => s.rarity)).toEqual([0, 0, 0, 1, 1, 2]);
  });

  it('counts each Memory once however many copies there are', () => {
    // the owned set holds file stems, so a duplicate cannot add to it
    const owned = new Set([files('lab')[0], files('lab')[0], files('garage')[2]]);
    const p = setProgress(owned);
    expect(p[0].have).toBe(1);
    expect(p[2].have).toBe(1);
  });

  it('ignores the Knot and unknown files', () => {
    expect(setProgress(new Set(['the-knot', 'overclock-legendary'])).every((p) => p.have === 0)).toBe(true);
  });

  it('completes a set exactly when its sixth Memory arrives', () => {
    for (const set of SETS) {
      const need = files(set.slug);
      const owned = new Set<string>();
      need.forEach((file, i) => {
        const done = completedBy(owned, file);
        expect(done, `${set.slug} #${i + 1}`).toBe(i === need.length - 1 ? set.slug : null);
        owned.add(file);
      });
      expect(setProgress(owned).find((p) => p.set === set.slug)?.complete).toBe(true);
    }
  });

  it('does not complete a set for a Memory it already had, or for the Knot', () => {
    const lab = new Set(files('lab'));
    expect(completedBy(lab, files('lab')[0])).toBeNull();
    expect(completedBy(new Set(), 'the-knot')).toBeNull();
    expect(completedBy(new Set(), 'not-a-memory')).toBeNull();
  });

  it('property: progress only goes up as Memories arrive, and a completion shows in the progress', () => {
    const any = fc.constantFrom(...MEMORIES.map(memoryFile));
    fc.assert(
      fc.property(fc.array(any, { maxLength: 60 }), (arrivals) => {
        let owned = new Set<string>();
        for (const file of arrivals) {
          const before = setProgress(owned);
          const done = completedBy(owned, file);
          owned = new Set(owned).add(file);
          const after = setProgress(owned);
          after.forEach((p, i) => expect(p.have).toBeGreaterThanOrEqual(before[i].have));
          if (done) expect(after.find((p) => p.set === done)?.complete).toBe(true);
          if (!done) for (const p of after) if (p.complete) expect(before.find((b) => b.set === p.set)?.complete).toBe(true);
        }
      }),
      { numRuns: 200 },
    );
  });
});

describe('rewards', () => {
  it('gives each set a title and a colour kind, and the Knot a title of its own', () => {
    expect(Object.keys(SET_REWARDS).sort()).toEqual(SETS.map((s) => s.slug).sort());
    expect(SET_REWARDS.lab).toEqual({ title: 'MAD SCIENTIST', kind: 'visor' });
    expect(SET_REWARDS.singularity.title).toBe('CAGE BREAKER');
    expect(SET_REWARDS.garage.title).toBe('EXPENSIVE CHRISTMAS');
    expect(KNOT_TITLE).toBe('OWED AND PAID');
  });
});

describe('sell spare', () => {
  it('keeps one copy of each Memory and marks the rest spare', () => {
    const spare = spareIds([
      { id: 'c', file: 'lab-lab-ablaze' }, { id: 'a', file: 'lab-lab-ablaze' }, { id: 'b', file: 'lab-lab-ablaze' },
      { id: 'x', file: 'the-knot' },
    ]);
    expect([...spare].sort()).toEqual(['b', 'c']);
  });

  it('marks nothing spare when there are no duplicates', () => {
    expect(spareIds([{ id: '1', file: 'a' }, { id: '2', file: 'b' }]).size).toBe(0);
    expect(spareIds([]).size).toBe(0);
  });

  it('keeps the same copy whatever the order', () => {
    const copies = [{ id: 'q', file: 'f' }, { id: 'a', file: 'f' }, { id: 'm', file: 'f' }];
    expect([...spareIds(copies)].sort()).toEqual([...spareIds([...copies].reverse())].sort());
  });

  it('never leaves a Memory with no kept copy', () => {
    fc.assert(
      fc.property(fc.array(fc.record({ id: fc.uuid(), file: fc.constantFrom('a', 'b', 'c') }), { maxLength: 30 }), (copies) => {
        const spare = spareIds(copies);
        for (const file of new Set(copies.map((c) => c.file))) expect(copies.filter((c) => c.file === file && !spare.has(c.id))).toHaveLength(1);
      }),
      { numRuns: 200 },
    );
  });

  it('has a price for every rarity, rising with rarity', () => {
    expect(SPARE_PRICE_SOL).toHaveLength(RARITIES.length);
    for (let i = 1; i < SPARE_PRICE_SOL.length; i++) expect(SPARE_PRICE_SOL[i]).toBeGreaterThan(SPARE_PRICE_SOL[i - 1]);
  });
});
