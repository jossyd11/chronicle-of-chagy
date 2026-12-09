import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  BY_ID, CATALOG, ECONOMY, MAX_RANK, SLOTS, adOffers, applyRun, topUpRun, buy, canBuy, claimAdBonus, collectionBook, computeRunGrant, defaults, equip, glowOf, grantUnlocks,
  isPlayerSafe, newEconomy, parseEconomy, post, rankOf, rankProgress, rankUps, serializeEconomy, xpToReach, type EconomyState, type RunSummary,
} from '../src/core/economy';
import { TEMPLATES } from '../src/core/mission/templates';

const T0 = Date.UTC(2026, 11, 9, 12);
const DAY = 86_400_000;
const run = (over: Partial<RunSummary> = {}): RunSummary => ({ runId: 'r1', score: 2000, kills: 14, seconds: 240, win: false, daily: false, contracts: [], rescues: 0, now: T0, ...over });

describe('rank', () => {
  it('starts at 1, grows monotonically, and rankOf inverts xpToReach', () => {
    expect(xpToReach(1)).toBe(0);
    expect(rankOf(0)).toBe(1);
    for (let r = 1; r < MAX_RANK; r++) expect(xpToReach(r + 1)).toBeGreaterThan(xpToReach(r));
    for (let r = 1; r <= MAX_RANK; r++) { expect(rankOf(xpToReach(r))).toBe(r); if (r > 1) expect(rankOf(xpToReach(r) - 1)).toBe(r - 1); }
    fc.assert(fc.property(fc.integer({ min: 0, max: 1e6 }), fc.integer({ min: 0, max: 1e6 }), (a, b) => rankOf(Math.min(a, b)) <= rankOf(Math.max(a, b))));
  });
  it('reports progress inside a rank and every rank gained in a jump', () => {
    const p = rankProgress(xpToReach(3) + 10);
    expect(p.rank).toBe(3);
    expect(p.into).toBe(10);
    expect(p.fraction).toBeGreaterThan(0);
    expect(rankUps(0, xpToReach(4))).toEqual([2, 3, 4]);
    expect(rankUps(100, 100)).toEqual([]);
    expect(rankProgress(1e9).fraction).toBe(1);
  });
});

describe('catalog', () => {
  it('has unique ids, one free default per slot, and no cosmetic over the emissive cap', () => {
    expect(new Set(CATALOG.map((c) => c.id)).size).toBe(CATALOG.length);
    for (const slot of SLOTS) expect(CATALOG.filter((c) => c.slot === slot && c.source.kind === 'default')).toHaveLength(1);
    for (const c of CATALOG) if (c.color) expect(c.emissive ?? 1).toBeLessThanOrEqual(ECONOMY.cosmeticEmissiveCap);
  });
  it('glow is clamped to the cap even if an item asks for more (MP-R10)', () => {
    const glow = glowOf({ id: 'x', slot: 'echo', name: 'x', blurb: '', source: { kind: 'default' }, color: [1, 1, 1], emissive: 9 })!;
    expect(Math.max(...glow)).toBeLessThanOrEqual(ECONOMY.cosmeticEmissiveCap + 1e-9);
    expect(glowOf({ id: 'y', slot: 'title', name: 'y', blurb: '', source: { kind: 'default' } })).toBeNull();
  });
  it('keeps skins out of the enemy red', () => {
    for (const c of CATALOG) if (c.color) expect(isPlayerSafe(c.color), c.id).toBe(true);
    expect(isPlayerSafe([1, 0.1, 0.15])).toBe(false);
    expect(isPlayerSafe([1, 0.1, 0.5])).toBe(false);
    expect(isPlayerSafe([1, 1, 1])).toBe(true);
  });
  it('the cheapest shop item costs less than the first run is guaranteed to pay', () => {
    const cheapest = Math.min(...CATALOG.map((c) => (c.source.kind === 'shop' ? c.source.price : Infinity)));
    expect(cheapest).toBeLessThanOrEqual(ECONOMY.firstRunMinimum);
  });
  it('titles carry their text', () => {
    for (const c of CATALOG.filter((x) => x.slot === 'title')) expect(c.text).toBeTruthy();
  });
});

