import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import fs from 'node:fs';
import path from 'node:path';
import {
  BY_ID, CARDS, CARD_BY_ID, CARD_LISTINGS, CATALOG, PILOT_SET_SIZE, cardBook, cardUnlocked, grantUnlocks, isPlayerSafe, newEconomy, parseEconomy, ruleProgress, ruleText, safeListing,
  parseSeenCards, serializeEconomy, serializeSeenCards, unlockedCardIds, unlocked, unseenCards, type CardRule, type EconomyState,
} from '../src/core/economy';
import { EconomyFeature, type EconomyHost } from '../src/game/economy/EconomyFeature';
import { CARD_VIEWS } from '../src/ui/economy/cardsData';
import type { CardDeck } from '../tools/card-foundry/schema';
import { GAME_SIZE, gameDataTs, vaultData } from '../tools/card-foundry/vault';

const ROOT = path.resolve(__dirname, '..');
const T0 = Date.UTC(2026, 11, 9, 12);
const pilotDeck = JSON.parse(fs.readFileSync(path.join(ROOT, 'cards/series1.json'), 'utf8')) as CardDeck;
// the game and the Vault ship the pilot and wave 1 (cards/master.json); wave 2 is not in the game yet
const deck: CardDeck = { ...pilotDeck, cards: [...pilotDeck.cards, ...JSON.parse(fs.readFileSync(path.join(ROOT, 'cards/master.json'), 'utf8')).cards] };
const withStats = (over: Partial<EconomyState['stats']>, xp = 0): EconomyState => {
  const s = newEconomy(T0);
  return { ...s, xp, stats: { ...s.stats, ...over } };
};
const MAX = withStats({ runs: 99, kills: 9999, contracts: 99, dailies: 99, rescues: 99 }, 999999);

describe('cards: the table matches the card data', () => {
  it('lists the same cards, numbers and rarities as the pilot and wave 1 (cards/series1.json, cards/master.json)', () => {
    expect(CARDS.map((c) => [c.id, c.number, c.rarity])).toEqual(deck.cards.map((c) => [c.id, c.number, c.rarity]));
  });

  it('has unique ids, a free first card and sane, reachable thresholds', () => {
    expect(new Set(CARDS.map((c) => c.id)).size).toBe(CARDS.length);
    expect(CARDS[0].unlock.rule).toBe('start');
    for (const c of CARDS) if (c.unlock.rule !== 'start') expect(Number.isInteger(c.unlock.n) && c.unlock.n > 0 && c.unlock.n <= 3000, c.id).toBe(true);
    expect(unlockedCardIds(MAX)).toHaveLength(CARDS.length);
    // the CHRONICLER title is tied to the pilot (cards 1 to 18), not to the whole set, so a later wave never moves it
    expect(CARDS.filter((c) => c.number <= PILOT_SET_SIZE)).toHaveLength(PILOT_SET_SIZE);
    expect(CARDS.length).toBe(pilotDeck.cards.length + 11);
  });

  it('gives the UI a view for every card, in sync with the generator', () => {
    expect(Object.keys(CARD_VIEWS).sort()).toEqual(CARDS.map((c) => c.id).sort());
    const generated = fs.readFileSync(path.join(ROOT, 'src/ui/economy/cardsData.ts'), 'utf8');
    expect(generated).toBe(gameDataTs(vaultData(deck)));
  });

  it('ships one small WebP per card and the back, with the game', () => {
    let total = 0;
    for (const id of [...CARDS.map((c) => c.id), 'back']) {
      const buf = fs.readFileSync(path.join(ROOT, 'src/assets/cards', `${id}.webp`));
      total += buf.length;
      expect(buf.subarray(0, 4).toString('latin1') + buf.subarray(8, 12).toString('latin1'), id).toBe('RIFFWEBP');
      expect(buf.length, id).toBeLessThan(60 * 1024);
    }
    expect(total).toBeLessThan(1400 * 1024);
    expect(GAME_SIZE).toBe(520);
  });
});

