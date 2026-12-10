/** The client for `onchain/programs/chagy-market`: addresses, instructions and account decoding. */
import { Buffer } from 'buffer';
import { Connection, PublicKey, SystemProgram, TransactionInstruction } from '@solana/web3.js';
import type { Record_ } from '../core/market/rules';
import { S } from './strings';

const env = import.meta.env as Record<string, string | undefined>;

export const SOLANA_RPC = env.VITE_SOLANA_RPC || 'https://api.devnet.solana.com';
export const ER_RPC = env.VITE_ER_RPC || 'https://devnet-eu.magicblock.app';
/** Empty until the program is deployed (`scripts/deploy-market.sh`): the page then runs in practice mode. */
export const PROGRAM_ID = env.VITE_MARKET_PROGRAM_ID ? new PublicKey(env.VITE_MARKET_PROGRAM_ID) : null;

const pk = (s: string): PublicKey => new PublicKey(s);
export const ORACLE_PROGRAM = pk('PriCems5tHihc6UDXDjzjeawomAwBduWMGAi8ZUjppd');
export const VRF_PROGRAM = pk('Vrf1RNUjXmQGjmQrQLvJHs9SNkvDJEsRVFPkfSQUwGz');
export const VRF_QUEUE = pk('Cuj97ggrhhidhbu39TijNVqE74xvKJ69gDervRUXAxGh');
export const CORE_PROGRAM = pk('CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d');
export const DELEGATION_PROGRAM = pk('DELeGGvXpWV2fqJUhqcF5ZSYMS4JTLjteaAMARRSaeSh');
const MAGIC_PROGRAM = pk('Magic11111111111111111111111111111111111111');
const MAGIC_CONTEXT = pk('MagicContext1111111111111111111111111111111');
const SLOT_HASHES = pk('SysvarS1otHashes111111111111111111111111111');

export const base = new Connection(SOLANA_RPC, 'confirmed');
export const rollup = new Connection(ER_RPC, 'confirmed');

export const FEEDS = [
  { id: '6', name: 'SOL' },
  { id: '1', name: 'BTC' },
  { id: '2', name: 'ETH' },
] as const;

const text = (s: string): Uint8Array => new TextEncoder().encode(s);
const find = (seeds: Uint8Array[], program: PublicKey): PublicKey => PublicKey.findProgramAddressSync(seeds, program)[0];

export const feedAddress = (id: string): PublicKey => find([text('price_feed'), text('pyth-lazer'), text(id)], ORACLE_PROGRAM);

/** Price and publish time of a feed account. Every supported feed uses a 1e-8 scale. */
export function decodePrice(data: Uint8Array): { price: number; raw: bigint; publishedAt: number } {
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const raw = v.getBigInt64(73, true);
  return { raw, price: Number(raw) / 1e8, publishedAt: Number(v.getBigInt64(93, true)) };
}

export const DISCRIMINATORS = {
  open_cache: 'eb6bd152f334ccbd',
  open_reward_cache: '4f4bbbee582fca61',
  open_daily_cache: '3f451bf83a613b61',
  open_fragment_cache: 'd6c6a0d8e77cd934',
  list_relic: 'adc29084838535f0',
  cancel_listing: '29b732e8e6e99d46',
  buy_relic: '2db6515dad15ae85',
  init_duel: 'e2dfd029c50805d7',
  delegate_duel: '7e21071e9a73c764',
  open_call: '991a592dfcf3b73e',
  settle_call: '3ae6063a68f59ae3',
  commit_duel: 'a517ac20035e5195',
  Hunter: 'a5df4a33e94e51dc',
  Duel: '7ee5d23cb1877ce0',
  Listing: 'da2032492b861a3a',
} as const;

const hex = (s: string): number[] => s.match(/../g)!.map((b) => parseInt(b, 16));
const u64 = (n: bigint): number[] => {
  const out = new Uint8Array(8);
  new DataView(out.buffer).setBigUint64(0, n, true);
  return [...out];
};

function program(): PublicKey {
  if (!PROGRAM_ID) throw new Error(S.errors.notDeployed);
  return PROGRAM_ID;
}

type Meta = [PublicKey, '' | 'w' | 's' | 'sw'];

