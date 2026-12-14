import { parseCommand } from '../../src/core/kick/commands';
import type { EffectKind, StreamEvent } from '../../src/core/kick/kickTypes';
import { buildBoard, mergeBest, validateRun, weekId, type BoardEntry, type BoardRow, type Presence } from '../../src/core/kick/leaderboard';
import { cleanLabel, cleanName } from '../../src/core/kick/names';
import { KICK_EVENT_TYPES, normalizeKickEvent } from '../../src/core/kick/normalize';
import { sanitizeOverlayState, type OverlayFeed, type OverlayState } from '../../src/core/kick/overlayState';
import { EFFECT_LABEL, POLL_OPTIONS } from '../../src/core/kick/poll';
import { KICK_REWARDS } from '../../src/core/kick/rewards';
import { isIngestUrl, isStreamKey } from '../../src/core/stream/kickIngest';
import { seasonAt } from '../../src/core/economy/season';
import { KICK_STUDIO } from '../../src/config/brand';
import { importRsaPublicKey, pkceChallenge, randomToken, seal, sha256Hex, unseal, verifyKickSignature } from './crypto';
import { CHANNEL_WRITE_SCOPE, KICK_SCOPES, KickError, STREAMING_SCOPE, authorizeUrl, exchangeCode, fetchPublicKey, kickCall, refreshTokens, type KickApp, type KickChannel, type KickUser } from './kickApi';
import type { KV } from './store';
import { diagRoute } from './diag';

/**
 * Every route of Kick Streamer Mode (YAWA ZONE GENESIS), served by netlify/functions/kick.ts:
 *
 *   GET  /api/kick/status         is the feature configured, does storage work
 *   GET  /api/kick/login          starts Kick sign-in (OAuth 2.1 + PKCE); ?streaming=1 also asks
 *                                 for the stream key scope; ?client=app signs in the Android app
 *   GET  /kick/callback           finishes sign-in, subscribes to the channel's events
 *   GET  /api/kick/me             the signed-in streamer (or { connected: false })
 *   POST /api/kick/logout         disconnects: unsubscribes, forgets tokens
 *   POST /api/kick/webhook        Kick's event delivery (signature checked)
 *   GET  /api/kick/events         the streamer's queued events, after a cursor
 *   POST /api/kick/state          the game's live state, for the overlay and presence
 *   POST /api/kick/run            a finished run, for the weekly leaderboard
 *   POST /api/kick/chat           one of the game's fixed chat messages
 *   POST /api/kick/rewards        install or remove the game's channel point rewards
 *   POST /api/kick/redemptions    accept (played) or reject (refund) redemptions
 *   POST /api/kick/overlay/reset  a new private overlay link
 *   GET  /api/kick/overlay        the overlay feed, by its private key
 *   GET  /api/kick/stream-key     the channel's RTMPS URL and key, fresh from Kick (GO LIVE)
 *   GET  /api/kick/channel        the stream title and category on Kick
 *   POST /api/kick/channel        set the stream title and category (GO LIVE)
 *   GET  /api/kick/categories     search Kick's categories (?q=)
 *   POST /api/kick/app/session    the Android app trades its one-time sign-in code for a token
 *   GET  /api/leaderboard         the global streamers leaderboard (public)
 *
 * Tokens are stored encrypted (AES-GCM, key derived from the client secret); the browser only
 * ever holds a random session id in an HttpOnly cookie (the Android app: as a Bearer token), and
 * it is stored only as its hash. The stream key is never stored or logged: /api/kick/stream-key
 * reads it from Kick on each request and hands it to the streamer's own OBS or phone.
 */

export interface Deps {
  kv: KV;
  fetch: typeof fetch;
  now: () => number;
  app: KickApp | null;
  /** The site's public origin, e.g. https://yawazoneera.netlify.app */
  site: string;
}

interface Streamer {
  uid: number;
  name: string;
  slug: string;
  avatar: string;
  tok: string;
  ref: string;
  exp: number;
  subs: string[];
  rewards: Partial<Record<EffectKind, string>>;
  live: boolean;
  liveAt: number;
  overlayKey: string;
  overlayHash: string;
  rl: { chat?: number; run?: number; presence?: number; streamKey?: number };
  rank: { rank: number; best: number; of: number; week: string } | null;
  /** Scopes the streamer granted; streamkey:read only after they turn on GO LIVE. */
  scopes: string[];
  /** GO LIVE asked for channel:write and Kick did not grant it (the Kick app is not allowed it). */
  writeDenied?: boolean;
  at: number;
}

const COOKIE = 'yzg_kick';
const SESSION_DAYS = 30;
const OAUTH_TTL_MS = 10 * 60_000;
const EVENT_TTL_MS = 2 * 60_000;
const WEBHOOK_SKEW_MS = 10 * 60_000;
const MAX_BODY = 16_384;
const RL = { chatMs: 4000, runMs: 15_000, presenceMs: 15_000, liveCheckMs: 120_000, supportersMs: 60_000, streamKeyMs: 3000 };
const HANDOFF_TTL_MS = 2 * 60_000;
/** Where the Android app's sign-in returns (an intent filter in AndroidManifest.xml). */
export const APP_RETURN = 'app.chronicleofchagy://kick/callback';
/** The app builds that may receive a sign-in (store, staging and debug installs). */
const APP_PACKAGES = ['app.chronicleofchagy', 'app.chronicleofchagy.staging', 'app.chronicleofchagy.debug'];