describe('cards: unlocking', () => {
  it('starts with only the free card on a fresh save', () => {
    expect(unlockedCardIds(newEconomy(T0))).toEqual(['hero-chagy']);
  });

  it('unlocks on the first rescue, the first run and rank 12', () => {
    expect(unlockedCardIds(withStats({ rescues: 1 }))).toContain('ally-prime');
    expect(unlockedCardIds(withStats({ runs: 1 }))).toContain('relic-echo-shadow');
    expect(cardUnlocked(withStats({}, 5000), CARD_BY_ID.get('enemy-maru')!)).toBe(false);
    expect(cardUnlocked(withStats({}, 5600), CARD_BY_ID.get('enemy-maru')!)).toBe(true); // rank 12 is 120 * 11^1.6 = 5,568 XP
  });

  it('never relocks a card when the numbers only grow (property)', () => {
    const num = fc.integer({ min: 0, max: 2000 });
    fc.assert(fc.property(num, num, num, num, num, num, (a, b, c, d, e, xp) => {
      const lo = withStats({ runs: a, kills: b, contracts: c, dailies: d, rescues: e }, xp);
      const hi = withStats({ runs: a + 5, kills: b + 5, contracts: c + 5, dailies: d + 5, rescues: e + 5 }, xp + 500);
      const after = new Set(unlockedCardIds(hi));
      for (const id of unlockedCardIds(lo)) expect(after.has(id), id).toBe(true);
    }));
  });

  it('reports progress, capped at the need, and the unlock in words', () => {
    const view = cardBook(withStats({ rescues: 2 }));
    const hacker = view.entries.find((e) => e.card.id === 'ally-hacker')!;
    expect([hacker.unlocked, hacker.have, hacker.need, hacker.how]).toEqual([false, 2, 15, 'Free 15 allies from the rift']);
    const maxed = cardBook(MAX).entries.find((e) => e.card.id === 'ally-hacker')!;
    expect([maxed.unlocked, maxed.have]).toEqual([true, 15]);
    for (const r of [{ rule: 'runs', n: 1 }, { rule: 'dailies', n: 3 }, { rule: 'rank', n: 5 }, { rule: 'start' }] as CardRule[]) expect(ruleText(r)).toMatch(/\S/);
    // a Daily counts once a day, and the words say so
    expect(ruleText({ rule: 'dailies', n: 10 })).toBe('Play the Daily Challenge on 10 different days');
    expect(ruleText({ rule: 'dailies', n: 1 })).toBe('Play the Daily Challenge on 1 day');
  });

  it('flags the set complete only when every card is unlocked', () => {
    expect(cardBook(MAX).complete).toBe(true);
    expect(cardBook(withStats({ runs: 99, kills: 9999, contracts: 99, dailies: 9, rescues: 99 }, 999999)).complete).toBe(false);
  });
});

describe('cards: the set reward', () => {
  const reward = BY_ID.get('title.chronicler')!;

  it('is a title: cosmetic only, no glow to check', () => {
    expect(reward.slot).toBe('title');
    expect(reward.source).toEqual({ kind: 'earn', rule: 'cards', n: PILOT_SET_SIZE });
    expect(reward.color).toBeUndefined();
    expect(CATALOG.filter((c) => c.slot === 'title').every((c) => c.text)).toBe(true);
    for (const c of CATALOG) if (c.color) expect(isPlayerSafe(c.color)).toBe(true);
  });

  it('is granted exactly when the last card unlocks, once, and survives a save', () => {
    const almost = withStats({ runs: 99, kills: 9999, contracts: 99, dailies: 9, rescues: 99 }, 999999);
    expect(unlocked(almost, reward)).toBe(false);
    expect(grantUnlocks(almost).granted).not.toContain(reward.id);
    const done = grantUnlocks(MAX);
    expect(done.granted).toContain(reward.id);
    expect(grantUnlocks(done.state).granted).toEqual([]);
    expect(parseEconomy(serializeEconomy(done.state), T0).owned).toContain(reward.id);
  });
});

