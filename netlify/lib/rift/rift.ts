import type { KV } from '../store';
import { seal, sha256Hex, unseal } from '../crypto';

/**
 * RIFT ORACLE, server side (docs/proposals/MAGICBLOCK_INTEGRATION.md, M1). The on-chain program
 * (programs/yawa_rift) stores one account per UTC day, drawn by MagicBlock's VRF. This module
 * reads those accounts for the game and asks for the next days' draws.
 *
 *   GET  /api/rift/day?date=YYYY-MM-DD   the day's draw: status, randomness, account (public, CORS)
 *   POST /api/rift/admin/setup?key=      owner only: store the devnet rift authority, show its balance
 *   POST /api/rift/admin/draw?key=       owner only: draw today and the next two days now
 *
 * The scheduled function (netlify/functions/rift-draw.ts) runs the same draw every 6 hours.
 */

export const RIFT_PROGRAM_ID = '3czGc4RuKEviFKwxHLjNcS4wBUNwvgoajpjnjsLM68j4';
/** sha256("account:RiftDay")[0..8], Anchor's account discriminator. */
export const RIFT_DAY_DISCRIMINATOR = [200, 185, 253, 216, 187, 113, 175, 19];
/** The program accepts today to three days ahead; the server keeps two days ahead drawn. */
export const DRAW_AHEAD_DAYS = 2;
/** An unanswered request can be retried after this long (the program enforces it too). */
export const RETRY_AFTER_SECONDS = 150;
/** How far back /api/rift/day answers (to verify a past day). */
const HISTORY_DAYS = 60;
const DAY_MS = 86_400_000;

export type RiftNetwork = 'devnet' | 'mainnet';

export interface RiftDayState {
  day: number;
  status: 'pending' | 'drawn';
  attempt: number;
  /** 32 bytes as hex; all zeros until drawn. */
  randomness: string;
  requestedAt: number;
  drawnAt: number;
  drawnSlot: number;
}

/** What the server needs from Solana (netlify/lib/rift/riftChain.ts, pre-bundled). */
export interface RiftChain {
  /** The signing authority's address, or null for a read-only client. */
  authority(): Promise<string | null>;
  balanceSol(): Promise<number>;
  dayAddress(day: number): Promise<string>;
  /** The day account's data, or null if it does not exist yet. */
  readDay(day: number): Promise<Uint8Array | null>;
  /** Send request_day; resolves to the signature. */
  requestDay(day: number): Promise<string>;
}

export interface RiftConfig {
  network: RiftNetwork;
  /** The authority from RIFT_AUTHORITY_SECRET (required on mainnet). */
  envSecret: Uint8Array | null;
  /** Seals the devnet authority stored through /admin/setup. */
  sealKey: string | null;
  adminKeyHash: string;
  chain(secret: Uint8Array | null): RiftChain;
}

export const dayOfDate = (date: string): number => Math.floor(Date.parse(`${date}T00:00:00Z`) / DAY_MS);
export const dateOfDay = (day: number): string => new Date(day * DAY_MS).toISOString().slice(0, 10);
export const explorerUrl = (address: string, network: RiftNetwork): string =>
  `https://explorer.solana.com/address/${address}${network === 'devnet' ? '?cluster=devnet' : ''}`;

/** The RiftDay account (8-byte discriminator, then the fields in order). Null if it is not one. */
export function decodeRiftDay(data: Uint8Array): RiftDayState | null {
  if (data.length < 71 || RIFT_DAY_DISCRIMINATOR.some((b, i) => data[i] !== b)) return null;
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const status = data[12];
  if (status !== 1 && status !== 2) return null;
  let hex = '';
  for (let i = 14; i < 46; i++) hex += data[i].toString(16).padStart(2, '0');
  return {
    day: v.getUint32(8, true),
    status: status === 2 ? 'drawn' : 'pending',
    attempt: data[13],
    randomness: hex,
    requestedAt: Number(v.getBigInt64(46, true)),
    drawnAt: Number(v.getBigInt64(54, true)),
    drawnSlot: Number(v.getBigUint64(62, true)),
  };
}

const json = (status: number, body: unknown, cache = 'no-store'): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': cache, 'Access-Control-Allow-Origin': '*' } });

async function authority(kv: KV, c: RiftConfig): Promise<Uint8Array | null> {
  if (c.envSecret) return c.envSecret;
  if (c.network !== 'devnet' || !c.sealKey) return null;
  const stored = await kv.get<{ sealed: string }>('rift-auth');
  const raw = stored ? await unseal(stored.sealed, c.sealKey) : null;
  if (!raw) return null;
  try {
    const arr = JSON.parse(raw) as number[];
    return arr.length === 64 ? Uint8Array.from(arr) : null;
  } catch {
    return null;
  }
}