/**
 * Sends the phone's browser back into the app. Chrome often ignores a plain redirect to an app
 * scheme, so this page tries an Android intent link (naming the exact app build) at once and also
 * shows a button, which always works because it is a tap.
 */
function appReturn(query: string, pkg: string): Response {
  const pk = APP_PACKAGES.includes(pkg) ? pkg : APP_PACKAGES[0];
  const intent = `intent://kick/callback?${query}#Intent;scheme=app.chronicleofchagy;package=${pk};end`;
  const plain = `${APP_RETURN}?${query}`;
  const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Back to YAWA ZONE</title>
<style>html,body{margin:0;height:100%;background:#05070d;color:#d8f6f2;font:18px/1.5 system-ui,sans-serif}main{min-height:100%;display:grid;place-content:center;gap:16px;padding:24px;text-align:center}h1{margin:0;font-size:22px;letter-spacing:.12em;color:#19e3c9}a{display:inline-block;padding:16px 26px;font-weight:800;letter-spacing:.14em;color:#05070d;background:#53fc18;text-decoration:none}p{margin:0;color:#7d9aa0;font-size:15px}</style></head>
<body><main><h1>KICK CONNECTED</h1><a id="go" href="${esc(intent)}">RETURN TO YAWA ZONE</a><p>If the game does not open by itself, tap the button.</p><p><a style="background:none;color:#6ff7ff;padding:0;font-weight:600;letter-spacing:0" href="${esc(plain)}">Other link</a></p></main>
<script>setTimeout(function(){location.href=document.getElementById('go').href},150)</script></body></html>`;
  return new Response(html, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
}
/** The Capacitor app's web origins; only they get CORS answers (Bearer token, no cookies). */
const APP_ORIGINS = ['https://localhost', 'capacitor://localhost', 'http://localhost'];

// ---------- small helpers ----------

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers } });
}

function redirect(to: string, cookie?: string): Response {
  const h = new Headers({ Location: to, 'Cache-Control': 'no-store' });
  if (cookie) h.append('Set-Cookie', cookie);
  return new Response(null, { status: 302, headers: h });
}

function sessionCookie(sid: string | null): string {
  return sid
    ? `${COOKIE}=${sid}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 86_400}`
    : `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

function readCookie(req: Request): string | null {
  const raw = req.headers.get('cookie') ?? '';
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === COOKIE) return v.join('=') || null;
  }
  return null;
}

/** POSTs must come from our own pages (the session cookie is SameSite=Lax as well). */
function sameOrigin(req: Request, site: string): boolean {
  // a Bearer token is not sent by browsers on their own, so cross-site forgery does not apply
  if (bearer(req) && !readCookie(req)) return true;
  if (req.headers.get('sec-fetch-site') === 'cross-site') return false;
  const origin = req.headers.get('origin');
  return !origin || origin === site || origin === new URL(req.url).origin;
}

async function readJson(req: Request): Promise<unknown> {
  const text = await req.text();
  if (text.length > MAX_BODY) throw new KickError(413, 'body too large');
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    throw new KickError(400, 'bad json');
  }
}

const pad = (n: number): string => String(Math.max(0, Math.floor(n))).padStart(13, '0');
const evPrefix = (uid: number): string => `ev/${uid}/`;

// ---------- sessions and tokens ----------

function bearer(req: Request): string | null {
  const m = /^Bearer ([A-Za-z0-9_-]{20,100})$/.exec(req.headers.get('authorization') ?? '');
  return m ? m[1] : null;
}

async function loadSession(req: Request, d: Deps): Promise<{ st: Streamer; sidHash: string } | null> {
  const sid = bearer(req) ?? readCookie(req);
  if (!sid) return null;
  const sidHash = await sha256Hex(sid);
  const s = await d.kv.get<{ uid: number; at: number }>(`sess/${sidHash}`);
  if (!s || d.now() - s.at > SESSION_DAYS * 86_400_000) return null;
  const st = await d.kv.get<Streamer>(`st/${s.uid}`);
  return st ? { st, sidHash } : null;
}

/** A valid access token for the streamer, refreshing (and saving) it when close to expiry. */
async function accessToken(st: Streamer, d: Deps): Promise<string> {
  const app = d.app!;
  if (st.exp - d.now() > 60_000) {
    const t = await unseal(st.tok, app.clientSecret);
    if (t) return t;
  }
  const refresh = await unseal(st.ref, app.clientSecret);
  if (!refresh) throw new KickError(401, 'reconnect needed');
  const ts = await refreshTokens(d.fetch, app, refresh, d.now());
  st.tok = await seal(ts.access, app.clientSecret);
  if (ts.refresh) st.ref = await seal(ts.refresh, app.clientSecret);
  st.exp = ts.expiresAt;
  await d.kv.set(`st/${st.uid}`, st);
  return ts.access;
}

async function kick<T>(st: Streamer, d: Deps, method: string, path: string, body?: unknown): Promise<T> {
  return kickCall<T>(d.fetch, await accessToken(st, d), method, path, body);
}

// ---------- webhook public key (cached; refetched once on a failed check, for rotation) ----------

let pkCache: { pem: string; key: CryptoKey; at: number } | null = null;

