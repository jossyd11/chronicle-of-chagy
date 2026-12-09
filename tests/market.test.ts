import { readFileSync } from 'node:fs';
import { Keypair, PublicKey, type TransactionInstruction } from '@solana/web3.js';
import { describe, expect, it, vi } from 'vitest';
import { EMPTY_RECORD, KINDS, RARITIES, applyOutcome, judge, rollRelic, type Outcome } from '../src/core/market/rules';

vi.stubEnv('VITE_MARKET_PROGRAM_ID', 'Vote111111111111111111111111111111111111111');
const chain = await import('../src/market/chain');

describe('time market rules', () => {
  it('rolls every rarity at the published odds', () => {
    const seen = [0, 0, 0, 0];
    for (let t = 0; t < 100; t++) seen[rollRelic(0, t).rarity]++;
    expect(seen).toEqual(RARITIES.map((r) => r.chance));
  });
  it('judges calls, and a late settle is a loss', () => {
    expect(judge(true, 10n, 11n)).toBe('win');
    expect(judge(false, 10n, 11n)).toBe('loss');
    expect(judge(true, 10n, 10n)).toBe('tie');
    expect(judge(true, 10n, 11n, true)).toBe('loss');
  });
  it('earns a reward every third straight win', () => {
    const play = (list: Outcome[]) => list.reduce(applyOutcome, EMPTY_RECORD);
    expect(play(['win', 'win', 'tie', 'win']).rewards).toBe(1);
    expect(play(['win', 'win', 'loss', 'win']).rewards).toBe(0);
  });
  it('has art and metadata for every relic', () => {
    for (const k of KINDS) {
      for (const r of RARITIES) {
        const meta = JSON.parse(readFileSync(`public/relics/${k.slug}-${r.slug}.json`, 'utf8')) as { name: string };
        expect(meta.name).toBe(`${r.name} ${k.name}`);
        expect(readFileSync(`public/relics/${k.slug}-${r.slug}.svg`, 'utf8')).toContain('<svg');
      }
    }
  });
});

/** The fixture is written by `cargo test` from the program's own account structs. */
describe('client matches the program', () => {
  const layout = JSON.parse(readFileSync('tests/fixtures/market-layout.json', 'utf8')) as Record<string, { discriminator: string; accounts: string[] }>;
  const player = Keypair.generate().publicKey;
  const other = Keypair.generate().publicKey;
  const flags = (ix: TransactionInstruction, n: number) => ix.keys.slice(0, n).map((k) => `${k.isSigner ? 's' : '-'}${k.isWritable ? 'w' : '-'}`);
  const i = chain.instructions;
  const built: Record<string, TransactionInstruction> = {
    open_cache: i.openCache(player, 7, false),
    open_reward_cache: i.openCache(player, 7, true),
    list_relic: i.listRelic(player, other, 5n),
    cancel_listing: i.cancelListing(player, other),
    buy_relic: i.buyRelic(player, other, other, 5n),
    init_duel: i.initDuel(player),
    delegate_duel: i.delegateDuel(player, other),
    open_call: i.openCall(player, true, other),
    settle_call: i.settleCall(player, other),
    commit_duel: i.commitDuel(player),
  };

  it.each(Object.keys(built))('%s: discriminator and accounts', (name) => {
    const want = layout[name];
    expect(Buffer.from(built[name].data.subarray(0, 8)).toString('hex')).toBe(want.discriminator);
    expect(flags(built[name], want.accounts.length)).toEqual(want.accounts.map((a) => a.split(':')[1]));
  });

  it('account discriminators', () => {
    for (const name of ['Hunter', 'Duel', 'Listing'] as const) expect(chain.DISCRIMINATORS[name]).toBe(layout[name].discriminator);
  });

  it('derives the documented SOL/USD feed', () => {
    expect(chain.feedAddress('6')).toEqual(new PublicKey('ENYwebBThHzmzwPLAQvCucUTsjyfBSZdD9ViXksS4jPu'));
  });
});
