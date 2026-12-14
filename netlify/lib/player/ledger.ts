import {
  ECONOMY, applyRun, boundRun, buy, callSign, canBuy, claimAdBonus, equip, grantUnlocks, importLocal, newEconomy, parseEconomy, rollSeason, seasonAt, seasonTier, topUpRun,
  type AdBonus, type EconomyState, type RunClaim, type RunGrant,
} from '../../../src/core/economy';
import { randomToken, sha256Hex } from '../crypto';
import type { CasKV } from '../store';
import { verifySsv } from './ssv';
import { isSolanaAddress, verifyWalletBytes, verifyWalletSignature, walletMessage } from './wallet';
import { checkSiws, type SiwsInput } from '../../../src/core/solana/siws';
import { mintRelic, playerRelics, relicSetup, relicStatus, type RelicConfig } from './relics';

/**
 * The server ledger (P8 E2): the authority for each player's Time Shards, Legion XP and items.
 * The server runs the game's own payment rules (src/core/economy), so it pays exactly what the
 * game shows, and adds what a client cannot be trusted with: a run lasts no longer than the
 * server saw it last, every payout counts once, the per-run and per-day caps hold across devices,
 * and a rewarded-ad bonus is paid only after Google confirms the ad (AdMob server-side verification).
 *
 * Players have a silent account: a random id and a secret token, no login and nothing personal.
 *
 *   GET  /api/player/status    { ok, enabled }
 *   POST /api/player/register  a new account: { pid, token } (rate-limited per network address)
 *   GET  /api/player/state     the player's economy
 *   POST /api/player/import    once: progress made before the server ledger (capped)
 *   POST /api/player/run/start a token proving when a run started
 *   POST /api/player/sync      apply queued operations in order: runs, ad bonuses, purchases, equips
 *   POST /api/player/delete    erase the account and its data
 *   GET  /api/player/season    the season and its board (anonymous call signs), and the player's place
 *   POST /api/player/wallet/nonce    a one-time message for a wallet to sign ({ purpose: link | restore })
 *   POST /api/player/wallet/link     link the signing wallet to this player (one wallet, one player)
 *   POST /api/player/wallet/unlink   remove the link
 *   POST /api/player/wallet/restore  on a new device: the wallet's signature moves this device to its player
 *   GET  /api/player/relics, POST /api/player/relics/mint, GET /api/relics/status,
 *   POST /api/relics/admin/setup     on-chain Relics (relics.ts)
 *   GET  /api/player/ssv       AdMob's reward callback (signed by Google)
 *
 * The token travels in the X-Chagy-Player header. Writes to a player use compare-and-set, so two
 * devices syncing at once cannot lose a payment.
 */

export interface PlayerDeps {
  kv: CasKV;
  fetch: typeof fetch;
  now: () => number;
  /** False when LEDGER_DISABLED is set: every route but status answers 503. */
  enabled: boolean;
  /** On-chain Relics (null: not configured). */
  relics?: RelicConfig | null;
}

export interface PlayerRecord {
  v: 1;
  pid: string;
  created: number;
  imported: boolean;
  s: EconomyState;
  /** Operation ids already applied (each one counts once). */
  ops: string[];
  /** The latest run: what a revived run's second end is topped up against. */
  last: { runId: string; pre: EconomyState; paid: RunGrant; daily: boolean } | null;
  /** Run-start tokens (hash → time). */
  starts: Record<string, number>;
  /** Rewarded ads Google confirmed and not yet claimed (nonce → transaction, time). */
  ads: Record<string, { tx: string; at: number }>;
  /** The linked Solana wallet (P8 E3). */
  wallet?: { address: string; linkedAt: number } | null;
  /** The message a wallet was asked to sign, until it is used or expires. */
  walletAsk?: { purpose: 'link' | 'restore'; message: string; siws?: SiwsInput; at: number } | null;
}

export type Op =
  | { id: string; type: 'run'; runToken?: string; clientRunId: string; at: number; claim: RunClaim; revived?: boolean }
  | { id: string; type: 'ad'; kind: AdBonus; nonce: string; runToken?: string; clientRunId?: string }
  | { id: string; type: 'buy'; item: string }
  | { id: string; type: 'equip'; item: string };