describe('cards: no new saved state, no effect on play', () => {
  it('adds nothing to the saved economy', () => {
    // slabCardIds belongs to the slab rewards feature (tests/slabRewards.test.ts), not to in-game card unlocks
    expect(Object.keys(newEconomy(T0)).sort()).toEqual(['day', 'equipped', 'keys', 'ledger', 'lifetimeShards', 'owned', 'season', 'seenRank', 'shards', 'slabCardIds', 'stats', 'v', 'xp'].sort());
  });

  it('only ever adds owned items: money, XP, stats and the worn set are untouched (property)', () => {
    const num = fc.integer({ min: 0, max: 3000 });
    fc.assert(fc.property(num, num, num, num, num, num, (a, b, c, d, e, xp) => {
      const s = withStats({ runs: a, kills: b, contracts: c, dailies: d, rescues: e }, xp);
      const g = grantUnlocks(s).state;
      expect({ ...g, owned: s.owned }).toEqual(s);
    }));
  });

  it('reads the state without changing it', () => {
    const s = structuredClone(MAX);
    const frozen = Object.freeze({ ...s, stats: Object.freeze({ ...s.stats }), owned: Object.freeze([...s.owned]) }) as EconomyState;
    expect(() => { cardBook(frozen); unlockedCardIds(frozen); ruleProgress(frozen, { rule: 'rank', n: 3 }); }).not.toThrow();
    expect(frozen).toEqual(s);
  });

  it('is used only by the economy: nothing in combat, Time Debt, waves or the Daily Challenge refers to it', () => {
    const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
    const allowed = /src[\\/](core[\\/]economy|game[\\/]economy|ui[\\/]economy)[\\/]/;
    for (const f of walk(path.join(ROOT, 'src')).filter((p) => /\.ts$/.test(p) && !allowed.test(p))) {
      expect(fs.readFileSync(f, 'utf8'), f).not.toMatch(/unlockedCardIds|cardBook|CARD_VIEWS|economy\/cards|cardsData|CardsTab|cardImages/);
    }
    // the card rules import only from their own folder, like the rest of the economy
    const src = fs.readFileSync(path.join(ROOT, 'src/core/economy/cards.ts'), 'utf8');
    for (const m of src.matchAll(/from '([^']+)'/g)) expect(m[1]).toMatch(/^\.\//);
  });

  it('needs no network: the tab and its data make no requests', () => {
    for (const f of ['CardsTab.ts', 'cardImages.ts', 'cardsData.ts']) {
      expect(fs.readFileSync(path.join(ROOT, 'src/ui/economy', f), 'utf8'), f).not.toMatch(/fetch\(|XMLHttpRequest|WebSocket|sendBeacon|innerHTML/);
    }
  });
});

describe('cards: listing links (Addendum A, prepared and empty)', () => {
  it('ships no listings yet', () => {
    expect(Object.keys(CARD_LISTINGS)).toEqual([]);
    expect(cardBook(newEconomy(T0)).entries.every((e) => e.find === null)).toBe(true);
  });

  it('accepts only plain https links', () => {
    expect(safeListing('https://example.com/card/1')).toBe('https://example.com/card/1');
    for (const bad of ['http://example.com', 'javascript:alert(1)', 'data:text/html,x', '//example.com', 'https://user:pw@example.com/', '', undefined, 'not a url']) expect(safeListing(bad)).toBeNull();
    const view = cardBook(newEconomy(T0), { 'ally-prime': 'https://example.com/prime', 'ally-pako': 'javascript:alert(1)' });
    expect(view.entries.find((e) => e.card.id === 'ally-prime')!.find).toBe('https://example.com/prime');
    expect(view.entries.find((e) => e.card.id === 'ally-pako')!.find).toBeNull();
  });
});

describe('cards: the end-of-run reward', () => {
  const host: EconomyHost = { applyLook: () => undefined, burst: () => undefined, openStudio: () => undefined, now: () => T0 } as unknown as EconomyHost;

  const probe = new EconomyFeature(host);
  // with the economy switched off nothing is paid, so there is nothing to check; say so instead of passing silently
  it.skipIf(!probe.enabled)('names the cards a run unlocked, once', () => {
    const eco = new EconomyFeature(host);
    eco.beginRun();
    const first = eco.onRunEnd({ score: 500, kills: 70, seconds: 200, win: false, daily: false, rescues: 1, revived: false });
    expect(first?.newCards.sort()).toEqual(['ally-prime', 'enemy-hunter-drone', 'relic-echo-shadow']);
    eco.beginRun();
    const second = eco.onRunEnd({ score: 500, kills: 12, seconds: 200, win: false, daily: false, rescues: 2, revived: false });
    expect(second?.newCards).toEqual(['ally-rookie']); // 3 rescues in all (the second run frees two more)
    eco.beginRun();
    const third = eco.onRunEnd({ score: 500, kills: 12, seconds: 200, win: false, daily: false, rescues: 0, revived: false });
    expect(third?.newCards).toEqual([]);
  });
});

describe('cards: telling the player what is new', () => {
  it('never counts the free first card, and nothing is new on a fresh save', () => {
    expect(unseenCards(unlockedCardIds(newEconomy(T0)), null)).toEqual([]);
  });

  it('treats a missing or damaged "seen" list as never opened, and drops unknown ids', () => {
    expect(parseSeenCards(null)).toBeNull();
    expect(parseSeenCards('not json')).toBeNull();
    expect(parseSeenCards('{"a":1}')).toBeNull();
    expect([...parseSeenCards('["ally-prime","nope",5,null]')!]).toEqual(['ally-prime']);
    expect(parseSeenCards(serializeSeenCards(['ally-prime', 'ally-prime', 'ghost']))).toEqual(new Set(['ally-prime']));
  });

  it('lists exactly the unlocked cards that are not seen yet', () => {
    const unlockedNow = unlockedCardIds(withStats({ rescues: 3, runs: 1 }));
    expect(unseenCards(unlockedNow, null).sort()).toEqual(['ally-prime', 'ally-rookie', 'relic-echo-shadow']);
    expect(unseenCards(unlockedNow, new Set(['ally-prime']))).not.toContain('ally-prime');
    expect(unseenCards(unlockedNow, new Set(unlockedNow))).toEqual([]);
  });

  const host: EconomyHost = { applyLook: () => undefined, burst: () => undefined, openStudio: () => undefined, now: () => T0 } as unknown as EconomyHost;
  const probe = new EconomyFeature(host);

  it.skipIf(!probe.enabled)('tracks what was shown: new cards come back after the tab is opened, and erasing progress forgets it', async () => {
    const eco = new EconomyFeature(host);
    expect(eco.cardsNeverOpened).toBe(true);
    expect(eco.unseenCards()).toEqual([]);
    eco.beginRun();
    eco.onRunEnd({ score: 500, kills: 70, seconds: 200, win: false, daily: false, rescues: 1, revived: false });
    // a player who has cards but has never opened the tab: the welcome case
    expect(eco.cardsNeverOpened).toBe(true);
    expect(eco.unseenCards().sort()).toEqual(['ally-prime', 'enemy-hunter-drone', 'relic-echo-shadow']);
    eco.markCardsSeen();
    expect(eco.cardsNeverOpened).toBe(false);
    expect(eco.unseenCards()).toEqual([]);
    eco.beginRun();
    eco.onRunEnd({ score: 500, kills: 12, seconds: 200, win: false, daily: false, rescues: 2, revived: false });
    expect(eco.unseenCards()).toEqual(['ally-rookie']); // only what was unlocked since
    expect(await eco.deleteProgress()).toBe(true);
    expect(eco.cardsNeverOpened).toBe(true);
    expect(eco.unseenCards()).toEqual([]);
  });
});