describe('ledger', () => {
  it('is idempotent by key, and cannot overdraw', () => {
    let s = newEconomy(T0);
    s = post(s, { k: 'a', t: 'earn', c: 'shards', n: 50, why: 't', at: T0 });
    expect(post(s, { k: 'a', t: 'earn', c: 'shards', n: 50, why: 't', at: T0 })).toBe(s);
    expect(post(s, { k: 'b', t: 'spend', c: 'shards', n: 51, why: 't', at: T0 })).toBe(s);
    expect(post(s, { k: 'c', t: 'spend', c: 'xp', n: 1, why: 't', at: T0 })).toBe(s); // XP is never spent
    expect(post(s, { k: 'd', t: 'earn', c: 'shards', n: -5, why: 't', at: T0 })).toBe(s);
    s = post(s, { k: 'e', t: 'spend', c: 'shards', n: 50, why: 't', at: T0 });
    expect(s.shards).toBe(0);
  });
  it('balance always equals earned minus spent, never goes negative, and XP never falls (any sequence)', () => {
    const op = fc.record({ k: fc.string({ minLength: 1, maxLength: 3 }), t: fc.constantFrom('earn', 'spend'), c: fc.constantFrom('shards', 'xp'), n: fc.integer({ min: -5, max: 80 }) });
    fc.assert(fc.property(fc.array(op, { maxLength: 80 }), (ops) => {
      let s = newEconomy(T0);
      let earned = 0;
      let spent = 0;
      let prevXp = 0;
      for (const o of ops) {
        const before = s;
        s = post(s, { ...o, why: 'p', at: T0 });
        if (s !== before && o.c === 'shards') { if (o.t === 'earn') earned += Math.floor(o.n); else spent += Math.floor(o.n); }
        if (s.shards < 0 || s.xp < prevXp) return false;
        prevXp = s.xp;
      }
      return s.shards === earned - spent;
    }));
  });
});

describe('run rewards', () => {
  it('a first run pays at least the first purchase, however short', () => {
    const g = computeRunGrant(newEconomy(T0), run({ score: 0, kills: 0, seconds: 3 }));
    expect(g.shards).toBeGreaterThanOrEqual(ECONOMY.firstRunMinimum);
    const d = computeRunGrant(newEconomy(T0), run({ daily: true }));
    expect(d.shards).toBeGreaterThanOrEqual(ECONOMY.firstRunMinimum);
    let s = applyRun(newEconomy(T0), run({ score: 0, kills: 0, seconds: 3 })).state;
    s = buy(s, 'echo.aurora', T0);
    expect(s.owned).toContain('echo.aurora');
  });
  it('is deterministic and never negative', () => {
    fc.assert(fc.property(fc.record({ score: fc.integer({ min: 0, max: 200000 }), kills: fc.integer({ min: 0, max: 400 }), seconds: fc.integer({ min: 0, max: 3600 }), win: fc.boolean(), daily: fc.boolean() }), (r) => {
      const s = applyRun(newEconomy(T0), run({ runId: 'seed' })).state; // not a first run
      const a = computeRunGrant(s, run({ ...r, runId: 'x' }));
      const b = computeRunGrant(s, run({ ...r, runId: 'x' }));
      return JSON.stringify(a) === JSON.stringify(b) && a.shards >= 0 && a.xp >= 0 && a.shards <= ECONOMY.caps.shardsPerRun;
    }));
  });
  it('pays a run once: the same runId changes nothing the second time', () => {
    const a = applyRun(newEconomy(T0), run());
    expect(a.paid).toBe(true);
    const b = applyRun(a.state, run());
    expect(b.paid).toBe(false);
    expect(b.state.shards).toBe(a.state.shards);
    expect(b.state.xp).toBe(a.state.xp);
    expect(b.state.stats.runs).toBe(1);
  });
  it('contracts pay by their rule, harder ones more, and repeating the same one pays less', () => {
    const base = applyRun(newEconomy(T0), run({ runId: 'a' })).state;
    const one = computeRunGrant(base, run({ runId: 'b', score: 0, kills: 0, seconds: 0, contracts: ['reward.hunt'] }));
    const hold = computeRunGrant(base, run({ runId: 'b', score: 0, kills: 0, seconds: 0, contracts: ['reward.escort'] }));
    expect(hold.shards).toBeGreaterThan(one.shards);
    const four = computeRunGrant(base, run({ runId: 'b', score: 0, kills: 0, seconds: 0, contracts: ['reward.hunt', 'reward.hunt', 'reward.hunt', 'reward.hunt'] }));
    const lines = four.lines.filter((l) => l.label === 'CONTRACT').map((l) => l.shards);
    expect(lines[2]).toBeLessThan(lines[0]);
    expect(lines[3]).toBeLessThan(lines[2]);
  });
  it('every contract template has a reward rule', () => {
    for (const t of TEMPLATES) expect(ECONOMY.mission.rules[t.rewardRuleId], t.id).toBeDefined();
  });
  it('caps hold: per run, and per day across runs', () => {
    const big = run({ score: 5_000_000, kills: 5000, seconds: 36000, win: true, contracts: Array(30).fill('reward.escort'), rescues: 50 });
    let s = applyRun(newEconomy(T0), run({ runId: 'seed' })).state;
    const g = computeRunGrant(s, big);
    expect(g.shards).toBeLessThanOrEqual(ECONOMY.caps.shardsPerRun);
    expect(g.capped).toBe(true);
    let total = s.day.shards;
    for (let i = 0; i < 12; i++) { const a = applyRun(s, { ...big, runId: `big${i}` }); s = a.state; total = s.day.shards; }
    expect(total).toBeLessThanOrEqual(ECONOMY.caps.shardsPerDay);
    // the next day the allowance is back
    expect(computeRunGrant(s, { ...big, runId: 'next', now: T0 + DAY }).shards).toBeGreaterThan(0);
  });
  it('a Daily Challenge pays a fixed reward once a day, whatever its score (it cannot be farmed)', () => {
    let s = applyRun(newEconomy(T0), run({ runId: 'seed' })).state;
    const low = computeRunGrant(s, run({ runId: 'd', daily: true, score: 10 }));
    const high = computeRunGrant(s, run({ runId: 'd', daily: true, score: 9_999_999, kills: 999, win: true, contracts: ['reward.escort'] }));
    expect(high.shards).toBe(low.shards);
    expect(high.shards).toBe(ECONOMY.daily.shards);
    s = applyRun(s, run({ runId: 'd1', daily: true })).state;
    expect(computeRunGrant(s, run({ runId: 'd2', daily: true })).shards).toBe(0);
    expect(computeRunGrant(s, run({ runId: 'd3', daily: true, now: T0 + DAY })).shards).toBe(ECONOMY.daily.shards);
  });
});