async function publicKey(d: Deps, fresh: boolean): Promise<CryptoKey> {
  if (!fresh && pkCache && d.now() - pkCache.at < 3_600_000) return pkCache.key;
  const pem = await fetchPublicKey(d.fetch);
  pkCache = { pem, key: await importRsaPublicKey(pem), at: d.now() };
  return pkCache.key;
}

/** Tests reset the module cache between cases. */
export function resetCaches(): void {
  pkCache = null;
  boardCache = null;
  seasonCache = null;
}

// ---------- leaderboard ----------

let boardCache: { at: number; week: string; entries: BoardEntry[]; presences: Presence[] } | null = null;

async function loadBoardData(d: Deps, fresh = false): Promise<{ week: string; entries: BoardEntry[]; presences: Presence[] }> {
  const week = weekId(d.now());
  if (!fresh && boardCache && boardCache.week === week && d.now() - boardCache.at < 10_000) return boardCache;
  const [ek, pk] = await Promise.all([d.kv.list(`wk/${week}/`), d.kv.list('pr/')]);
  const entries = (await Promise.all(ek.map((k) => d.kv.get<BoardEntry>(k)))).filter((e): e is BoardEntry => !!e);
  const presences = (await Promise.all(pk.map((k) => d.kv.get<Presence>(k)))).filter((p): p is Presence => !!p);
  boardCache = { at: d.now(), week, entries, presences };
  return boardCache;
}

function rankOf(rows: BoardRow[], uid: number): { rank: number; best: number; of: number } | null {
  const ranked = rows.filter((r) => r.best > 0);
  const r = ranked.find((x) => x.userId === uid);
  return r ? { rank: r.rank, best: r.best, of: ranked.length } : null;
}

// ---------- routes ----------

async function status(d: Deps): Promise<Response> {
  let storage = 'ok';
  try {
    await d.kv.get('health');
  } catch {
    storage = 'error';
  }
  return json(200, { ok: true, configured: !!d.app, storage });
}

async function login(req: Request, d: Deps): Promise<Response> {
  const q = new URL(req.url).searchParams;
  const client = q.get('client') === 'app' ? 'app' : 'web';
  if (!d.app) return client === 'app' ? redirect(`${APP_RETURN}?error=not_configured`) : redirect('/?kick=error&reason=not_configured');
  const streaming = q.get('streaming') === '1';
  const pkg = q.get('pkg') ?? '';
  const state = randomToken(24);
  const verifier = randomToken(48);
  await d.kv.set(`oauth/${state}`, { verifier, at: d.now(), streaming, client, pkg: APP_PACKAGES.includes(pkg) ? pkg : '' });
  return redirect(authorizeUrl(d.app, state, await pkceChallenge(verifier), streaming ? [...KICK_SCOPES, STREAMING_SCOPE, CHANNEL_WRITE_SCOPE] : KICK_SCOPES));
}

async function callback(req: Request, d: Deps): Promise<Response> {
  const q = new URL(req.url).searchParams;
  const state = q.get('state');
  const validState = !!state && /^[A-Za-z0-9_-]{16,64}$/.test(state);
  const pending = validState ? await d.kv.get<{ verifier: string; at: number; streaming?: boolean; client?: string; pkg?: string }>(`oauth/${state}`) : null;
  if (validState) await d.kv.delete(`oauth/${state}`);
  const toApp = pending?.client === 'app';
  const fail = (reason: string): Response => (toApp ? appReturn(`error=${encodeURIComponent(reason)}`, pending?.pkg ?? '') : redirect(`/?kick=error&reason=${encodeURIComponent(reason)}`));
  if (!d.app) return fail('not_configured');
  if (q.get('error')) return fail('denied');
  const code = q.get('code');
  if (!code || !validState) return fail('bad_request');
  if (!pending || d.now() - pending.at > OAUTH_TTL_MS) return fail('expired');

  const app = d.app;
  const ts = await exchangeCode(d.fetch, app, code, pending.verifier, d.now());
  const users = await kickCall<KickUser[]>(d.fetch, ts.access, 'GET', '/users');
  const me = users?.[0];
  if (!me?.user_id) return fail('no_user');
  const channels = await kickCall<KickChannel[]>(d.fetch, ts.access, 'GET', '/channels').catch(() => [] as KickChannel[]);
  const ch = channels?.[0];
  const uid = me.user_id;

  // one set of event subscriptions per channel: drop old ones (a reconnect), then subscribe
  const old = await kickCall<{ id: string }[]>(d.fetch, ts.access, 'GET', `/events/subscriptions?broadcaster_user_id=${uid}`).catch(() => [] as { id: string }[]);
  if (old?.length) {
    const qs = old.map((s) => `id=${encodeURIComponent(s.id)}`).join('&');
    await kickCall(d.fetch, ts.access, 'DELETE', `/events/subscriptions?${qs}`).catch(() => undefined);
  }
  const subs = await kickCall<{ subscription_id?: string; error?: string }[]>(d.fetch, ts.access, 'POST', '/events/subscriptions', {
    broadcaster_user_id: uid,
    method: 'webhook',
    events: KICK_EVENT_TYPES.map((name) => ({ name, version: 1 })),
  });

  const prev = await d.kv.get<Streamer>(`st/${uid}`);
  let overlayKey = prev ? await unseal(prev.overlayKey, app.clientSecret) : null;
  let overlayHash = prev?.overlayHash ?? '';
  if (!overlayKey) {
    overlayKey = randomToken(24);
    overlayHash = await sha256Hex(overlayKey);
  }
  const st: Streamer = {
    uid,
    name: cleanName(me.name),
    slug: typeof ch?.slug === 'string' ? ch.slug.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 25) : '',
    avatar: typeof me.profile_picture === 'string' && me.profile_picture.startsWith('https://') ? me.profile_picture : '',
    tok: await seal(ts.access, app.clientSecret),
    ref: await seal(ts.refresh, app.clientSecret),
    exp: ts.expiresAt,
    subs: (subs ?? []).map((s) => s.subscription_id ?? '').filter(Boolean),
    rewards: prev?.rewards ?? {},
    live: !!ch?.stream?.is_live,
    liveAt: d.now(),
    overlayKey: await seal(overlayKey, app.clientSecret),
    overlayHash,
    rl: {},
    rank: prev?.rank ?? null,
    // Kick reports the granted scopes; when it does not, assume what was asked for
    scopes: ts.scopes.length ? ts.scopes : pending.streaming ? [...KICK_SCOPES, STREAMING_SCOPE, CHANNEL_WRITE_SCOPE] : [...KICK_SCOPES],
    writeDenied: !!pending.streaming && ts.scopes.length > 0 && !ts.scopes.includes(CHANNEL_WRITE_SCOPE),
    at: d.now(),
  };
  await d.kv.set(`st/${uid}`, st);
  await d.kv.set(`ok/${overlayHash}`, { uid });
  const sid = randomToken(32);
  await d.kv.set(`sess/${await sha256Hex(sid)}`, { uid, at: d.now() });
  if (toApp) {
    // the app gets a one-time code in its own address, never the session itself
    const handoff = randomToken(24);
    await d.kv.set(`ho/${await sha256Hex(handoff)}`, { sid, at: d.now() });
    return appReturn(`handoff=${handoff}${pending.streaming ? '&streaming=1' : ''}`, pending.pkg ?? '');
  }
  return redirect(`/?kick=connected${pending.streaming ? '&streaming=1' : ''}`, sessionCookie(sid));
}

