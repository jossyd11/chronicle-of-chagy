import fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BY_ID, CATALOG, ECONOMY, applyRun, collectionBook, grantMemoryRewards, glowOf, isPlayerSafe, newEconomy, parseEconomy, serializeEconomy, type EconomyState, type RunSummary } from '../src/core/economy';
import { MEMORIES, SETS, memoryFile } from '../src/core/market/memories';
import { MEMORIES_KEY, SET_REWARDS, finishedSets, parseMemories, serializeMemories } from '../src/core/market/sets';
import { buildRunSummary } from '../src/core/social/runSummary';
import { computeScore } from '../src/core/social/score';
import { TimeDebt } from '../src/core/timeDebt';
import { EconomyFeature, type EconomyHost } from '../src/game/economy/EconomyFeature';
import { TITLE, createFragmentTracker, titleAria, titleLabel } from '../src/game/marketBridge';
import { persist, usePersistBackend, type PersistBackend } from '../src/game/persist';

// the node test environment has no localStorage: give the game's storage a memory backend
const data = new Map<string, string>();
const backend: PersistBackend = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
usePersistBackend(backend);
afterEach(() => { data.clear(); vi.unstubAllGlobals(); });

const T0 = Date.UTC(2026, 11, 10, 12);
const filesOf = (set: string): string[] => MEMORIES.filter((m) => m.set === set).map(memoryFile);
const memoryItems = CATALOG.filter((c) => c.source.kind === 'memory');
const run = (over: Partial<RunSummary> = {}): RunSummary => ({ runId: 'r1', score: 2000, kills: 14, seconds: 240, win: false, daily: false, contracts: [], rescues: 0, now: T0, ...over });

describe('set rewards in the catalog (TM-R5)', () => {
  it('gives each finished set a colour and a title, and the Knot a title', () => {
    for (const set of SETS) {
      const reward = SET_REWARDS[set.slug];
      const mine = memoryItems.filter((c) => c.source.kind === 'memory' && c.source.set === set.slug);
      expect(mine.map((c) => c.slot).sort(), set.slug).toEqual([reward.kind, 'title'].sort());
      expect(mine.find((c) => c.slot === 'title')?.text, set.slug).toBe(reward.title);
    }
    const knot = memoryItems.filter((c) => c.source.kind === 'memory' && c.source.set === 'knot');
    expect(knot.map((c) => c.text)).toEqual(['OWED AND PAID']);
  });

  it('only names sets that exist', () => {
    const real = new Set<string>([...SETS.map((s) => s.slug), 'knot']);
    for (const c of memoryItems) expect(real.has((c.source as { set: string }).set), c.id).toBe(true);
  });

  it('keeps every reward colour out of MARU red and under the glow cap', () => {
    for (const c of memoryItems) {
      if (!c.color) continue;
      expect(isPlayerSafe(c.color), c.id).toBe(true);
      expect(c.emissive ?? 1, c.id).toBeLessThanOrEqual(ECONOMY.cosmeticEmissiveCap);
      expect(Math.max(...(glowOf(c) ?? [0])), c.id).toBeLessThanOrEqual(ECONOMY.cosmeticEmissiveCap);
    }
  });

  it('shows the missing ones in the Collection Book with how to get them', () => {
    const book = collectionBook(newEconomy(T0));
    for (const c of memoryItems) {
      const entry = book.flatMap((s) => s.entries).find((e) => e.item.id === c.id)!;
      expect(entry.owned, c.id).toBe(false);
      expect(entry.how, c.id).toContain('Debt Exchange');
    }
  });
});

describe('granting set rewards', () => {
  it('grants exactly the items of the finished sets, once', () => {
    const s = newEconomy(T0);
    const first = grantMemoryRewards(s, ['lab']);
    expect(first.granted.sort()).toEqual(['title.scientist', 'visor.prototype']);
    expect(first.state.owned).toEqual(expect.arrayContaining(['title.scientist', 'visor.prototype']));
    expect(grantMemoryRewards(first.state, ['lab']).granted).toEqual([]);
    expect(grantMemoryRewards(first.state, ['lab', 'knot']).granted).toEqual(['title.owed']);
  });

  it('grants nothing for names it does not know', () => {
    const s = newEconomy(T0);
    for (const bad of [[], ['nope'], ['__proto__'], ['LAB'], ['']]) expect(grantMemoryRewards(s, bad), JSON.stringify(bad)).toEqual({ state: s, granted: [] });
  });

  it('does not wear what it grants, and never takes anything away', () => {
    const s = newEconomy(T0);
    const g = grantMemoryRewards(s, ['lab', 'singularity', 'garage', 'knot']).state;
    expect(g.equipped).toEqual(s.equipped);
    expect(g.owned).toEqual(expect.arrayContaining(s.owned));
    expect(g.owned.length).toBe(s.owned.length + memoryItems.length);
  });

  it('keeps a granted reward through save and load', () => {
    const g = grantMemoryRewards(newEconomy(T0), ['garage']).state;
    const back = parseEconomy(serializeEconomy(g), T0);
    expect(back.owned).toEqual(expect.arrayContaining(['echo.stasis', 'title.christmas']));
  });
});

