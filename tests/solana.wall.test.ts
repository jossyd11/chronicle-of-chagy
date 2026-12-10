import { describe, expect, it } from 'vitest';
import { priceText, statsLine, timeAgo, wallRow } from '../src/core/solana/wall';

describe('Legion Wall text', () => {
  it('time ago, including a clock that runs ahead', () => {
    expect(timeAgo(1000, 990)).toBe('just now');
    expect(timeAgo(1000, 1100)).toBe('just now');
    expect(timeAgo(1000, 1000 - 400)).toBe('6 min ago');
    expect(timeAgo(10000, 10000 - 7300)).toBe('2 h ago');
    expect(timeAgo(1_000_000, 1_000_000 - 200_000)).toBe('2 d ago');
  });

  it('prices keep two significant decimals up to 10 SOL', () => {
    expect(priceText(null)).toBe('');
    expect(priceText(2.7301)).toBe('2.73 SOL');
    expect(priceText(27.5)).toBe('27.5 SOL');
    expect(priceText(331.2)).toBe('331 SOL');
  });

  it('rows and the stats line', () => {
    expect(wallRow({ kind: 'sale', priceSol: 3, at: 100, who: '5Zdh…2FF', image: null, id: 'x' }, 100)).toEqual({ label: 'SOLD', kind: 'sale', detail: '3.00 SOL · by 5Zdh…2FF', ago: 'just now' });
    expect(wallRow({ kind: 'delist', priceSol: null, at: 0, who: null, image: null, id: 'y' }, 100).detail).toBe('');
    expect(statsLine({ floorSol: 3.75, avg24hSol: null, volume7dSol: null, listed: 505 })).toBe('FLOOR 3.75 SOL · 505 LISTED');
    expect(statsLine({ floorSol: null, avg24hSol: null, volume7dSol: null, listed: 0 })).toBe('0 LISTED');
  });
});