export interface OpResult {
  id: string;
  ok: boolean;
  /** Not settled yet (an ad whose confirmation has not arrived): send it again later. */
  pending?: boolean;
  reason?: string;
  shards?: number;
}

const HEADER = 'x-chagy-player';
const APP_ORIGINS = ['https://localhost', 'capacitor://localhost', 'http://localhost'];
const OPS_KEEP = 300;
const STARTS_KEEP = 6;
const START_MAX_AGE_MS = 6 * 3_600_000;
const AD_MAX_AGE_MS = 24 * 3_600_000;
const REGISTER_PER_HOUR = 20;
const MAX_BODY = 64 * 1024;
const MAX_OPS = 40;
const ID_RE = /^[A-Za-z0-9_-]{6,64}$/;
/** Operation ids may carry an item id (`buy-echo.aurora`). */
const OP_ID_RE = /^[A-Za-z0-9_.-]{6,96}$/;

const recKey = (pid: string): string => `p/${pid}`;
const walletKey = (address: string): string => `w/${address}`;
const WALLET_ASK_TTL_MS = 10 * 60_000;
/** The site a sign-in names (its domain must be the one the wallet sees: the site, also in the app). */
const SIWS_SITE: string | null = 'https://yawazoneera.netlify.app';
const BOARD_KEEP = 100;
const BOARD_SHOW = 50;

interface SeasonRow {
  pid: string;
  sign: string;
  xp: number;
  at: number;
}

/** Put the player's season XP on the season board (top 100), or take them off it. Best effort. */
async function boardPut(d: PlayerDeps, season: number, pid: string, xp: number | null): Promise<void> {
  if (season <= 0) return;
  const key = `sb/${season}`;
  try {
    for (let attempt = 0; attempt < 5; attempt++) {
      const { value, tag } = await d.kv.getTagged<SeasonRow[]>(key);
      const rows = (value ?? []).filter((r) => r.pid !== pid);
      if (xp !== null && xp > 0) rows.push({ pid, sign: callSign(pid), xp, at: d.now() });
      rows.sort((a, b) => b.xp - a.xp || a.at - b.at);
      const next = rows.slice(0, BOARD_KEEP);
      // nothing to change (not on the board and not good enough for it)
      if (value && JSON.stringify(next) === JSON.stringify(value)) return;
      if (await d.kv.setIfTag(key, next, tag)) return;
    }
  } catch (err) {
    console.warn('[player] season board not updated', err instanceof Error ? err.message : err);
  }
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}

async function readBody(req: Request): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (text.length > MAX_BODY) throw new Error('too large');
  const j = text ? (JSON.parse(text) as unknown) : {};
  return j && typeof j === 'object' && !Array.isArray(j) ? (j as Record<string, unknown>) : {};
}

const runIdOf = async (op: { runToken?: string; clientRunId?: string }): Promise<{ runId: string; hash: string | null }> => {
  if (typeof op.runToken === 'string' && ID_RE.test(op.runToken)) {
    const hash = await sha256Hex(op.runToken);
    return { runId: `r-${hash.slice(0, 20)}`, hash };
  }
  return { runId: `o-${typeof op.clientRunId === 'string' && ID_RE.test(op.clientRunId) ? op.clientRunId : 'x'}`, hash: null };
};

