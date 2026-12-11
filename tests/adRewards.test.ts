import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { canShow, V1_FORMATS, type AdContext } from '../src/core/ads/adPolicy';
import { rewardFor } from '../src/core/ads/adRewards';
import { ECONOMY, chestOffer, claimAdBonus, claimSupply, newEconomy, parseEconomy, serializeEconomy, supplyOffer } from '../src/core/economy';

const DAY = Date.UTC(2026, 11, 11, 9);
const GAP = ECONOMY.ads.supplyGapMs;

describe('WATCH AN AD · SUPPLY DROP', () => {
  it('pays its shards, then waits, then stops for the day', () => {
    let s = newEconomy(DAY);
    expect(supplyOffer(s, DAY)).toEqual({ shards: ECONOMY.ads.supplyShards, left: ECONOMY.ads.supplyPerDay, readyAt: 0 });
    const a = claimSupply(s, DAY);
    expect(a.ok).toBe(true);
    expect(a.state.shards).toBe(ECONOMY.ads.supplyShards);
    s = a.state;
    expect(claimSupply(s, DAY + 1000).reason).toBe('too soon');
    expect(supplyOffer(s, DAY + 1000).readyAt).toBe(DAY + GAP);
    for (let i = 1; i < ECONOMY.ads.supplyPerDay; i++) s = claimSupply(s, DAY + i * GAP).state;
    expect(s.shards).toBe(ECONOMY.ads.supplyShards * ECONOMY.ads.supplyPerDay);
    expect(claimSupply(s, DAY + 10 * GAP).reason).toBe('daily limit');
    expect(supplyOffer(s, DAY + 10 * GAP).left).toBe(0);
  });

  it('starts again the next UTC day', () => {
    let s = newEconomy(DAY);
    for (let i = 0; i < ECONOMY.ads.supplyPerDay; i++) s = claimSupply(s, DAY + i * GAP).state;
    expect(claimSupply(s, DAY + 86_400_000).ok).toBe(true);
  });

  it('never pays more than the daily limit, however it is tapped', () => {
    fc.assert(fc.property(fc.array(fc.integer({ min: 0, max: 2 * 3_600_000 }), { maxLength: 40 }), (offsets) => {
      let s = newEconomy(DAY);
      for (const t of [...offsets].sort((x, y) => x - y)) s = claimSupply(s, DAY + t).state;
      expect(s.shards).toBeLessThanOrEqual(ECONOMY.ads.supplyShards * ECONOMY.ads.supplyPerDay);
      expect(s.shards % ECONOMY.ads.supplyShards).toBe(0);
    }));
  });

  it('survives a save and a reload', () => {
    const s = claimSupply(newEconomy(DAY), DAY).state;
    const back = parseEconomy(serializeEconomy(s), DAY + 1000);
    expect(back.day.supply).toBe(1);
    expect(supplyOffer(back, DAY + 1000).readyAt).toBe(DAY + GAP);
  });
});

describe('the daily chest from the menus', () => {
  it('is the same chest as the end screen: once a day', () => {
    const s = newEconomy(DAY);
    expect(chestOffer(s, DAY)).toBe(ECONOMY.ads.chestShards);
    const opened = claimAdBonus(s, 'chest', null, false, DAY).state;
    expect(chestOffer(opened, DAY)).toBe(0);
    expect(claimAdBonus(opened, 'chest', null, false, DAY).ok).toBe(false);
  });
});

const ctx = (over: Partial<AdContext>): AdContext => ({
  phase: 'title', hidden: false, consentReady: true, dailyRun: false, runsFinished: 0, win: false, cause: null,
  revivedThisRun: false, bonusOffered: false, now: 0, interstitialsShown: [], ...over,
});
const flags = { enabled: true, formats: V1_FORMATS };

describe('the menu ad placement (AdMob: opt-in, never during play)', () => {
  it('plays only from the title or the end screen, with consent, in the foreground', () => {
    expect(canShow('rewarded-menu', ctx({ phase: 'title' }), flags).ok).toBe(true);
    expect(canShow('rewarded-menu', ctx({ phase: 'ended' }), flags).ok).toBe(true);
    expect(canShow('rewarded-menu', ctx({ phase: 'playing' }), flags).ok).toBe(false);
    expect(canShow('rewarded-menu', ctx({ phase: 'paused' }), flags).ok).toBe(false);
    expect(canShow('rewarded-menu', ctx({ consentReady: false }), flags).ok).toBe(false);
    expect(canShow('rewarded-menu', ctx({ hidden: true }), flags).ok).toBe(false);
    expect(canShow('rewarded-menu', ctx({}), { ...flags, enabled: false }).ok).toBe(false);
  });

  it('pays only for a finished ad', () => {
    expect(rewardFor('rewarded-menu', 'completed', false)).not.toBeNull();
    for (const r of ['skipped', 'unavailable', 'error'] as const) expect(rewardFor('rewarded-menu', r, false)).toBeNull();
  });
});