/** One day as the game sees it: drawn days are final, so they are kept once read. */
async function dayView(kv: KV, c: RiftConfig, chain: RiftChain, day: number): Promise<{ status: 'drawn' | 'pending' | 'none'; state: RiftDayState | null }> {
  const kept = await kv.get<RiftDayState>(`rift-day/${c.network}/${day}`);
  if (kept) return { status: 'drawn', state: kept };
  const data = await chain.readDay(day);
  const state = data ? decodeRiftDay(data) : null;
  if (!state) return { status: 'none', state: null };
  if (state.status === 'drawn' && state.day === day) await kv.set(`rift-day/${c.network}/${day}`, state);
  return { status: state.status, state };
}

/** Draw today and the next DRAW_AHEAD_DAYS days where they are missing (or a request went unanswered). */
export async function drawAhead(kv: KV, c: RiftConfig, nowMs: number): Promise<{ date: string; result: string }[]> {
  const secret = await authority(kv, c);
  if (!secret) return [{ date: dateOfDay(Math.floor(nowMs / DAY_MS)), result: 'no authority' }];
  const chain = c.chain(secret);
  const today = Math.floor(nowMs / DAY_MS);
  const out: { date: string; result: string }[] = [];
  for (let day = today; day <= today + DRAW_AHEAD_DAYS; day++) {
    const v = await dayView(kv, c, chain, day);
    const due = v.status === 'none' || (v.status === 'pending' && nowMs / 1000 - (v.state?.requestedAt ?? 0) >= RETRY_AFTER_SECONDS);
    if (!due) {
      out.push({ date: dateOfDay(day), result: v.status });
      continue;
    }
    try {
      out.push({ date: dateOfDay(day), result: `requested ${await chain.requestDay(day)}` });
    } catch (err) {
      console.warn('[rift] draw failed', dateOfDay(day), err instanceof Error ? err.message : err);
      out.push({ date: dateOfDay(day), result: 'failed' });
    }
  }
  return out;
}

export async function riftRoute(req: Request, path: string, kv: KV, c: RiftConfig, nowMs: number): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Max-Age': '600' } });
  const url = new URL(req.url);

  if (path === '/api/rift/day' && req.method === 'GET') {
    const date = url.searchParams.get('date') ?? '';
    const day = /^\d{4}-\d{2}-\d{2}$/.test(date) ? dayOfDate(date) : NaN;
    const today = Math.floor(nowMs / DAY_MS);
    if (!Number.isFinite(day) || dateOfDay(day) !== date || day < today - HISTORY_DAYS || day > today + DRAW_AHEAD_DAYS + 1) return json(400, { ok: false, error: 'bad date' });
    const chain = c.chain(null);
    let v;
    try {
      v = await dayView(kv, c, chain, day);
    } catch (err) {
      console.warn('[rift] read failed', err instanceof Error ? err.message : err);
      return json(503, { ok: false, error: 'solana unreachable' }, 'no-store');
    }
    const account = await chain.dayAddress(day);
    const body = {
      ok: true,
      network: c.network,
      program: RIFT_PROGRAM_ID,
      date,
      day,
      status: v.status,
      account,
      explorer: explorerUrl(account, c.network),
      ...(v.status === 'drawn' && v.state ? { randomness: v.state.randomness, drawnAt: v.state.drawnAt, drawnSlot: v.state.drawnSlot } : {}),
    };
    // a drawn day never changes; anything else is asked again soon
    return json(200, body, v.status === 'drawn' ? 'public, max-age=86400' : 'public, max-age=30');
  }

  if (path.startsWith('/api/rift/admin/') && req.method === 'POST') {
    const key = url.searchParams.get('key') ?? '';
    if (!key || (await sha256Hex(key)) !== c.adminKeyHash) return json(404, { error: 'not found' });
    if (path === '/api/rift/admin/setup') {
      let b: Record<string, unknown> = {};
      try {
        const t = await req.text();
        b = t ? (JSON.parse(t) as Record<string, unknown>) : {};
      } catch {
        return json(400, { error: 'bad body' });
      }
      if (Array.isArray(b.secretKey)) {
        if (c.network !== 'devnet') return json(400, { error: 'on mainnet the authority comes from RIFT_AUTHORITY_SECRET only' });
        if (!c.sealKey) return json(503, { error: 'no seal key' });
        const arr = (b.secretKey as unknown[]).map(Number);
        if (arr.length !== 64 || arr.some((x) => !Number.isInteger(x) || x < 0 || x > 255)) return json(400, { error: 'bad key' });
        await kv.set('rift-auth', { sealed: await seal(JSON.stringify(arr), c.sealKey) });
      }
      const secret = await authority(kv, c);
      if (!secret) return json(503, { error: 'no authority' });
      const ch = c.chain(secret);
      return json(200, { network: c.network, program: RIFT_PROGRAM_ID, authority: await ch.authority(), balance: await ch.balanceSol() });
    }
    if (path === '/api/rift/admin/draw') return json(200, { network: c.network, days: await drawAhead(kv, c, nowMs) });
  }
  return json(404, { error: 'not found' });
}
