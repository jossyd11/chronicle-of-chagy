import fc from 'fast-check';
import { Keypair } from '@solana/web3.js';
import { describe, expect, it } from 'vitest';
import { GAP_MAX } from '../src/core/market/chase';
import { parsePick, race, serializePick, trackAt } from '../src/core/market/echoRace';

describe('Race an Echo (TM-T13)', () => {
  it('says who is ahead, level or behind, by how much', () => {
    expect(race(60, 40)).toEqual({ state: 'ahead', lead: 20, away: 20 });
    expect(race(40, 60)).toEqual({ state: 'behind', lead: -20, away: 20 });
    expect(race(50, 50).state).toBe('level');
  });

  it('is symmetric and never negative in distance', () => {
    fc.assert(fc.property(fc.integer({ min: 0, max: GAP_MAX }), fc.integer({ min: 0, max: GAP_MAX }), (a, b) => {
      const r = race(a, b);
      expect(r.away).toBeGreaterThanOrEqual(0);
      expect(r.away).toBe(race(b, a).away);
      expect(r.lead + 0).toBe(-race(b, a).lead + 0);
    }));
  });

  it('keeps the marker on the track', () => {
    fc.assert(fc.property(fc.integer({ min: -500, max: 500 }), (g) => {
      const t = trackAt(g);
      expect(t).toBeGreaterThanOrEqual(0);
      expect(t).toBeLessThanOrEqual(1);
    }));
  });

  it('saves a wallet address and rejects anything else from storage', () => {
    const k = Keypair.generate().publicKey.toBase58();
    expect(parsePick(serializePick(k))).toBe(k);
    for (const bad of [null, '', 'x', '{}', '{"v":2,"owner":"' + k + '"}', '{"v":1,"owner":"<img onerror=1>"}', '{"v":1,"owner":5}', '[]']) expect(parsePick(bad)).toBeNull();
  });

  it('is client only: the module imports nothing but the gap constants', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync('src/core/market/echoRace.ts', 'utf8');
    const imports = [...src.matchAll(/^import .* from '(.*)';/gm)].map((m) => m[1]);
    expect(imports).toEqual(['./chase']);
  });
});