async function appSession(req: Request, d: Deps): Promise<Response> {
  const b = (await readJson(req)) as { handoff?: unknown };
  const h = typeof b.handoff === 'string' && /^[A-Za-z0-9_-]{20,64}$/.test(b.handoff) ? b.handoff : null;
  if (!h) return json(400, { error: 'bad handoff' });
  const key = `ho/${await sha256Hex(h)}`;
  const ho = await d.kv.get<{ sid: string; at: number }>(key);
  await d.kv.delete(key);
  if (!ho || d.now() - ho.at > HANDOFF_TTL_MS) return json(401, { error: 'expired' });
  return json(200, { token: ho.sid });
}

/** The stream title and category, as Kick has them now. */
async function channelInfo(d: Deps, st: Streamer): Promise<Response> {
  const ch = await kick<(KickChannel & { stream_title?: string; category?: { id?: number; name?: string } })[]>(st, d, 'GET', '/channels');
  const c = ch?.[0];
  const canWrite = (st.scopes ?? []).includes(CHANNEL_WRITE_SCOPE);
  return json(200, { title: typeof c?.stream_title === 'string' ? c.stream_title : '', category: c?.category?.id ? { id: c.category.id, name: cleanLabel(c.category.name, 60) } : null, canWrite, writeDenied: !canWrite && !!st.writeDenied });
}

/** Sets the stream title (1-140 characters) and category before going live. */
async function setChannel(req: Request, d: Deps, st: Streamer): Promise<Response> {
  if (!(st.scopes ?? []).includes(CHANNEL_WRITE_SCOPE)) return json(403, { error: 'needs_streaming' });
  const b = (await readJson(req)) as { title?: unknown; categoryId?: unknown };
  const patch: Record<string, unknown> = {};
  if (typeof b.title === 'string') {
    const t = b.title.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 140);
    if (!t) return json(400, { error: 'empty title' });
    patch.stream_title = t;
  }
  if (b.categoryId !== undefined) {
    if (typeof b.categoryId !== 'number' || !Number.isInteger(b.categoryId) || b.categoryId < 1) return json(400, { error: 'bad category' });
    patch.category_id = b.categoryId;
  }
  if (!Object.keys(patch).length) return json(400, { error: 'nothing to change' });
  await kick(st, d, 'PATCH', '/channels', patch);
  return json(200, { ok: true });
}

/** Kick's categories matching a name, for the GO LIVE category picker. */
async function categories(req: Request, d: Deps, st: Streamer): Promise<Response> {
  const q = (new URL(req.url).searchParams.get('q') ?? '').trim().slice(0, 40);
  if (q.length < 2) return json(200, { categories: [] });
  type Cat = { id: number; name: string; thumbnail?: string };
  // Categories V2 (Kick deprecated V1); V1's text search stays as the fallback while it exists
  let list: Cat[] = q.length >= 3 ? ((await kick<Cat[]>(st, d, 'GET', `/v2/categories?name=${encodeURIComponent(q)}&limit=8`).catch(() => [])) ?? []) : [];
  if (!list.length) list = (await kick<Cat[]>(st, d, 'GET', `/categories?q=${encodeURIComponent(q)}`).catch(() => [])) ?? [];
  list = list.filter((c) => Number.isInteger(c?.id) && typeof c.name === 'string');
  return json(200, { categories: list.slice(0, 8).map((c) => ({ id: c.id, name: cleanLabel(c.name, 60), thumbnail: typeof c.thumbnail === 'string' && c.thumbnail.startsWith('https://') ? c.thumbnail : '' })) });
}