/** Apply one operation to a record (pure apart from the hash). */
async function applyOp(rec: PlayerRecord, op: Op, now: number): Promise<OpResult> {
  const res = (ok: boolean, extra: Partial<OpResult> = {}): OpResult => ({ id: op.id, ok, ...extra });
  switch (op.type) {
    case 'run': {
      const { runId, hash } = await runIdOf(op);
      const started = hash ? rec.starts[hash] : undefined;
      let elapsed: number | null = null;
      if (started !== undefined) elapsed = Math.max(0, (now - started) / 1000);
      else {
        // played without reaching the server at its start: accepted while recent, at the offline limit
        const at = typeof op.at === 'number' ? op.at : 0;
        if (!(at > now - ECONOMY.sync.offlineMaxAgeHours * 3_600_000 && at <= now + 60_000)) return res(false, { reason: 'too old' });
        if (op.clientRunId === undefined || !ID_RE.test(op.clientRunId)) return res(false, { reason: 'bad run' });
      }
      const runKey = started !== undefined ? runId : `o-${op.clientRunId}`;
      const summary = boundRun(op.claim ?? ({} as RunClaim), runKey, elapsed, now);
      if (op.revived && rec.last?.runId === runKey) {
        const t = topUpRun(rec.last.pre, rec.s, summary, rec.last.paid);
        rec.s = grantUnlocks(t.state).state;
        return res(true, { shards: t.paid ? t.grant.shards : 0 });
      }
      const pre = rec.s;
      const a = applyRun(rec.s, summary);
      rec.s = grantUnlocks(a.state).state;
      if (a.paid) rec.last = { runId: runKey, pre, paid: a.grant, daily: summary.daily };
      return res(true, { shards: a.paid ? a.grant.shards : 0 });
    }
    case 'ad': {
      if (op.kind !== 'double' && op.kind !== 'chest') return res(false, { reason: 'bad kind' });
      const seen = typeof op.nonce === 'string' ? rec.ads[op.nonce] : undefined;
      // Google's confirmation can arrive a few seconds after the ad: ask again later
      if (!seen) return res(false, { pending: true, reason: 'not confirmed yet' });
      const last = rec.last;
      let grant: RunGrant | null = null;
      if (op.kind === 'double') {
        // the run is known by its start token, or (played offline, or its token expired) by the client's id
        const { runId, hash } = await runIdOf(op);
        const names = [hash ? runId : null, `o-${op.clientRunId ?? ''}`];
        if (!last || !names.includes(last.runId)) return res(false, { reason: 'not the latest run' });
        grant = last.paid;
      }
      const c = claimAdBonus(rec.s, op.kind, grant, last?.daily ?? false, now);
      // the confirmation is spent either way: one ad, one claim
      delete rec.ads[op.nonce];
      if (!c.ok) return res(false, { reason: c.reason });
      rec.s = c.state;
      return res(true, { shards: c.shards });
    }
    case 'buy': {
      const v = canBuy(rec.s, op.item);
      if (!v.ok) return res(false, { reason: v.reason });
      const next = buy(rec.s, op.item, now);
      if (next === rec.s) return res(false, { reason: 'refused' });
      rec.s = equip(next, op.item);
      return res(true);
    }
    case 'equip': {
      if (!rec.s.owned.includes(op.item)) return res(false, { reason: 'not owned' });
      rec.s = equip(rec.s, op.item);
      return res(true);
    }
    default:
      return { id: (op as { id: string }).id, ok: false, reason: 'unknown operation' };
  }
}

/** Read, change and write a player with compare-and-set, retrying when another write got in first. */
async function update<T>(d: PlayerDeps, pid: string, change: (rec: PlayerRecord) => Promise<T>): Promise<{ rec: PlayerRecord; out: T } | null> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const { value, tag } = await d.kv.getTagged<PlayerRecord>(recKey(pid));
    if (!value) return null;
    const rec = structuredClone(value);
    const out = await change(rec);
    if (await d.kv.setIfTag(recKey(pid), rec, tag)) return { rec, out };
  }
  throw new Error('busy');
}

async function auth(req: Request, d: PlayerDeps): Promise<string | null> {
  const token = req.headers.get(HEADER);
  if (!token || !ID_RE.test(token)) return null;
  return d.kv.get<string>(`t/${await sha256Hex(token)}`);
}

