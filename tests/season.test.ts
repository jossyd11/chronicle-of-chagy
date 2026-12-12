import { describe, expect, it } from 'vitest';
import { CATALOG, ECONOMY, addSeasonXp, applyRun, callSign, canBuy, importLocal, newEconomy, parseEconomy, seasonAt, seasonTier, seasonTrack, serializeEconomy, tierCost } from '../src/core/economy';

const S1 = Date.parse(`${ECONOMY.season.firstStart}T00:00:00Z`);
const DAY = 86_400_000;
const run = (runId: string, now: number, score = 6000) => ({ runId, score, kills: 30, seconds: 420, win: false, daily: false, contracts: [], rescues: 0, now });

describe('seasons (P8 E4)', () => {
  it('runs back to back, 42 days each, with nothing before season 1', () => {
    expect(seasonAt(S1 - 1).id).toBe(0);
    expect(seasonAt(S1 - 2 * DAY).daysLeft).toBe(2);
    expect(seasonAt(S1).id).toBe(1);
    expect(seasonAt(S1 + 41 * DAY).daysLeft).toBe(1);
    expect(seasonAt(S1 + 42 * DAY).id).toBe(2);
    expect(seasonAt(S1 + 42 * DAY).startMs).toBe(seasonAt(S1 + 41 * DAY).endMs);
  });

  it('prices tiers in three bands and stops at the last tier', () => {
    expect([tierCost(1), tierCost(10), tierCost(11), tierCost(30)]).toEqual([400, 400, 500, 600]);
    expect(seasonTier(399).tier).toBe(0);
    expect(seasonTier(400).tier).toBe(1);
    const all = Array.from({ length: 30 }, (_, i) => tierCost(i + 1)).reduce((a, b) => a + b, 0);
    expect(all).toBe(15_000);
    expect(seasonTier(all + 9999)).toMatchObject({ tier: 30, fraction: 1 });
  });

  it('fills the track with run XP and pays each tier once: season items or shards', () => {
    let s = newEconomy(S1);
    let tiers = 0;
    let shards = 0;
    for (let i = 0; i < 80; i++) {
      const a = applyRun(s, run(`r${i}`, S1 + i * 3_600_000));
      s = a.state;
      tiers += a.season.length;
      shards += a.season.reduce((x, t) => x + t.shards, 0);
    }
    expect(seasonTier(s.season.xp).tier).toBe(30);
    expect(tiers).toBe(30);
    const items = seasonTrack(1).filter((t) => t.item).map((t) => t.item!.id);
    expect(items).toHaveLength(6);
    for (const id of items) expect(s.owned).toContain(id);
    expect(shards).toBe(24 * ECONOMY.season.tierShards);
    // the same XP again pays nothing more
    expect(addSeasonXp(s, 5000, S1 + 100 * 3_600_000).rewards).toEqual([]);
  });

  it('starts the track again in a new season but keeps rank, shards and items', () => {
    let s = applyRun(newEconomy(S1), run('a', S1 + DAY, 40_000)).state;
    const xp = s.xp;
    const owned = s.owned.length;
    s = applyRun(s, run('b', S1 + 43 * DAY, 100)).state;
    expect(s.season.id).toBe(2);
    expect(s.season.xp).toBeLessThan(xp);
    expect(s.xp).toBeGreaterThan(xp);
    expect(s.owned.length).toBeGreaterThanOrEqual(owned);
  });

  it('accrues nothing before season 1', () => {
    const a = applyRun(newEconomy(S1 - 3 * DAY), run('pre', S1 - 2 * DAY, 90_000));
    expect(a.state.season).toEqual({ id: 0, xp: 0, paid: 0 });
    expect(a.season).toEqual([]);
  });

  it('never sells a season item, never imports one, and loads saves from before seasons', () => {
    for (const c of CATALOG.filter((x) => x.source.kind === 'season')) {
      expect(canBuy({ ...newEconomy(0), shards: 1e6, xp: 1e6 }, c.id).ok).toBe(false);
      expect(c.emissive ?? 1).toBeLessThanOrEqual(ECONOMY.cosmeticEmissiveCap);
    }
    const local = { ...newEconomy(0), owned: [...newEconomy(0).owned, 'title.s1.legend'], equipped: { ...newEconomy(0).equipped, title: 'title.s1.legend' } };
    const imp = importLocal(local, S1);
    expect(imp.owned).not.toContain('title.s1.legend');
    expect(imp.equipped.title).toBe(newEconomy(0).equipped.title);
    const old = JSON.parse(serializeEconomy({ ...newEconomy(0), shards: 55 })) as Record<string, unknown>;
    delete old.season;
    const parsed = parseEconomy(JSON.stringify(old), S1);
    expect(parsed.shards).toBe(55);
    expect(parsed.season).toEqual({ id: 0, xp: 0, paid: 0 });
  });

  it('gives every player a stable anonymous call sign', () => {
    expect(callSign('abc123xyz')).toBe(callSign('abc123xyz'));
    expect(callSign('abc123xyz')).toMatch(/^[A-Z]+ [A-Z]+-[0-9A-Z]{2}$/);
    const signs = new Set(Array.from({ length: 200 }, (_, i) => callSign(`player${i}`)));
    expect(signs.size).toBeGreaterThan(150);
  });
});