describe('a set reward changes no combat, Time Debt or Daily Challenge score', () => {
  const sets = fc.array(fc.constantFrom('lab', 'singularity', 'garage', 'knot', 'junk', ''), { maxLength: 8 });

  it('property: only `owned` changes, never shards, xp, stats, the ledger or the equipped set', () => {
    fc.assert(
      fc.property(sets, (list) => {
        const s = newEconomy(T0);
        const after: EconomyState = grantMemoryRewards(s, list).state;
        const { owned: _a, ...rest } = after;
        const { owned: _b, ...restBefore } = s;
        void _a; void _b;
        expect(rest).toEqual(restBefore);
      }),
      { numRuns: 200 },
    );
  });

  it('property: Time Debt, the Daily Challenge score, the run summary and the payout are the same with or without the rewards', () => {
    fc.assert(
      fc.property(sets, fc.double({ min: 0, max: 99, noNaN: true }), fc.integer({ min: 0, max: 20 }), (list, debtValue, allies) => {
        const debt = new TimeDebt();
        debt.add(debtValue);
        const before = { value: debt.value, stage: debt.stage() };
        const score = () => computeScore({ runScore: 4000, alliesFreed: allies, enemiesDefeated: 20, contractsCompleted: 1, durationSec: 120, won: true });
        const summary = () => buildRunSummary({ runScore: 4000, alliesFreed: allies, enemiesDefeated: 20, contractsCompleted: 1, durationSec: 120, region: 'savanna' }, { date: '2026-12-10', gameVersion: '1.0.0', modifierId: 'double-allies', faction: 'squirrel', outcome: 'win' });
        const plain = newEconomy(T0);
        const rewarded = grantMemoryRewards(plain, list).state;
        expect(score()).toBe(score());
        expect(summary()).toEqual(summary());
        const a = applyRun(plain, run({ win: true }));
        const b = applyRun(rewarded, run({ win: true }));
        expect(b.grant).toEqual(a.grant);
        expect(b.state.shards).toBe(a.state.shards);
        expect(b.state.xp).toBe(a.state.xp);
        expect(b.state.stats).toEqual(a.state.stats);
        expect({ value: debt.value, stage: debt.stage() }).toEqual(before);
      }),
      { numRuns: 100 },
    );
  });
});

describe('what the game reads from the market page', () => {
  it('finds the finished sets, and the Knot, in a list of owned Memories', () => {
    expect(finishedSets(new Set())).toEqual([]);
    expect(finishedSets(new Set(filesOf('lab')))).toEqual(['lab']);
    expect(finishedSets(new Set([...filesOf('lab').slice(1), ...filesOf('garage'), 'the-knot']))).toEqual(['garage', 'knot']);
  });

  it('reads the stored list defensively: junk, wrong types and unknown Memories are ignored', () => {
    expect(parseMemories(null).size).toBe(0);
    expect(parseMemories('not json').size).toBe(0);
    expect(parseMemories('{"files":"x"}').size).toBe(0);
    expect([...parseMemories('{"v":1,"files":["lab-eleven-seconds",5,null,"made-up","__proto__"]}')]).toEqual(['lab-eleven-seconds']);
    expect([...parseMemories('["garage-the-thaw"]')]).toEqual(['garage-the-thaw']);
    expect([...parseMemories(serializeMemories(['the-knot']))]).toEqual(['the-knot']);
  });

  it('property: a spoofed list can only ever grant cosmetics from the catalog', () => {
    fc.assert(
      fc.property(fc.array(fc.oneof(fc.string(), fc.constantFrom(...MEMORIES.map(memoryFile))), { maxLength: 30 }), (files) => {
        const g = grantMemoryRewards(newEconomy(T0), finishedSets(parseMemories(JSON.stringify({ files })))).state;
        for (const id of g.owned) expect(BY_ID.has(id), id).toBe(true);
        expect(g.owned.length).toBeLessThanOrEqual(newEconomy(T0).owned.length + memoryItems.length);
      }),
      { numRuns: 200 },
    );
  });
});