async function register(req: Request, d: PlayerDeps): Promise<Response> {
  const now = d.now();
  const ip = req.headers.get('x-nf-client-connection-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  // network addresses are kept only as a salted hash, for one hour, to limit sign-ups
  const rl = `rl/${(await sha256Hex(`player-rl:${ip}`)).slice(0, 24)}/${Math.floor(now / 3_600_000)}`;
  const n = (await d.kv.get<number>(rl)) ?? 0;
  if (n >= REGISTER_PER_HOUR) return json(429, { error: 'too many new players from this network, try again later' });
  await d.kv.set(rl, n + 1);
  const pid = randomToken(12);
  const token = randomToken(32);
  const rec: PlayerRecord = { v: 1, pid, created: now, imported: false, s: newEconomy(now), ops: [], last: null, starts: {}, ads: {} };
  if (!(await d.kv.setIfTag(recKey(pid), rec, null))) return json(500, { error: 'try again' });
  await d.kv.set(`t/${await sha256Hex(token)}`, pid);
  return json(200, { pid, token, state: rec.s });
}

async function ssvCallback(req: Request, d: PlayerDeps): Promise<Response> {
  const reward = await verifySsv(req.url, d.fetch, d.now());
  if (!reward) return json(400, { error: 'unverified' });
  // Google may retry a callback: a transaction counts once, and the answer is 200 either way
  const txKey = `x/${reward.transactionId}`;
  if (await d.kv.get(txKey)) return json(200, { ok: true });
  if (!ID_RE.test(reward.userId) || !ID_RE.test(reward.customData)) return json(200, { ok: true, ignored: true });
  const done = await update(d, reward.userId, async (rec) => {
    const now = d.now();
    for (const [k, v] of Object.entries(rec.ads)) if (now - v.at > AD_MAX_AGE_MS) delete rec.ads[k];
    rec.ads[reward.customData] = { tx: reward.transactionId, at: now };
    return true;
  }).catch(() => null);
  if (done) await d.kv.set(txKey, { at: d.now(), pid: reward.userId });
  return json(200, { ok: true });
}

function parseOps(v: unknown): Op[] | null {
  if (!Array.isArray(v) || v.length > MAX_OPS) return null;
  const out: Op[] = [];
  for (const o of v) {
    if (!o || typeof o !== 'object') return null;
    const op = o as Op;
    if (typeof op.id !== 'string' || !OP_ID_RE.test(op.id)) return null;
    if (!['run', 'ad', 'buy', 'equip'].includes(op.type)) return null;
    if ((op.type === 'buy' || op.type === 'equip') && (typeof op.item !== 'string' || op.item.length > 40)) return null;
    out.push(op);
  }
  return out;
}

async function route(req: Request, d: PlayerDeps): Promise<Response> {
  const path = new URL(req.url).pathname.replace(/\/+$/, '');
  const m = req.method;
  if (path === '/api/player/status' && m === 'GET') return json(200, { ok: true, enabled: d.enabled });
  if (!d.enabled) return json(503, { error: 'the server ledger is switched off' });
  if (path === '/api/player/ssv' && m === 'GET') return ssvCallback(req, d);
  if (path === '/api/player/register' && m === 'POST') return register(req, d);
  if (path === '/api/relics/status' && m === 'GET') return relicStatus(d.kv, d.relics ?? null);
  if (path === '/api/relics/admin/setup' && m === 'POST') return relicSetup(req, d.kv, d.relics ?? null);

  if (path === '/api/player/season' && m === 'GET') {
    const info = seasonAt(d.now());
    const rows = info.id > 0 ? ((await d.kv.get<SeasonRow[]>(`sb/${info.id}`)) ?? []) : [];
    const me = await auth(req, d);
    const mine = me ? rows.findIndex((r) => r.pid === me) : -1;
    return json(200, {
      season: { id: info.id, startsAt: info.startMs, endsAt: info.endMs, daysLeft: info.daysLeft },
      rows: rows.slice(0, BOARD_SHOW).map((r, i) => ({ rank: i + 1, sign: r.sign, tier: seasonTier(r.xp).tier, xp: r.xp, me: r.pid === me })),
      me: me ? { rank: mine >= 0 ? mine + 1 : null, sign: callSign(me) } : null,
    });
  }

  const pid = await auth(req, d);
  if (!pid) return json(401, { error: 'unknown player' });
  const now = d.now();

  if (path === '/api/player/relics' && m === 'GET') {
    const rec = await d.kv.get<PlayerRecord>(recKey(pid));
    return rec ? playerRelics(d.kv, d.relics ?? null, rec) : json(401, { error: 'unknown player' });
  }

  if (path === '/api/player/state' && m === 'GET') {
    const rec = await d.kv.get<PlayerRecord>(recKey(pid));
    return rec ? json(200, { state: rec.s, imported: rec.imported, wallet: rec.wallet?.address ?? null, sign: callSign(pid) }) : json(401, { error: 'unknown player' });
  }
  if (m !== 'POST') return json(404, { error: 'not found' });
  let body: Record<string, unknown>;
  try {
    body = await readBody(req);
  } catch {
    return json(400, { error: 'bad body' });
  }

  if (path === '/api/player/import') {
    const r = await update(d, pid, async (rec) => {
      // once, and only into an account that has not played on the server yet
      if (rec.imported || rec.s.stats.runs > 0 || rec.ops.length > 0) return false;
      rec.imported = true;
      const local = parseEconomy(JSON.stringify(body.state ?? null), now);
      rec.s = importLocal(local, now);
      return true;
    });
    return r ? json(200, { imported: r.out, state: r.rec.s }) : json(401, { error: 'unknown player' });
  }

  if (path === '/api/player/run/start') {
    const token = randomToken(18);
    const hash = await sha256Hex(token);
    const r = await update(d, pid, async (rec) => {
      for (const [k, at] of Object.entries(rec.starts)) if (now - at > START_MAX_AGE_MS) delete rec.starts[k];
      rec.starts[hash] = now;
      const keep = Object.entries(rec.starts).sort((a, b) => b[1] - a[1]).slice(0, STARTS_KEEP);
      rec.starts = Object.fromEntries(keep);
      return true;
    });
    return r ? json(200, { runToken: token }) : json(401, { error: 'unknown player' });
  }

  if (path === '/api/player/sync') {
    const ops = parseOps(body.ops);
    if (!ops) return json(400, { error: 'bad operations' });
    const r = await update(d, pid, async (rec) => {
      const results: OpResult[] = [];
      for (const op of ops) {
        if (rec.ops.includes(op.id)) {
          results.push({ id: op.id, ok: true, reason: 'already applied' });
          continue;
        }
        const out = await applyOp(rec, op, now);
        results.push(out);
        // a pending operation is not spent: it is sent again
        if (!out.pending) rec.ops = [...rec.ops, op.id].slice(-OPS_KEEP);
      }
      // the season moves on by the calendar, even for a player with nothing to send
      rec.s = rollSeason(rec.s, now);
      return results;
    });
    if (r) await boardPut(d, r.rec.s.season.id, pid, r.rec.s.season.xp);
    return r ? json(200, { results: r.out, state: r.rec.s }) : json(401, { error: 'unknown player' });
  }

  if (path === '/api/player/relics/mint') {
    const rec = await d.kv.get<PlayerRecord>(recKey(pid));
    return rec ? mintRelic(d.kv, d.relics ?? null, rec, body.id, now) : json(401, { error: 'unknown player' });
  }

  if (path === '/api/player/wallet/nonce') {
    const purpose = body.purpose === 'restore' ? 'restore' : 'link';
    const nonce = (await sha256Hex(randomToken(16))).slice(0, 24);
    const message = walletMessage(purpose, callSign(pid), nonce, now, WALLET_ASK_TTL_MS);
    // Sign In With Solana: the wallet shows a proper sign-in for our domain instead of a caution
    const site = new URL(req.url).origin;
    const siws: SiwsInput = {
      domain: new URL(SIWS_SITE ?? site).host,
      statement: purpose === 'link' ? `Link this wallet to your YAWA ZONE player ${callSign(pid)}. A signature only: no transaction, no fee.` : 'Restore your YAWA ZONE progress on this device. A signature only: no transaction, no fee.',
      uri: SIWS_SITE ?? site,
      version: '1',
      chainId: 'mainnet',
      nonce,
      issuedAt: new Date(now).toISOString(),
      expirationTime: new Date(now + WALLET_ASK_TTL_MS).toISOString(),
    };
    const r = await update(d, pid, async (rec) => {
      rec.walletAsk = { purpose, message, siws, at: now };
      return true;
    });
    return r ? json(200, { message, siws }) : json(401, { error: 'unknown player' });
  }

  if (path === '/api/player/wallet/link' || path === '/api/player/wallet/restore') {
    const purpose = path.endsWith('/link') ? 'link' : 'restore';
    const address = body.address;
    const signature = typeof body.signature === 'string' ? body.signature : '';
    if (!isSolanaAddress(address)) return json(400, { error: 'not a Solana address' });
    const rec = await d.kv.get<PlayerRecord>(recKey(pid));
    if (!rec) return json(401, { error: 'unknown player' });
    const ask = rec.walletAsk;
    if (!ask || ask.purpose !== purpose || now - ask.at > WALLET_ASK_TTL_MS) return json(400, { error: 'ask for a new message' });
    if (typeof body.signedMessage === 'string') {
      // Sign In With Solana: the wallet wrote the message; check it is ours, then the signature over it
      let text: string;
      let bytes: Uint8Array<ArrayBuffer>;
      try {
        const bin = atob(body.signedMessage);
        bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
        text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      } catch {
        return json(400, { error: 'bad signed message' });
      }
      const why = ask.siws ? checkSiws(text, ask.siws, address, now) : 'ask for a new message';
      if (why) return json(400, { error: `the sign-in does not match (${why})` });
      if (!(await verifyWalletBytes(address, bytes, signature))) return json(400, { error: 'the signature does not match' });
    } else if (!(await verifyWalletSignature(address, ask.message, signature))) return json(400, { error: 'the signature does not match' });
    // the message is spent either way
    await update(d, pid, async (r) => {
      r.walletAsk = null;
      return true;
    });
    const owner = await d.kv.get<string>(walletKey(address));
    if (purpose === 'link') {
      if (owner && owner !== pid) return json(409, { error: 'this wallet is linked to another player: use RESTORE WITH WALLET instead' });
      if (rec.wallet && rec.wallet.address !== address) return json(409, { error: 'unlink the current wallet first' });
      // claim the wallet for this player only if nobody else did in between
      if (!owner) {
        const { tag } = await d.kv.getTagged<string>(walletKey(address));
        if (!(await d.kv.setIfTag(walletKey(address), pid, tag))) return json(409, { error: 'try again' });
      }
      const u = await update(d, pid, async (r) => {
        r.wallet = { address, linkedAt: now };
        return true;
      });
      return u ? json(200, { linked: address, state: u.rec.s }) : json(401, { error: 'unknown player' });
    }
    // restore: this device moves to the wallet's player
    if (!owner) return json(404, { error: 'no progress is linked to this wallet' });
    if (owner === pid) return json(200, { restored: false, pid, state: rec.s, reason: 'already this player' });
    const target = await d.kv.get<PlayerRecord>(recKey(owner));
    if (!target) return json(404, { error: 'no progress is linked to this wallet' });
    const token = randomToken(32);
    await d.kv.set(`t/${await sha256Hex(token)}`, owner);
    // the account this device had is dropped if it never played
    if (rec.s.stats.runs === 0 && rec.ops.length === 0 && !rec.wallet) {
      await d.kv.delete(recKey(pid));
      await d.kv.delete(`t/${await sha256Hex(req.headers.get(HEADER)!)}`);
    }
    return json(200, { restored: true, pid: owner, token, state: target.s });
  }

  if (path === '/api/player/wallet/unlink') {
    const u = await update(d, pid, async (r) => {
      const was = r.wallet?.address ?? null;
      r.wallet = null;
      return was;
    });
    if (!u) return json(401, { error: 'unknown player' });
    if (u.out && (await d.kv.get<string>(walletKey(u.out))) === pid) await d.kv.delete(walletKey(u.out));
    return json(200, { linked: null });
  }

  if (path === '/api/player/delete') {
    await boardPut(d, seasonAt(now).id, pid, null);
    const gone = await d.kv.get<PlayerRecord>(recKey(pid));
    if (gone?.wallet && (await d.kv.get<string>(walletKey(gone.wallet.address))) === pid) await d.kv.delete(walletKey(gone.wallet.address));
    await d.kv.delete(recKey(pid));
    const token = req.headers.get(HEADER)!;
    await d.kv.delete(`t/${await sha256Hex(token)}`);
    return json(200, { deleted: true });
  }
  return json(404, { error: 'not found' });
}

/** The entry point, with CORS for the Android app's web view (token header, no cookies). */
export async function handlePlayer(req: Request, d: PlayerDeps): Promise<Response> {
  const origin = req.headers.get('origin');
  const cors = !!origin && APP_ORIGINS.includes(origin);
  if (req.method === 'OPTIONS') {
    if (!cors) return new Response(null, { status: 204 });
    return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': origin!, 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type, X-Chagy-Player', 'Access-Control-Max-Age': '600', Vary: 'Origin' } });
  }
  let res: Response;
  try {
    res = await route(req, d);
  } catch (err) {
    console.error('[player]', err instanceof Error ? err.message : err);
    res = json(err instanceof Error && err.message === 'busy' ? 409 : 500, { error: 'try again' });
  }
  if (!cors) return res;
  const h = new Headers(res.headers);
  h.set('Access-Control-Allow-Origin', origin!);
  h.set('Vary', 'Origin');
  return new Response(res.body, { status: res.status, headers: h });
}