describe('ad bonuses (through the existing AdProvider, caps unchanged)', () => {
  const paid = (): { s: EconomyState; g: ReturnType<typeof computeRunGrant> } => { const a = applyRun(applyRun(newEconomy(T0), run({ runId: 'seed' })).state, run({ runId: 'r2' })); return { s: a.state, g: a.grant }; };
  it('doubling adds the run again, once per run, up to the limit', () => {
    const { s, g } = paid();
    const c = claimAdBonus(s, 'double', g, false, T0);
    expect(c.ok).toBe(true);
    expect(c.shards).toBe(Math.min(ECONOMY.ads.doubleMax, g.doublable));
    expect(c.state.shards).toBe(s.shards + c.shards);
    expect(claimAdBonus(c.state, 'double', g, false, T0).ok).toBe(false);
  });
  it('is refused in a Daily Challenge, and the offer is zero there', () => {
    const { s, g } = paid();
    expect(claimAdBonus(s, 'double', g, true, T0).ok).toBe(false);
    expect(claimAdBonus(s, 'chest', null, true, T0).ok).toBe(false);
    expect(adOffers(s, g, true, T0)).toEqual({ double: 0, chest: 0 });
  });
  it('the daily chest opens once a day; payouts stop at the daily limit; the next day resets', () => {
    let { s, g } = paid();
    const chest = claimAdBonus(s, 'chest', null, false, T0);
    expect(chest.ok).toBe(true);
    expect(chest.shards).toBe(ECONOMY.ads.chestShards);
    expect(claimAdBonus(chest.state, 'chest', null, false, T0).ok).toBe(false);
    s = chest.state;
    for (let i = 0; i < ECONOMY.ads.perDay + 2; i++) s = claimAdBonus(s, 'double', { ...g, runId: `x${i}` }, false, T0).state;
    expect(s.day.ads).toBe(ECONOMY.ads.perDay);
    expect(claimAdBonus(s, 'double', { ...g, runId: 'late' }, false, T0).ok).toBe(false);
    expect(claimAdBonus(s, 'chest', null, false, T0 + DAY).ok).toBe(true);
  });
});