/** The channel's ingest URL and stream key, read from Kick for this request only. */
async function streamKey(d: Deps, st: Streamer): Promise<Response> {
  if (!(st.scopes ?? []).includes(STREAMING_SCOPE)) return json(403, { error: 'needs_streaming' });
  const now = d.now();
  if (st.rl.streamKey && now - st.rl.streamKey < RL.streamKeyMs) return json(429, { error: 'too soon' });
  st.rl.streamKey = now;
  await d.kv.set(`st/${st.uid}`, st);
  const ch = await kick<KickChannel[]>(st, d, 'GET', '/channels');
  const s = ch?.[0]?.stream;
  if (!isIngestUrl(s?.url) || !isStreamKey(s?.key)) return json(502, { error: 'kick did not return a stream key' });
  return json(200, { url: s!.url, key: s!.key }, { 'Cache-Control': 'no-store, private', Pragma: 'no-cache' });
}

async function overlayUrl(st: Streamer, d: Deps): Promise<string | null> {
  const key = await unseal(st.overlayKey, d.app!.clientSecret);
  return key ? `${d.site}/overlay.html?key=${key}` : null;
}

async function me(req: Request, d: Deps): Promise<Response> {
  const s = d.app ? await loadSession(req, d) : null;
  if (!s) return json(200, { connected: false });
  const { st } = s;
  return json(200, {
    connected: true,
    user: { id: st.uid, name: st.name, slug: st.slug, avatar: st.avatar },
    live: st.live,
    rewardsInstalled: Object.keys(st.rewards).length > 0,
    streaming: (st.scopes ?? []).includes(STREAMING_SCOPE),
    overlayUrl: await overlayUrl(st, d),
    rank: st.rank && st.rank.week === weekId(d.now()) ? st.rank : null,
    // a follow of the studio channel the server has seen (from its follow events)
    followsStudio: !!(await d.kv.get(`fol/${st.uid}`)),
  });
}

async function logout(req: Request, d: Deps): Promise<Response> {
  const s = d.app ? await loadSession(req, d) : null;
  if (s) {
    const { st, sidHash } = s;
    if (st.subs.length) {
      const qs = st.subs.map((id) => `id=${encodeURIComponent(id)}`).join('&');
      await kick(st, d, 'DELETE', `/events/subscriptions?${qs}`).catch(() => undefined);
    }
    for (const k of await d.kv.list(evPrefix(st.uid))) await d.kv.delete(k);
    await Promise.all([d.kv.delete(`sess/${sidHash}`), d.kv.delete(`st/${st.uid}`), d.kv.delete(`ok/${st.overlayHash}`), d.kv.delete(`pr/${st.uid}`), d.kv.delete(`ov/${st.uid}`), d.kv.delete(`sup/${st.uid}`)]);
  }
  return json(200, { connected: false }, { 'Set-Cookie': sessionCookie(null) });
}

async function webhook(req: Request, d: Deps): Promise<Response> {
  const id = req.headers.get('kick-event-message-id') ?? '';
  const ts = req.headers.get('kick-event-message-timestamp') ?? '';
  const sig = req.headers.get('kick-event-signature') ?? '';
  const type = req.headers.get('kick-event-type') ?? '';
  const body = await req.text();
  if (!id || !ts || !sig || !type || body.length > 65_536) return json(400, { error: 'bad request' });
  const at = Date.parse(ts);
  if (!Number.isFinite(at) || Math.abs(d.now() - at) > WEBHOOK_SKEW_MS) return json(400, { error: 'stale' });
  let ok = await verifyKickSignature(await publicKey(d, false), id, ts, body, sig);
  if (!ok && pkCache && d.now() - pkCache.at > 60_000) ok = await verifyKickSignature(await publicKey(d, true), id, ts, body, sig);
  if (!ok) return json(401, { error: 'bad signature' });

  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return json(400, { error: 'bad json' });
  }
  const n = normalizeKickEvent(type, parsed, id.slice(0, 40), at);
  if (!n) return json(200, { ok: true, ignored: 'type' });
  const st = await d.kv.get<Streamer>(`st/${n.broadcasterId}`);
  if (!st) return json(200, { ok: true, ignored: 'not connected' });
  const ev: StreamEvent = n.event;
  // the studio channel's follows: who follows it, so streamers who do get a CREW badge
  if (ev.type === 'follow' && st.slug.toLowerCase() === KICK_STUDIO.slug && ev.user?.id) await d.kv.set(`fol/${ev.user.id}`, { at });
  if (ev.type === 'live') {
    st.live = !!ev.live;
    st.liveAt = d.now();
    await d.kv.set(`st/${st.uid}`, st);
  }
  // only chat that is a command is queued; ordinary chat is dropped here
  if (ev.type === 'chat' && !parseCommand(ev.text)) return json(200, { ok: true, ignored: 'chat' });
  await d.kv.set(`${evPrefix(st.uid)}${pad(at)}-${ev.id}`, ev);
  return json(200, { ok: true });
}

