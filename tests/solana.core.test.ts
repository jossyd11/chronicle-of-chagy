import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { attribution, isSolanaAddress, lamportsToSol, normalizeActivities, normalizeActivity, normalizeHoldings, normalizeStats, shortAddress } from '../src/core/solana/me';
import { featureOn, parseSolanaSwitch, SWITCH_OFF } from '../src/core/solana/solanaSwitch';
import { RequestBudget, backoffDelay, parseRetryAfter } from '../src/core/solana/meBudget';

const ADDR = '5Zdh21XiGcmzY5pogHMwinieBceAe1Nui43eWxGWz2FF';

// shapes recorded from the live API on 2026-12-10 (docs/ME_API_NOTES.md)
const SAMPLE = [
  { signature: 'sigBid', type: 'bid', source: 'mmm', collectionSymbol: 'okay_bears', blockTime: 1796901674, buyer: ADDR, price: 2.7301 },
  { signature: 'sigPool', type: 'poolUpdate', source: 'mmm', blockTime: 1796901669, seller: ADDR, price: 2.7301 },
  { signature: 'sigList', type: 'list', source: 'm2', tokenMint: 'BYYbtbnKWsUn1J1nH9CfpV2uHKwNsq4pTprQXpeBrEjw', blockTime: 1796901700, seller: ADDR, price: 28, image: 'https://arweave.net/abc' },
  { signature: 'sigSale', type: 'buyNow', blockTime: 1796901800, buyer: ADDR, seller: '689swc1zSEUrLxwTir2sgGvUrbXNAv9CSMRyFmsRCGmo', price: 27.5, image: 'https://arweave.net/def' },
  { signature: 'sigDelist', type: 'delist', blockTime: 1796901500, seller: ADDR, price: 30 },
];

describe('Magic Eden normalisers', () => {
  it('keeps sales, listings and delistings, drops bids and pool updates, newest first', () => {
    const a = normalizeActivities(SAMPLE);
    expect(a.map((x) => x.id)).toEqual(['sigSale', 'sigList', 'sigDelist']);
    expect(a[0]).toMatchObject({ kind: 'sale', priceSol: 27.5, who: '5Zdh…2FF', image: 'https://arweave.net/def' });
    expect(a[1].kind).toBe('list');
  });

  it('never shows a full address and only passes https images', () => {
    const a = normalizeActivity({ signature: 's', type: 'buyNow', blockTime: 1, buyer: ADDR, price: 1, image: 'javascript:alert(1)' })!;
    expect(a.who).not.toContain(ADDR);
    expect(a.image).toBeNull();
    expect(normalizeActivity({ signature: 's', type: 'buyNow', blockTime: 1, price: 1, image: 'http://insecure.example/x.png' })!.image).toBeNull();
  });

  it('survives anything: junk in, a short clean list out (property)', () => {
    fc.assert(fc.property(fc.anything(), fc.integer({ min: -5, max: 30 }), (raw, limit) => {
      const out = normalizeActivities(raw, limit);
      expect(out.length).toBeLessThanOrEqual(Math.max(0, limit));
      for (const x of out) expect(typeof x.id).toBe('string');
    }));
    fc.assert(fc.property(fc.array(fc.anything()), (raw) => {
      expect(() => normalizeActivities(raw)).not.toThrow();
      expect(() => normalizeHoldings(raw, 'x')).not.toThrow();
      expect(() => normalizeStats(raw)).not.toThrow();
    }));
  });

  it('de-duplicates by signature', () => {
    const dup = { signature: 'same', type: 'buyNow', blockTime: 5, price: 1 };
    expect(normalizeActivities([dup, dup, dup])).toHaveLength(1);
  });

  it('stats: lamports become SOL, an unlisted collection has no floor, a bad body is refused', () => {
    expect(normalizeStats({ symbol: 'okay_bears', floorPrice: 3750000000, listedCount: 505, avgPrice24hr: 5873913342.5, volume7d: 331245987607 })).toEqual({ floorSol: 3.75, avg24hSol: 5.8739, volume7dSol: 331.246, listed: 505 });
    // what the API returns for a symbol it does not know (HTTP 200, not 404)
    expect(normalizeStats({ symbol: 'nope', listedCount: 0 })).toEqual({ floorSol: null, avg24hSol: null, volume7dSol: null, listed: 0 });
    expect(normalizeStats({ symbol: 'x' })).toBeNull();
    expect(normalizeStats(null)).toBeNull();
    expect(lamportsToSol(-1)).toBeNull();
    expect(lamportsToSol('3')).toBeNull();
  });

  it('holdings: only the asked collection, valid mints, capped', () => {
    const row = (mint: string, collection: string) => ({ mintAddress: mint, collection, name: 'Okay Bear #1', image: 'https://arweave.net/x', owner: ADDR });
    const ok = 'BYYbtbnKWsUn1J1nH9CfpV2uHKwNsq4pTprQXpeBrEjw';
    const out = normalizeHoldings([row(ok, 'okay_bears'), row(ok, 'other'), row('not-an-address', 'okay_bears'), { collection: 'okay_bears' }], 'okay_bears');
    expect(out).toEqual([{ mint: ok, name: 'Okay Bear #1', image: 'https://arweave.net/x' }]);
    expect(normalizeHoldings(Array(200).fill(row(ok, 'okay_bears')), 'okay_bears', 5)).toHaveLength(5);
  });

  it('addresses and attribution', () => {
    expect(isSolanaAddress(ADDR)).toBe(true);
    expect(isSolanaAddress('0OIl' + ADDR.slice(4))).toBe(false);
    expect(isSolanaAddress(ADDR + 'x'.repeat(10))).toBe(false);
    expect(isSolanaAddress(42)).toBe(false);
    expect(shortAddress(ADDR)).toBe('5Zdh…2FF');
    expect(attribution('okay_bears')).toMatchObject({ name: 'Magic Eden', url: 'https://magiceden.io/marketplace/okay_bears' });
    expect(attribution('bad symbol/../x').url).toBe('https://magiceden.io');
  });
});