function ix(name: keyof typeof DISCRIMINATORS, args: number[], metas: Meta[]): TransactionInstruction {
  return new TransactionInstruction({
    programId: program(),
    keys: metas.map(([pubkey, f]) => ({ pubkey, isSigner: f.includes('s'), isWritable: f.includes('w') })),
    data: Buffer.from([...hex(DISCRIMINATORS[name]), ...args]),
  });
}

export const pda = {
  hunter: (player: PublicKey) => find([text('hunter'), player.toBytes()], program()),
  duel: (player: PublicKey) => find([text('duel'), player.toBytes()], program()),
  relic: (player: PublicKey, serial: bigint) => find([text('relic'), player.toBytes(), new Uint8Array(u64(serial))], program()),
  listing: (asset: PublicKey) => find([text('listing'), asset.toBytes()], program()),
  treasury: () => find([text('treasury')], program()),
  authority: () => find([text('authority')], program()),
};

export const instructions = {
  /** `paid` and `reward` count towards the daily cap; `daily` is the rent-only bubble, once per UTC day. */
  openCache(player: PublicKey, clientSeed: number, kind: 'paid' | 'reward' | 'daily' | 'fragment'): TransactionInstruction {
    const metas: Meta[] = [
      [player, 'sw'], [pda.hunter(player), 'w'], [pda.treasury(), 'w'], [VRF_QUEUE, 'w'],
      [SystemProgram.programId, ''], [find([text('identity')], program()), ''], [VRF_PROGRAM, ''], [SLOT_HASHES, ''],
    ];
    if (kind === 'reward') metas.push([pda.duel(player), '']);
    return ix(kind === 'reward' ? 'open_reward_cache' : kind === 'daily' ? 'open_daily_cache' : kind === 'fragment' ? 'open_fragment_cache' : 'open_cache', [clientSeed & 255], metas);
  },
  listRelic(seller: PublicKey, asset: PublicKey, lamports: bigint): TransactionInstruction {
    return ix('list_relic', u64(lamports), [
      [seller, 'sw'], [asset, 'w'], [pda.listing(asset), 'w'], [SystemProgram.programId, ''], [CORE_PROGRAM, ''],
    ]);
  },
  cancelListing(seller: PublicKey, asset: PublicKey): TransactionInstruction {
    return ix('cancel_listing', [], [
      [seller, 'sw'], [asset, 'w'], [pda.listing(asset), 'w'], [SystemProgram.programId, ''], [CORE_PROGRAM, ''],
    ]);
  },
  buyRelic(buyer: PublicKey, seller: PublicKey, asset: PublicKey, maxLamports: bigint): TransactionInstruction {
    return ix('buy_relic', u64(maxLamports), [
      [buyer, 'sw'], [seller, 'w'], [asset, 'w'], [pda.listing(asset), 'w'], [SystemProgram.programId, ''], [CORE_PROGRAM, ''],
    ]);
  },
  initDuel(player: PublicKey): TransactionInstruction {
    return ix('init_duel', [], [[player, 'sw'], [pda.duel(player), 'w'], [SystemProgram.programId, '']]);
  },
  delegateDuel(player: PublicKey, validator: PublicKey): TransactionInstruction {
    const duel = pda.duel(player);
    return ix('delegate_duel', [], [
      [player, 'sw'],
      [find([text('buffer'), duel.toBytes()], program()), 'w'],
      [find([text('delegation'), duel.toBytes()], DELEGATION_PROGRAM), 'w'],
      [find([text('delegation-metadata'), duel.toBytes()], DELEGATION_PROGRAM), 'w'],
      [duel, 'w'], [program(), ''], [DELEGATION_PROGRAM, ''], [SystemProgram.programId, ''],
      [validator, ''],
    ]);
  },
  openCall(player: PublicKey, up: boolean, feed: PublicKey): TransactionInstruction {
    return ix('open_call', [up ? 1 : 0], [[player, 's'], [pda.duel(player), 'w'], [feed, '']]);
  },
  settleCall(player: PublicKey, feed: PublicKey): TransactionInstruction {
    return ix('settle_call', [], [[player, 's'], [pda.duel(player), 'w'], [feed, '']]);
  },
  commitDuel(player: PublicKey): TransactionInstruction {
    return ix('commit_duel', [], [[player, 'sw'], [pda.duel(player), 'w'], [MAGIC_PROGRAM, ''], [MAGIC_CONTEXT, 'w']]);
  },
};