async function events(req: Request, d: Deps, st: Streamer): Promise<Response> {
  const after = new URL(req.url).searchParams.get('after') ?? '';
  const keys = await d.kv.list(evPrefix(st.uid));
  const cutoff = `${evPrefix(st.uid)}${pad(d.now() - EVENT_TTL_MS)}`;
  const stale = keys.filter((k) => k < cutoff);
  await Promise.all(stale.map((k) => d.kv.delete(k)));
  const live = keys.filter((k) => k >= cutoff);
  // the first call only takes the position: an old backlog is never replayed into a new run
  if (!after) return json(200, { events: [], cursor: live[live.length - 1] ?? `${evPrefix(st.uid)}${pad(d.now())}` });
  const next = live.filter((k) => k > after).slice(0, 50);
  const evs = (await Promise.all(next.map((k) => d.kv.get<StreamEvent>(k)))).filter((e): e is StreamEvent => !!e);
  return json(200, { events: evs, cursor: next[next.length - 1] ?? after });
}

async function state(req: Request, d: Deps, st: Streamer): Promise<Response> {
  const s: OverlayState = sanitizeOverlayState(await readJson(req), d.now());
  await d.kv.set(`ov/${st.uid}`, s);
  const now = d.now();
  if (now - st.liveAt > RL.liveCheckMs) {
    const ch = await kick<KickChannel[]>(st, d, 'GET', '/channels').catch(() => null);
    if (ch?.[0]) st.live = !!ch[0].stream?.is_live;
    st.liveAt = now;
    await d.kv.set(`st/${st.uid}`, st);
  }
  const prev = await d.kv.get<Presence>(`pr/${st.uid}`);
  const playing = !!s.run?.playing;
  if (!prev || now - prev.lastSeen >= RL.presenceMs || prev.playing !== playing || prev.live !== st.live) {
    const p: Presence = { userId: st.uid, name: st.name, slug: st.slug, avatar: st.avatar, lastSeen: now, live: st.live, playing, score: s.run?.score ?? 0, tier: s.run?.tier ?? 0, region: s.run?.region ?? '' };
    await d.kv.set(`pr/${st.uid}`, p);
  }
  return json(200, { ok: true, live: st.live });
}

async function run(req: Request, d: Deps, st: Streamer): Promise<Response> {
  const r = validateRun(await readJson(req));
  if ('error' in r) return json(400, { error: r.error });
  const now = d.now();
  if (st.rl.run && now - st.rl.run < RL.runMs) return json(429, { error: 'too soon' });
  st.rl.run = now;
  const week = weekId(now);
  const key = `wk/${week}/${st.uid}`;
  const { entry, improved } = mergeBest(await d.kv.get<BoardEntry>(key), r, { userId: st.uid, name: st.name, slug: st.slug, avatar: st.avatar }, now);
  await d.kv.set(key, entry);
  // the season board keeps each streamer's best run of the whole season (P8 E4)
  const season = seasonAt(now).id;
  if (season > 0) {
    const sk = `ss/${season}/${st.uid}`;
    await d.kv.set(sk, mergeBest(await d.kv.get<BoardEntry>(sk), r, { userId: st.uid, name: st.name, slug: st.slug, avatar: st.avatar }, now).entry);
  }
  const data = await loadBoardData(d, true);
  const rank = rankOf(buildBoard(data.entries, data.presences, now), st.uid);
  st.rank = rank ? { ...rank, week } : null;
  await d.kv.set(`st/${st.uid}`, st);
  return json(200, { best: entry.best, improved, rank: rank?.rank ?? null, of: rank?.of ?? 0, week });
}

/** The game posts only these fixed messages; numbers and labels are checked here. */
function chatText(kind: unknown, data: Record<string, unknown>, st: Streamer, site: string): string | null {
  const num = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 1e9 ? v : null);
  if (kind === 'hello') return `🎮 YAWA ZONE GENESIS Streamer Mode is ON. Chat runs this run: !heal · !swarm · !power · vote with !1 !2 !3 · a game by ${KICK_STUDIO.name}: kick.com/${KICK_STUDIO.slug}`;
  if (kind === 'poll') return `🗳️ CHAT VOTE (30s): ${POLL_OPTIONS.map((o, i) => `!${i + 1} ${o.label}`).join(' · ')}`;
  if (kind === 'vote') {
    const i = num(data.option);
    const votes = num(data.votes);
    if (i === null || i >= POLL_OPTIONS.length || votes === null) return null;
    return `✅ Chat chose ${POLL_OPTIONS[i].label} (${votes} vote${votes === 1 ? '' : 's'})`;
  }
  if (kind === 'run') {
    const score = num(data.score);
    const tier = num(data.tier);
    if (score === null || tier === null) return null;
    const region = cleanLabel(data.region) || 'THE ZONE';
    const rank = num(data.rank);
    const effects = num(data.chatEffects) ?? 0;
    return `🏁 ${st.name} scored ${score.toLocaleString('en-US')} (tier ${tier}, ${region})${effects ? ` with ${effects} chat effect${effects === 1 ? '' : 's'}` : ''}.${rank ? ` Weekly streamer rank #${rank}.` : ''} Play: ${site}`;
  }
  if (kind === 'effect') {
    const e = data.effect;
    if (e !== 'heal' && e !== 'swarm' && e !== 'power') return null;
    return `⚡ ${cleanName(data.by)} triggered ${EFFECT_LABEL[e]}`;
  }
  return null;
}