describe('the kill switch', () => {
  it('anything unreadable or unfinished is off', () => {
    for (const v of [null, undefined, 3, 'on', [], {}, { v: 1 }, { v: 2, enabled: true, ticker: true }, { v: 1, enabled: 'true', ticker: true }, { enabled: true, ticker: true }]) {
      expect(parseSolanaSwitch(v)).toEqual(SWITCH_OFF);
    }
  });

  it('each feature needs the master switch and its own', () => {
    const sw = parseSolanaSwitch({ v: 1, enabled: true, ticker: true, holdings: false });
    expect(featureOn(sw, 'ticker', 'web')).toBe(true);
    expect(featureOn(sw, 'holdings', 'web')).toBe(false);
    expect(featureOn(parseSolanaSwitch({ v: 1, enabled: false, ticker: true, holdings: true }), 'ticker', 'web')).toBe(false);
  });

  it('never on Playgama, whatever the switch says (SOL-R9)', () => {
    const all = parseSolanaSwitch({ v: 1, enabled: true, ticker: true, holdings: true });
    expect(featureOn(all, 'ticker', 'playgama')).toBe(false);
    expect(featureOn(all, 'holdings', 'playgama')).toBe(false);
    expect(featureOn(all, 'ticker', 'android')).toBe(true);
  });
});

describe('budget and backoff', () => {
  it('never exceeds the per-minute budget in a burst (SOL-R6)', () => {
    fc.assert(fc.property(fc.array(fc.tuple(fc.integer({ min: 0, max: 30_000 }), fc.boolean()), { maxLength: 400 }), (reqs) => {
      const b = new RequestBudget({ perMinute: 90, holdingsShare: 0.3 });
      let t = 0;
      const taken: number[] = [];
      for (const [gap, holdings] of reqs) {
        t += gap;
        if (b.take(holdings ? 'holdings' : 'shared', t)) taken.push(t);
        // any sliding minute holds at most 90
        const inWindow = taken.filter((x) => t - x < 60_000).length;
        expect(inWindow).toBeLessThanOrEqual(90);
      }
    }));
  });

  it('holdings lookups cannot starve the shared ticker', () => {
    const b = new RequestBudget({ perMinute: 90, holdingsShare: 0.3 });
    let h = 0;
    for (let i = 0; i < 200; i++) if (b.take('holdings', 0)) h++;
    expect(h).toBe(27);
    let s = 0;
    for (let i = 0; i < 200; i++) if (b.take('shared', 0)) s++;
    expect(s).toBe(63);
    expect(b.take('shared', 60_000)).toBe(true); // the window slides
  });

  it('backoff grows, carries jitter, honours Retry-After and a cap', () => {
    expect(backoffDelay(0, 0)).toBe(250);
    expect(backoffDelay(0, 1)).toBe(500);
    expect(backoffDelay(1, 1)).toBe(1000);
    expect(backoffDelay(2, 0.5)).toBeGreaterThan(backoffDelay(0, 0.5));
    expect(backoffDelay(0, 0, 3000)).toBe(3000);
    expect(backoffDelay(10, 1)).toBe(5000);
    expect(backoffDelay(0, 1, 60_000)).toBe(5000);
    fc.assert(fc.property(fc.integer({ min: 0, max: 12 }), fc.double({ min: -1, max: 2, noNaN: true }), (a, r) => {
      const d = backoffDelay(a, r);
      expect(d).toBeGreaterThan(0);
      expect(d).toBeLessThanOrEqual(5000);
    }));
  });

  it('parses Retry-After as seconds or a date', () => {
    expect(parseRetryAfter('3', 0)).toBe(3000);
    expect(parseRetryAfter(null, 0)).toBe(0);
    expect(parseRetryAfter('soon', 0)).toBe(0);
    expect(parseRetryAfter(new Date(10_000).toUTCString(), 4000)).toBe(6000);
  });
});

describe('stats as the site serves them', () => {
  it('the client re-checks the already-normalised stats before showing them', async () => {
    const { asCollectionStats } = await import('../src/core/solana/me');
    expect(asCollectionStats({ floorSol: 3.75, avg24hSol: null, volume7dSol: 331.2, listed: 505.9 })).toEqual({ floorSol: 3.75, avg24hSol: null, volume7dSol: 331.2, listed: 505 });
    expect(asCollectionStats({ floorSol: '3', listed: 1 })).toEqual({ floorSol: null, avg24hSol: null, volume7dSol: null, listed: 1 });
    expect(asCollectionStats({ floorSol: 3 })).toBeNull();
    expect(asCollectionStats(null)).toBeNull();
  });
});