/** Sequential little-endian reader for account data. */
class Reader {
  private at: number;
  private readonly v: DataView;
  constructor(private readonly d: Uint8Array, start: number) {
    this.at = start;
    this.v = new DataView(d.buffer, d.byteOffset, d.byteLength);
  }
  key(): PublicKey { return new PublicKey(this.d.slice(this.at, (this.at += 32))); }
  bool(): boolean { return this.d[this.at++] === 1; }
  u8(): number { return this.d[this.at++]; }
  u16(): number { const n = this.v.getUint16(this.at, true); this.at += 2; return n; }
  u32(): number { const n = this.v.getUint32(this.at, true); this.at += 4; return n; }
  u64(): bigint { const n = this.v.getBigUint64(this.at, true); this.at += 8; return n; }
  i64(): bigint { const n = this.v.getBigInt64(this.at, true); this.at += 8; return n; }
  string(): string { const len = this.u32(); return new TextDecoder().decode(this.d.slice(this.at, (this.at += len))); }
}

export interface Duel extends Record_ {
  owner: PublicKey;
  feed: PublicKey;
  open: boolean;
  up: boolean;
  openPrice: bigint;
  closePrice: bigint;
  openedAt: number;
  /** The last UTC day with a settled call, the day streak and the week the free missed day was last used. */
  day: number;
  dayStreak: number;
  graceWeek: number;
  /** Settled calls in `week` (Mend the Dome). */
  week: number;
  weekCalls: number;
}

export function decodeDuel(data: Uint8Array): Duel {
  const r = new Reader(data, 8);
  return {
    owner: r.key(), feed: r.key(), open: r.bool(), up: r.bool(),
    openPrice: r.i64(), closePrice: r.i64(), openedAt: Number(r.i64()),
    wins: r.u32(), losses: r.u32(), ties: r.u32(), streak: r.u32(), bestStreak: r.u32(), rewards: r.u32(), gap: r.u8(), day: r.u32(), dayStreak: r.u16(), graceWeek: r.u32(), week: r.u32(), weekCalls: r.u32(),
  };
}

export interface HunterRecord {
  serial: bigint;
  pending: boolean;
  /** Reward bubbles redeemed. */
  freeUsed: number;
  /** Commons in a row; at 20 the next bubble is Rare or better. */
  dry: number;
  /** The UTC day of the last daily bubble, and the paid cracks made on `paidDay`. */
  freeDay: number;
  paidDay: number;
  paidToday: number;
  /** The UTC day of the last fragment bubble. */
  fragmentDay: number;
}

export function decodeHunter(data: Uint8Array): HunterRecord {
  const r = new Reader(data, 8);
  r.key();
  const serial = r.u64();
  const pending = r.bool();
  r.u64();
  return { serial, pending, freeUsed: r.u32(), dry: r.u8(), freeDay: r.u32(), paidDay: r.u32(), paidToday: r.u8(), fragmentDay: r.u32() };
}

/** What the player's two records say: reward bubbles still owed, and the Hunter and Duel themselves. */
export interface Standing {
  rewardsLeft: number;
  hunter: HunterRecord | null;
  duel: Duel | null;
}

/** Reads the Hunter (Solana) and the Duel (the rollup copy while delegated, else the Solana one). A record in an older layout reads as missing. */
export async function fetchStanding(player: PublicKey): Promise<Standing> {
  const [live, saved, hunterInfo] = await Promise.all([
    rollup.getAccountInfo(pda.duel(player)),
    base.getAccountInfo(pda.duel(player)),
    base.getAccountInfo(pda.hunter(player)),
  ]);
  const read = <T>(info: { data: Uint8Array } | null, decode: (d: Uint8Array) => T): T | null => {
    try {
      return info ? decode(info.data) : null;
    } catch {
      return null;
    }
  };
  const hunter = read(hunterInfo, decodeHunter);
  const duel = read(live ?? saved, decodeDuel);
  return { rewardsLeft: Math.max(0, (duel?.rewards ?? 0) - (hunter?.freeUsed ?? 0)), hunter, duel };
}