async function chat(req: Request, d: Deps, st: Streamer): Promise<Response> {
  const b = (await readJson(req)) as Record<string, unknown>;
  const text = chatText(b.kind, (b.data && typeof b.data === 'object' ? b.data : {}) as Record<string, unknown>, st, d.site);
  if (!text) return json(400, { error: 'unknown message' });
  const now = d.now();
  if (st.rl.chat && now - st.rl.chat < RL.chatMs) return json(429, { error: 'too soon' });
  st.rl.chat = now;
  await d.kv.set(`st/${st.uid}`, st);
  await kick(st, d, 'POST', '/chat', { type: 'user', broadcaster_user_id: st.uid, content: text });
  return json(200, { ok: true });
}

async function rewards(req: Request, d: Deps, st: Streamer): Promise<Response> {
  const b = (await readJson(req)) as { action?: unknown };
  const existing = (await kick<{ id: string; title: string }[]>(st, d, 'GET', '/channels/rewards')) ?? [];
  const byTitle = new Map(existing.map((r) => [r.title, r.id]));
  if (b.action === 'install') {
    for (const def of KICK_REWARDS) {
      let id = byTitle.get(def.title);
      if (!id) {
        const made = await kick<{ id: string }>(st, d, 'POST', '/channels/rewards', {
          title: def.title,
          cost: def.cost,
          description: def.description,
          background_color: def.color,
          is_enabled: true,
          is_user_input_required: false,
          should_redemptions_skip_request_queue: false,
        });
        id = made?.id;
      }
      if (id) st.rewards[def.effect] = id;
    }
  } else if (b.action === 'remove') {
    for (const def of KICK_REWARDS) {
      const id = byTitle.get(def.title) ?? st.rewards[def.effect];
      if (id) await kick(st, d, 'DELETE', `/channels/rewards/${encodeURIComponent(id)}`).catch(() => undefined);
    }
    st.rewards = {};
  } else return json(400, { error: 'unknown action' });
  await d.kv.set(`st/${st.uid}`, st);
  return json(200, { installed: Object.keys(st.rewards).length > 0 });
}

async function redemptions(req: Request, d: Deps, st: Streamer): Promise<Response> {
  const b = (await readJson(req)) as { accept?: unknown; reject?: unknown };
  const ids = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(x)).slice(0, 25) : []);
  const accept = ids(b.accept);
  const reject = ids(b.reject);
  if (accept.length) await kick(st, d, 'POST', '/channels/rewards/redemptions/accept', { ids: accept });
  if (reject.length) await kick(st, d, 'POST', '/channels/rewards/redemptions/reject', { ids: reject });
  return json(200, { ok: true });
}

async function overlayReset(d: Deps, st: Streamer): Promise<Response> {
  const key = randomToken(24);
  await d.kv.delete(`ok/${st.overlayHash}`);
  st.overlayHash = await sha256Hex(key);
  st.overlayKey = await seal(key, d.app!.clientSecret);
  await d.kv.set(`ok/${st.overlayHash}`, { uid: st.uid });
  await d.kv.set(`st/${st.uid}`, st);
  return json(200, { overlayUrl: await overlayUrl(st, d) });
}

async function overlayFeed(req: Request, d: Deps): Promise<Response> {
  const key = new URL(req.url).searchParams.get('key') ?? '';
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(key)) return json(404, { error: 'unknown overlay' });
  const link = await d.kv.get<{ uid: number }>(`ok/${await sha256Hex(key)}`);
  const st = link ? await d.kv.get<Streamer>(`st/${link.uid}`) : null;
  if (!st) return json(404, { error: 'unknown overlay' });
  const now = d.now();
  let sup = await d.kv.get<{ at: number; list: { name: string; amount: number }[] }>(`sup/${st.uid}`);
  if (!sup || now - sup.at > RL.supportersMs) {
    const lb = await kick<{ week?: { username?: string; gifted_amount?: number }[] }>(st, d, 'GET', '/kicks/leaderboard?top=5').catch(() => null);
    sup = { at: now, list: lb?.week ? lb.week.slice(0, 5).map((e) => ({ name: cleanName(e.username), amount: typeof e.gifted_amount === 'number' ? e.gifted_amount : 0 })) : sup?.list ?? [] };
    await d.kv.set(`sup/${st.uid}`, sup);
  }
  const feed: OverlayFeed = {
    state: await d.kv.get<OverlayState>(`ov/${st.uid}`),
    streamer: { name: st.name, slug: st.slug, avatar: st.avatar },
    live: st.live,
    rank: st.rank && st.rank.week === weekId(now) ? { rank: st.rank.rank, best: st.rank.best, of: st.rank.of } : null,
    supporters: sup.list,
    site: d.site,
  };
  return json(200, feed);
}

let seasonCache: { at: number; season: number; entries: BoardEntry[] } | null = null;

/** CREW: streamers on a board who follow the studio channel. */
async function withCrew(rows: BoardRow[], d: Deps): Promise<(BoardRow & { crew: boolean })[]> {
  const crew = await Promise.all(rows.map((r) => d.kv.get(`fol/${r.userId}`)));
  return rows.map((r, i) => ({ ...r, crew: !!crew[i] }));
}