describe('shop, equipment and the collection book', () => {
  const rich = (): EconomyState => post(newEconomy(T0), { k: 'gift', t: 'earn', c: 'shards', n: 5000, why: 't', at: T0 });
  it('buys once, spends exactly the price, and refuses unknown, owned, unaffordable and rank-gated items', () => {
    let s = rich();
    expect(canBuy(s, 'echo.aurora').ok).toBe(true);
    s = buy(s, 'echo.aurora', T0);
    expect(s.shards).toBe(5000 - 80);
    expect(canBuy(s, 'echo.aurora')).toEqual({ ok: false, reason: 'owned' });
    expect(buy(s, 'echo.aurora', T0)).toBe(s);
    expect(canBuy(s, 'nope').ok).toBe(false);
    expect(canBuy(newEconomy(T0), 'echo.aurora')).toEqual({ ok: false, reason: 'not enough shards' });
    expect(canBuy(s, 'echo.ghost')).toEqual({ ok: false, reason: 'rank 3' });
    expect(canBuy(s, 'title.keeper')).toEqual({ ok: false, reason: 'not for sale' });
  });
  it('equips only what is owned, in the right slot', () => {
    const s = rich();
    expect(equip(s, 'echo.aurora')).toBe(s);
    const b = equip(buy(s, 'echo.aurora', T0), 'echo.aurora');
    expect(b.equipped.echo).toBe('echo.aurora');
    expect(equip(b, 'visor.cyan').equipped.visor).toBe('visor.cyan');
    expect(b.equipped.visor).toBe(defaults().visor);
  });
  it('earned titles unlock once their condition is met, and only once', () => {
    let s = newEconomy(T0);
    expect(grantUnlocks(s).granted).toEqual([]);
    s = { ...s, stats: { ...s.stats, runs: 1, contracts: 5 }, xp: xpToReach(5) };
    const g = grantUnlocks(s);
    expect(g.granted.sort()).toEqual(['title.contract', 'title.first', 'title.keeper']);
    expect(grantUnlocks(g.state).granted).toEqual([]);
  });
  it('the book lists every cosmetic by set with how to get the missing ones', () => {
    const book = collectionBook(newEconomy(T0));
    expect(book.map((b) => b.slot)).toEqual([...SLOTS]);
    expect(book.reduce((n, b) => n + b.entries.length, 0)).toBe(CATALOG.length);
    expect(book.every((b) => b.owned === 1)).toBe(true);
    const aurora = book[0].entries.find((e) => e.item.id === 'echo.aurora')!;
    expect(aurora.owned).toBe(false);
    expect(aurora.how).toContain('80 shards');
  });
});

describe('saved state', () => {
  it('round-trips', () => {
    let s = applyRun(newEconomy(T0), run()).state;
    s = grantUnlocks(s).state;
    expect(parseEconomy(serializeEconomy(s), T0)).toEqual(s);
  });
  it('falls back safely on anything malformed, clamps negatives and drops unknown items', () => {
    expect(parseEconomy('not json', T0)).toEqual(newEconomy(T0));
    expect(parseEconomy(null, T0)).toEqual(newEconomy(T0));
    expect(parseEconomy('{"v":99}', T0)).toEqual(newEconomy(T0));
    const dirty = parseEconomy(JSON.stringify({ v: 1, shards: -50, xp: 'lots', owned: ['echo.aurora', 'echo.fake', 7], equipped: { echo: 'echo.sunburst', visor: 'echo.aurora' }, stats: { runs: -3 } }), T0);
    expect(dirty.shards).toBe(0);
    expect(dirty.xp).toBe(0);
    expect(dirty.owned).toEqual(expect.arrayContaining(['echo.aurora', ...Object.values(defaults())]));
    expect(dirty.owned).not.toContain('echo.fake');
    expect(dirty.equipped.echo).toBe(defaults().echo); // not owned, so not worn
    expect(dirty.equipped.visor).toBe(defaults().visor); // wrong slot
    expect(dirty.stats.runs).toBe(0);
  });
});

describe('the economy cannot reach combat, Time Debt or the Daily Challenge', () => {
  it('imports only its own modules', () => {
    const dir = new URL('../src/core/economy/', import.meta.url);
    for (const f of readdirSync(dir)) {
      const src = readFileSync(new URL(f, dir), 'utf8');
      for (const m of src.matchAll(/from '([^']+)'/g)) expect(m[1], `${f} imports ${m[1]}`).toMatch(/^\.\//);
    }
    expect(BY_ID.size).toBe(CATALOG.length);
  });
});

describe('a revived run', () => {
  it('pays only what the whole run earned beyond the first payment, once', () => {
    const before = newEconomy(T0);
    const first = applyRun(before, run({ runId: 'rv', score: 1500, kills: 10, seconds: 120 }));
    const whole = computeRunGrant(before, run({ runId: 'rv', score: 4000, kills: 30, seconds: 360 }));
    const top = topUpRun(before, first.state, run({ runId: 'rv', score: 4000, kills: 30, seconds: 360 }), first.grant);
    expect(top.paid).toBe(true);
    expect(top.state.shards).toBe(first.state.shards + top.grant.shards);
    expect(first.grant.shards + top.grant.shards).toBe(Math.max(first.grant.shards, whole.shards));
    const again = topUpRun(before, top.state, run({ runId: 'rv', score: 4000, kills: 30, seconds: 360 }), first.grant);
    expect(again.paid).toBe(false);
    expect(again.state.shards).toBe(top.state.shards);
  });
  it('never pays a negative amount', () => {
    const before = newEconomy(T0);
    const first = applyRun(before, run({ runId: 'rw', score: 5000, seconds: 300 }));
    const top = topUpRun(before, first.state, run({ runId: 'rw', score: 100, seconds: 10 }), first.grant);
    expect(top.grant.shards).toBe(0);
    expect(top.state.shards).toBe(first.state.shards);
  });
});