export interface Relic {
  address: PublicKey;
  owner: PublicKey;
  name: string;
  /** `kind-rarity`, from the metadata address; the art lives at `relics/<slug>.svg`. */
  slug: string;
}

/** A Metaplex Core `AssetV1` whose update authority is an address (all our relics). */
export function decodeRelic(address: PublicKey, data: Uint8Array): Relic {
  const r = new Reader(data, 1);
  const owner = r.key();
  const name = new Reader(data, 66);
  const title = name.string();
  const uri = name.string();
  return { address, owner, name: title, slug: uri.split('/').pop()!.replace('.json', '') };
}

const base58Disc = (name: keyof typeof DISCRIMINATORS): string => {
  const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  let n = BigInt(`0x${DISCRIMINATORS[name]}`);
  let out = '';
  for (; n > 0n; n /= 58n) out = alphabet[Number(n % 58n)] + out;
  return out;
};

/** Relics held by `owner`, or by anyone when omitted. */
export async function fetchRelics(owner?: PublicKey): Promise<Relic[]> {
  const authority = pda.authority();
  const filters = [{ memcmp: { offset: 34, bytes: authority.toBase58() } }];
  if (owner) filters.push({ memcmp: { offset: 1, bytes: owner.toBase58() } });
  const found = await base.getProgramAccounts(CORE_PROGRAM, { filters });
  return found.map((a) => decodeRelic(a.pubkey, a.account.data));
}

export interface Listing {
  seller: PublicKey;
  price: bigint;
  relic: Relic;
}

export async function fetchListings(): Promise<Listing[]> {
  const accounts = await base.getProgramAccounts(program(), { filters: [{ memcmp: { offset: 0, bytes: base58Disc('Listing') } }] });
  const rows = accounts.map((a) => {
    const r = new Reader(a.account.data, 8);
    return { seller: r.key(), asset: r.key(), price: r.u64() };
  });
  if (rows.length === 0) return [];
  const assets = await base.getMultipleAccountsInfo(rows.slice(0, 100).map((r) => r.asset));
  return rows.flatMap((row, i) => {
    const info = assets[i];
    return info ? [{ seller: row.seller, price: row.price, relic: decodeRelic(row.asset, info.data) }] : [];
  });
}

/** Decodes account bytes into records, skipping any left from an older layout (they cannot be read, and must not hide the rest). */
export function readDuels(datas: readonly Uint8Array[]): Duel[] {
  return datas.flatMap((data) => {
    try {
      return [decodeDuel(data)];
    } catch {
      return [];
    }
  });
}

const DUEL_FILTER = (): { memcmp: { offset: number; bytes: string } }[] => [{ memcmp: { offset: 0, bytes: base58Disc('Duel') } }];
let duelsCache: { at: number; read: Promise<Duel[]> } | null = null;

/**
 * Every player's record: the rollup copy while a player is delegated (it is the newest), else the Solana one.
 * Shared by The Hunted and Mend the Dome, and kept for 20 s so they do not read the chain twice.
 */
export function fetchDuels(fresh = false): Promise<Duel[]> {
  if (!fresh && duelsCache && Date.now() - duelsCache.at < 20_000) return duelsCache.read;
  const read = Promise.all([
    rollup.getProgramAccounts(program(), { filters: DUEL_FILTER() }),
    base.getProgramAccounts(program(), { filters: DUEL_FILTER() }),
  ]).then(([live, saved]) => {
    const merged = readDuels([...live, ...saved].map((a) => a.account.data));
    const first = new Map<string, Duel>();
    for (const d of merged) if (!first.has(d.owner.toBase58())) first.set(d.owner.toBase58(), d);
    return [...first.values()];
  });
  duelsCache = { at: Date.now(), read };
  read.catch(() => { duelsCache = null; });
  return read;
}

/** The Hunted: furthest ahead of MARU first. */
export async function fetchLeaders(): Promise<Duel[]> {
  return [...(await fetchDuels())].sort((a, b) => b.gap - a.gap || b.bestStreak - a.bestStreak || b.wins - a.wins).slice(0, 10);
}