async function leaderboard(req: Request, d: Deps): Promise<Response> {
  const scope = new URL(req.url).searchParams.get('scope');
  if (scope === 'season') {
    const info = seasonAt(d.now());
    if (!seasonCache || seasonCache.season !== info.id || d.now() - seasonCache.at > 15_000) {
      const keys = info.id > 0 ? await d.kv.list(`ss/${info.id}/`) : [];
      seasonCache = { at: d.now(), season: info.id, entries: (await Promise.all(keys.map((k) => d.kv.get<BoardEntry>(k)))).filter((e): e is BoardEntry => !!e) };
    }
    const data = await loadBoardData(d);
    const rows = await withCrew(buildBoard(seasonCache.entries, data.presences, d.now()), d);
    return json(200, { week: data.week, season: { id: info.id, endsAt: info.endMs, daysLeft: info.daysLeft }, rows }, { 'Cache-Control': 'public, max-age=10', 'Netlify-CDN-Cache-Control': 'public, s-maxage=15, stale-while-revalidate=30' });
  }
  const liveOnly = scope === 'live';
  const data = await loadBoardData(d);
  const rows = await withCrew(buildBoard(data.entries, data.presences, d.now(), { liveOnly }), d);
  return json(200, { week: data.week, rows }, { 'Cache-Control': 'public, max-age=10', 'Netlify-CDN-Cache-Control': 'public, s-maxage=15, stale-while-revalidate=30' });
}

// ---------- router ----------

type Authed = (req: Request, d: Deps, st: Streamer) => Promise<Response>;

const AUTHED_POST: Record<string, Authed> = {
  '/api/kick/state': state,
  '/api/kick/run': run,
  '/api/kick/chat': chat,
  '/api/kick/rewards': rewards,
  '/api/kick/redemptions': redemptions,
  '/api/kick/overlay/reset': (_req, d, st) => overlayReset(d, st),
  '/api/kick/channel': setChannel,
};

async function route(req: Request, d: Deps): Promise<Response> {
  const path = new URL(req.url).pathname.replace(/\/+$/, '');
  const m = req.method;
  try {
    if (path.startsWith('/api/diag/')) return (await diagRoute(req, path, d.kv, d.now())) ?? json(404, { error: 'not found' });
    if (m === 'GET' && path === '/api/kick/status') return await status(d);
    if (m === 'GET' && path === '/api/leaderboard') return await leaderboard(req, d);
    if (m === 'GET' && path === '/api/kick/login') return await login(req, d);
    if (m === 'GET' && path === '/kick/callback') return await callback(req, d);
    if (m === 'GET' && path === '/api/kick/me') return await me(req, d);
    if (m === 'GET' && path === '/api/kick/overlay') return d.app ? await overlayFeed(req, d) : json(404, { error: 'not configured' });
    if (m === 'POST' && path === '/api/kick/webhook') return await webhook(req, d);
    if (m === 'POST' && path === '/api/kick/logout') {
      if (!sameOrigin(req, d.site)) return json(403, { error: 'forbidden' });
      return await logout(req, d);
    }
    if (m === 'POST' && path === '/api/kick/app/session') return await appSession(req, d);
    const AUTHED_GET: Record<string, Authed> = { '/api/kick/events': events, '/api/kick/stream-key': (_q, dd, st) => streamKey(dd, st), '/api/kick/channel': (_q, dd, st) => channelInfo(dd, st), '/api/kick/categories': categories };
    const authedGet = m === 'GET' ? AUTHED_GET[path] : undefined;
    const authedPost = m === 'POST' ? AUTHED_POST[path] : undefined;
    if (authedGet || authedPost) {
      if (!d.app) return json(503, { error: 'not configured' });
      if (m === 'POST' && !sameOrigin(req, d.site)) return json(403, { error: 'forbidden' });
      const s = await loadSession(req, d);
      if (!s) return json(401, { error: 'not connected' });
      if (authedGet) return await authedGet(req, d, s.st);
      return await authedPost!(req, d, s.st);
    }
    return json(404, { error: 'not found' });
  } catch (err) {
    if (err instanceof KickError) {
      if (path === '/kick/callback') return redirect('/?kick=error&reason=kick');
      const status = err.status === 401 ? 401 : err.status === 429 ? 429 : err.status === 413 || err.status === 400 ? err.status : 502;
      return json(status, { error: status === 401 ? 'reconnect needed' : 'kick request failed' });
    }
    console.error('[kick]', err);
    if (path === '/kick/callback') return redirect('/?kick=error&reason=server');
    return json(500, { error: 'server error' });
  }
}

/**
 * The entry: routes, plus CORS for the Android app's own origin on the API (Bearer token only,
 * no cookies). Browsers on any other origin get no CORS headers, so they cannot read answers.
 */
export async function handle(req: Request, d: Deps): Promise<Response> {
  const origin = req.headers.get('origin');
  const path = new URL(req.url).pathname;
  // /api/diag/report: test builds report a failed wallet sign-in from the game itself
  const cors = !!origin && APP_ORIGINS.includes(origin) && (path.startsWith('/api/kick/') || path === '/api/leaderboard' || path === '/api/diag/report') && path !== '/api/kick/webhook';
  if (req.method === 'OPTIONS') {
    if (!cors) return new Response(null, { status: 403 });
    return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': origin!, 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '600', Vary: 'Origin' } });
  }
  const res = await route(req, d);
  if (!cors) return res;
  const h = new Headers(res.headers);
  h.set('Access-Control-Allow-Origin', origin!);
  h.append('Vary', 'Origin');
  return new Response(res.body, { status: res.status, headers: h });
}
