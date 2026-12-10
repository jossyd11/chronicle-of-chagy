import { readFileSync } from 'node:fs';
import { Keypair, PublicKey, type TransactionInstruction } from '@solana/web3.js';
import { describe, expect, it, vi } from 'vitest';
import { judge } from '../src/core/market/rules';

vi.stubEnv('VITE_MARKET_PROGRAM_ID', 'Vote111111111111111111111111111111111111111');
const chain = await import('../src/market/chain');

describe('time market rules', () => {
  it('judges calls, and a late settle is a loss', () => {
    expect(judge(true, 10n, 11n)).toBe('win');
    expect(judge(false, 10n, 11n)).toBe('loss');
    expect(judge(true, 10n, 10n)).toBe('tie');
    expect(judge(true, 10n, 11n, true)).toBe('loss');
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
    open_cache: i.openCache(player, 7, 'paid'),
    open_daily_cache: i.openCache(player, 7, 'daily'),
    open_reward_cache: i.openCache(player, 7, 'reward'),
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

/** The prices in the page must be the ones the program charges. */
describe('prices match the program', () => {
  const lib = readFileSync('onchain/programs/chagy-market/src/lib.rs', 'utf8');
  const lamports = (name: string): number => Number((lib.match(new RegExp(`pub const ${name}: u64 = ([0-9_]+);`)) ?? [])[1]?.replace(/_/g, ''));

  it.each([['CACHE_PRICE', 0.02], ['REWARD_CACHE_PRICE', 0.007], ['DAILY_PRICE', 0.003]] as const)('%s is %s SOL', (name, sol) => {
    expect(lamports(name)).toBe(sol * 1e9);
  });

  it('shows those prices', async () => {
    const rules = await import('../src/core/market/rules');
    expect([rules.CACHE_PRICE_SOL, rules.REWARD_CACHE_PRICE_SOL, rules.DAILY_CACHE_PRICE_SOL]).toEqual([0.02, 0.007, 0.003]);
  });
});