describe('the Economy feature picks the rewards up', () => {
  const host = (sets: () => string[]): EconomyHost => ({ now: () => T0, applyLook: () => undefined, burst: () => undefined, studio: () => undefined, marketSets: sets });

  it('grants a finished set at start, and when the market page changes its Memories', () => {
    const handlers: Record<string, ((e: { key?: string }) => void)[]> = {};
    vi.stubGlobal('window', { addEventListener: (t: string, f: (e: { key?: string }) => void) => (handlers[t] ??= []).push(f) });
    vi.stubGlobal('document', { hidden: false, addEventListener: (t: string, f: (e: { key?: string }) => void) => (handlers[`doc:${t}`] ??= []).push(f) });
    let sets: string[] = ['lab'];
    const eco = new EconomyFeature(host(() => sets));
    expect(eco.state.owned).toEqual(expect.arrayContaining(['visor.prototype', 'title.scientist']));
    expect(eco.state.owned).not.toContain('echo.neural');
    // saved at once, before any run or purchase
    expect(JSON.parse(persist.getItem('chagy.economy') ?? '{}').owned).toContain('title.scientist');
    sets = ['lab', 'singularity'];
    for (const f of handlers.storage) f({ key: 'chagy.other' });
    expect(eco.state.owned).not.toContain('echo.neural'); // an unrelated key does nothing
    for (const f of handlers.storage) f({ key: MEMORIES_KEY });
    expect(eco.state.owned).toEqual(expect.arrayContaining(['echo.neural', 'title.cage']));
    expect(JSON.parse(persist.getItem('chagy.economy') ?? '{}').owned).toContain('title.cage'); // saved
  });

  it('does nothing without the market (Android, Playgama)', () => {
    const eco = new EconomyFeature({ now: () => T0, applyLook: () => undefined, burst: () => undefined, studio: () => undefined });
    expect(eco.syncMarket()).toEqual([]);
    expect(eco.state.owned.some((id) => BY_ID.get(id)?.source.kind === 'memory')).toBe(false);
  });
});

describe('run fragments from the game', () => {
  const makeTracker = (at: { now: number }) => {
    let stored: string | null = null;
    const t = createFragmentTracker({ get: () => stored, set: (v) => void (stored = v) }, () => at.now);
    return { t, read: () => JSON.parse(stored ?? '{"balance":0}') as { balance: number; earnedToday: number } };
  };

  it('gives 1 for a run, 2 for a win, and no more than 6 a day', () => {
    const clock = { now: T0 };
    const { t, read } = makeTracker(clock);
    t.start();
    expect(t.end(false)).toBe(1);
    t.start();
    expect(t.end(true)).toBe(2);
    for (let i = 0; i < 4; i++) { t.start(); t.end(true); }
    expect(read()).toMatchObject({ balance: 6, earnedToday: 6 });
    clock.now += 86_400_000; // the next UTC date
    t.start();
    expect(t.end(true)).toBe(2);
    expect(read().balance).toBe(8);
  });

  it('counts a revived run once', () => {
    const { t, read } = makeTracker({ now: T0 });
    t.start();
    expect(t.end(false)).toBe(1); // lost...
    expect(t.end(true)).toBe(1); // ...revived and won: one more, 2 in all
    expect(read().balance).toBe(2);
    t.start();
    t.end(false);
    expect(t.end(false)).toBe(0); // revived and lost again: nothing more
    expect(read().balance).toBe(3);
  });
});

describe('the title link', () => {
  it('names its three states', () => {
    expect(titleLabel({ kind: 'plain' })).toBe(TITLE.plain);
    expect(titleLabel({ kind: 'bubble' })).toBe('BUBBLE READY');
    expect(titleLabel({ kind: 'behind', gap: 20 })).toBe('MARU IS 20 BEHIND');
    expect(titleAria({ kind: 'behind', gap: 20 })).toBe('The Debt Exchange: MARU is 20 behind');
    expect(titleAria({ kind: 'bubble' })).toBe('The Debt Exchange: a bubble is ready');
    expect(titleAria({ kind: 'plain' })).toBe('The Debt Exchange');
  });
});

describe('builds without the market', () => {
  it('hide unowned Debt Exchange items from the Collection Book, keep owned ones', async () => {
    const { collectionBook, newEconomy, CATALOG } = await import('../src/core/economy');
    const s = newEconomy(0);
    const count = (b: ReturnType<typeof collectionBook>) => b.reduce((n, x) => n + x.entries.length, 0);
    const mem = CATALOG.filter((c) => c.source.kind === 'memory');
    expect(count(collectionBook(s, false))).toBe(CATALOG.length - mem.length);
    expect(count(collectionBook(s, true))).toBe(CATALOG.length);
    const owned = { ...s, owned: [...s.owned, mem[0].id] };
    expect(count(collectionBook(owned, false))).toBe(CATALOG.length - mem.length + 1);
  });
});
