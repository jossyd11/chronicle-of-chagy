import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { handle, resetCaches, type Deps } from '../netlify/lib/handlers';
import { memoryKV } from '../netlify/lib/store';
import { pkceChallenge, seal, unseal } from '../netlify/lib/crypto';
import { KICK_REWARDS } from '../src/core/kick/rewards';

const SITE = 'https://yzg.test';
const APP = { clientId: 'cid', clientSecret: 'secret-123', redirectUri: `${SITE}/kick/callback` };

let keys: CryptoKeyPair;
let pem: string;

beforeAll(async () => {
  keys = (await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const spki = new Uint8Array(await crypto.subtle.exportKey('spki', keys.publicKey));
  pem = `-----BEGIN PUBLIC KEY-----\n${btoa(String.fromCharCode(...spki)).replace(/(.{64})/g, '$1\n')}\n-----END PUBLIC KEY-----`;
});

async function sign(id: string, ts: string, body: string): Promise<string> {
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', keys.privateKey, new TextEncoder().encode(`${id}.${ts}.${body}`)));
  return btoa(String.fromCharCode(...sig));
}

interface Call { method: string; url: string; body: string; auth: string | null }

/** A fake Kick: the OAuth server, the public API and the public key. */
function fakeKick() {
  const calls: Call[] = [];
  let tokenN = 0;
  const patched: unknown[] = [];
  let grant = 'user:read channel:read channel:rewards:read channel:rewards:write chat:write events:subscribe kicks:read';
  const rewards: { id: string; title: string }[] = [{ id: 'own', title: 'Song Request' }];
  const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const body = init?.body ? String(init.body) : '';
    const auth = new Headers(init?.headers).get('authorization');
    calls.push({ method, url, body, auth });
    const j = (data: unknown, status = 200) => new Response(JSON.stringify({ data, message: 'OK' }), { status, headers: { 'Content-Type': 'application/json' } });
    if (url === 'https://id.kick.com/oauth/token') {
      tokenN++;
      return new Response(JSON.stringify({ access_token: `at${tokenN}`, refresh_token: `rt${tokenN}`, expires_in: 3600, token_type: 'Bearer', scope: grant }), { status: 200 });
    }
    const path = url.replace('https://api.kick.com/public/v1', '');
    if (path === '/public-key') return j({ public_key: pem });
    if (path === '/users') return j([{ user_id: 77, name: 'ZoneQueen', profile_picture: 'https://files.kick.com/a.png' }]);
    if (path === '/channels' && method === 'PATCH') {
      patched.push(JSON.parse(body));
      return new Response(null, { status: 204 });
    }
    if (path === '/channels') return j([{ broadcaster_user_id: 77, slug: 'zonequeen', stream_title: 'old title', category: { id: 5, name: 'Just Chatting' }, stream: { is_live: true, viewer_count: 12, ...(grant.includes('streamkey:read') ? { url: 'rtmps://fa723fc1b171.global-contribute.live-video.net:443/app/', key: 'sk_us-west-2_SECRETKEY42' } : {}) } }]);
    if (url.startsWith('https://api.kick.com/public/v2/categories?name=mobile')) return j([{ id: 9, name: 'Mobile Games', thumbnail: 'https://files.kick.com/m.jpg' }, { id: 10, name: 'Action <b>' }]);
    if (url.startsWith('https://api.kick.com/public/v2/categories')) return j([]);
    if (path.startsWith('/categories?q=ch')) return j([{ id: 5, name: 'Just Chatting' }]);
    if (path.startsWith('/categories?q=')) return j([{ id: 9, name: 'Mobile Games', thumbnail: 'https://files.kick.com/m.jpg' }, { id: 10, name: 'Action <b>' }]);
    if (path.startsWith('/events/subscriptions') && method === 'GET') return j([{ id: 'old-sub' }]);
    if (path.startsWith('/events/subscriptions') && method === 'DELETE') return new Response(null, { status: 204 });
    if (path === '/events/subscriptions' && method === 'POST') return j(JSON.parse(body).events.map((e: { name: string }, i: number) => ({ name: e.name, version: 1, subscription_id: `sub${i}` })));
    if (path === '/channels/rewards' && method === 'GET') return j(rewards);
    if (path === '/channels/rewards' && method === 'POST') {
      const r = { id: `rw${rewards.length}`, title: JSON.parse(body).title };
      rewards.push(r);
      return j(r);
    }
    if (path.startsWith('/channels/rewards/') && method === 'DELETE') {
      const id = decodeURIComponent(path.split('/').pop()!);
      const i = rewards.findIndex((r) => r.id === id);
      if (i >= 0) rewards.splice(i, 1);
      return new Response(null, { status: 204 });
    }
    if (path.startsWith('/channels/rewards/redemptions/')) return j([]);
    if (path === '/chat') return j({ is_sent: true, message_id: 'x' });
    if (path.startsWith('/kicks/leaderboard')) return j({ week: [{ username: 'BigGifter', gifted_amount: 900, rank: 1, user_id: 5 }] });
    return new Response('{}', { status: 404 });
  }) as typeof fetch;
  return { f, calls, rewards, patched, setGrant: (g: string) => { grant = g; } };
}

function setup(now = Date.UTC(2026, 11, 2, 12)) {
  const kv = memoryKV();
  const k = fakeKick();
  const clock = { t: now };
  const d: Deps = { kv, fetch: k.f, now: () => clock.t, app: APP, site: SITE };
  const req = (method: string, path: string, opts: { body?: unknown; cookie?: string; headers?: Record<string, string> } = {}) =>
    handle(new Request(`${SITE}${path}`, {
      method,
      headers: { ...(opts.cookie ? { cookie: opts.cookie } : {}), ...(method === 'POST' ? { origin: SITE, 'content-type': 'application/json' } : {}), ...opts.headers },
      body: opts.body === undefined ? undefined : typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body),
    }), d);
  return { kv, k, clock, d, req };
}

/** Runs the whole sign-in and returns the session cookie. */
async function connect(s: ReturnType<typeof setup>, query = ''): Promise<string> {
  const login = await s.req('GET', `/api/kick/login${query}`);
  const loc = new URL(login.headers.get('location')!);
  const state = loc.searchParams.get('state')!;
  const cb = await s.req('GET', `/kick/callback?code=abc&state=${state}`);
  expect(cb.status).toBe(302);
  expect(cb.headers.get('location')).toMatch(/^\/\?kick=connected/);
  return cb.headers.get('set-cookie')!.split(';')[0];
}

async function webhook(s: ReturnType<typeof setup>, type: string, body: unknown, id = `msg${Math.random().toString(36).slice(2)}`, opts: { badSig?: boolean; ts?: string } = {}) {
  const raw = JSON.stringify(body);
  const ts = opts.ts ?? new Date(s.clock.t).toISOString();
  const sig = opts.badSig ? await sign(id, ts, raw + 'x') : await sign(id, ts, raw);
  return s.req('POST', '/api/kick/webhook', { body: raw, headers: { 'kick-event-message-id': id, 'kick-event-message-timestamp': ts, 'kick-event-signature': sig, 'kick-event-type': type, 'kick-event-version': '1', origin: '' } });
}

const B = { user_id: 77, username: 'ZoneQueen' };

describe('Kick Streamer Mode functions', () => {
  beforeEach(() => resetCaches());

  it('reports whether the feature is configured', async () => {
    const s = setup();
    expect(await (await s.req('GET', '/api/kick/status')).json()).toEqual({ ok: true, configured: true, storage: 'ok' });
    s.d.app = null;
    expect(await (await s.req('GET', '/api/kick/status')).json()).toMatchObject({ configured: false });
    expect((await s.req('GET', '/api/kick/login')).headers.get('location')).toBe('/?kick=error&reason=not_configured');
  });

  it('sign-in uses PKCE, a one-time state, encrypted tokens and an HttpOnly cookie', async () => {
    const s = setup();
    const login = await s.req('GET', '/api/kick/login');
    const loc = new URL(login.headers.get('location')!);
    expect(loc.origin + loc.pathname).toBe('https://id.kick.com/oauth/authorize');
    expect(loc.searchParams.get('code_challenge_method')).toBe('S256');
    expect(loc.searchParams.get('redirect_uri')).toBe(APP.redirectUri);
    expect(loc.searchParams.get('scope')).toContain('events:subscribe');
    const state = loc.searchParams.get('state')!;
    const pending = await s.kv.get<{ verifier: string }>(`oauth/${state}`);
    expect(loc.searchParams.get('code_challenge')).toBe(await pkceChallenge(pending!.verifier));

    const cb = await s.req('GET', `/kick/callback?code=abc&state=${state}`);
    expect(cb.headers.get('set-cookie')).toMatch(/^yzg_kick=[\w-]+; Path=\/; HttpOnly; Secure; SameSite=Lax/);
    const tokenCall = s.k.calls.find((c) => c.url.endsWith('/oauth/token'))!;
    expect(new URLSearchParams(tokenCall.body).get('code_verifier')).toBe(pending!.verifier);
    expect(new URLSearchParams(tokenCall.body).get('client_secret')).toBe(APP.clientSecret);
    // the old subscription was removed and every event type subscribed for this channel
    expect(s.k.calls.some((c) => c.method === 'DELETE' && c.url.includes('id=old-sub'))).toBe(true);
    const sub = JSON.parse(s.k.calls.find((c) => c.method === 'POST' && c.url.endsWith('/events/subscriptions'))!.body);
    expect(sub).toMatchObject({ broadcaster_user_id: 77, method: 'webhook' });
    expect(sub.events).toHaveLength(8);
    const st = await s.kv.get<{ tok: string; subs: string[] }>('st/77');
    expect(st!.tok).not.toContain('at1');
    expect(await unseal(st!.tok, APP.clientSecret)).toBe('at1');
    expect(st!.subs).toHaveLength(8);
    // the state is single-use
    expect((await s.req('GET', `/kick/callback?code=abc&state=${state}`)).headers.get('location')).toBe('/?kick=error&reason=expired');
    // no raw session id is stored
    const sid = cb.headers.get('set-cookie')!.split(';')[0].split('=')[1];
    expect([...s.kv.data.keys()].some((k) => k.includes(sid))).toBe(false);
  });

  it('a denied or tampered callback never signs in', async () => {
    const s = setup();
    expect((await s.req('GET', '/kick/callback?error=access_denied')).headers.get('location')).toBe('/?kick=error&reason=denied');
    expect((await s.req('GET', '/kick/callback?code=a&state=' + 'x'.repeat(30))).headers.get('location')).toBe('/?kick=error&reason=expired');
    expect((await s.req('GET', '/kick/callback?code=a&state=../../etc')).headers.get('location')).toBe('/?kick=error&reason=bad_request');
  });

  it('me reports the streamer; without a cookie it says not connected', async () => {
    const s = setup();
    expect(await (await s.req('GET', '/api/kick/me')).json()).toEqual({ connected: false });
    const cookie = await connect(s);
    const me = await (await s.req('GET', '/api/kick/me', { cookie })).json();
    expect(me).toMatchObject({ connected: true, user: { id: 77, name: 'ZoneQueen', slug: 'zonequeen' }, live: true, rewardsInstalled: false });
    expect(me.overlayUrl).toMatch(/^https:\/\/yzg\.test\/overlay\.html\?key=[\w-]{20,}$/);
  });

  it('webhooks: signature checked, stale or forged events refused, commands queued, plain chat dropped', async () => {
    const s = setup();
    const cookie = await connect(s);
    expect((await webhook(s, 'channel.followed', { broadcaster: B, follower: { user_id: 1, username: 'fan' } }, 'm1', { badSig: true })).status).toBe(401);
    expect((await webhook(s, 'channel.followed', { broadcaster: B, follower: { user_id: 1, username: 'fan' } }, 'm2', { ts: new Date(s.clock.t - 11 * 60_000).toISOString() })).status).toBe(400);
    expect((await webhook(s, 'channel.followed', { broadcaster: { user_id: 999 }, follower: { user_id: 1, username: 'x' } })).status).toBe(200);
    expect(await s.kv.list('ev/999/')).toEqual([]);

    // the first poll only takes the position
    const first = await (await s.req('GET', '/api/kick/events', { cookie })).json();
    expect(first.events).toEqual([]);
    s.clock.t += 1000;
    expect((await webhook(s, 'channel.followed', { broadcaster: B, follower: { user_id: 1, username: 'fan' } }, 'f1')).status).toBe(200);
    s.clock.t += 1000;
    await webhook(s, 'chat.message.sent', { broadcaster: B, sender: { user_id: 2, username: 'v' }, content: 'hello streamer' }, 'c1');
    s.clock.t += 1000;
    await webhook(s, 'chat.message.sent', { broadcaster: B, sender: { user_id: 2, username: 'v' }, content: '!swarm' }, 'c2');
    const r = await (await s.req('GET', `/api/kick/events?after=${encodeURIComponent(first.cursor)}`, { cookie })).json();
    expect(r.events.map((e: { id: string }) => e.id)).toEqual(['f1', 'c2']);
    const again = await (await s.req('GET', `/api/kick/events?after=${encodeURIComponent(r.cursor)}`, { cookie })).json();
    expect(again.events).toEqual([]);
    // old events are cleaned up
    s.clock.t += 3 * 60_000;
    await s.req('GET', `/api/kick/events?after=${encodeURIComponent(r.cursor)}`, { cookie });
    expect(await s.kv.list('ev/77/')).toEqual([]);
  });

  it('a live status webhook updates the streamer', async () => {
    const s = setup();
    const cookie = await connect(s);
    await webhook(s, 'livestream.status.updated', { broadcaster: B, is_live: false });
    expect((await (await s.req('GET', '/api/kick/me', { cookie })).json()).live).toBe(false);
  });

  it('streamer routes need the session and a same-origin request', async () => {
    const s = setup();
    expect((await s.req('GET', '/api/kick/events')).status).toBe(401);
    expect((await s.req('POST', '/api/kick/run', { body: {} })).status).toBe(401);
    const cookie = await connect(s);
    expect((await s.req('POST', '/api/kick/run', { body: {}, cookie, headers: { origin: 'https://evil.example' } })).status).toBe(403);
    expect((await s.req('POST', '/api/kick/chat', { body: 'x'.repeat(20_000), cookie })).status).toBe(413);
  });

  it('runs feed the weekly leaderboard, with presence and live state', async () => {
    const s = setup();
    const cookie = await connect(s);
    const run = { score: 4200, tier: 4, region: 'Old Campus', kills: 30, seconds: 300, chatEffects: 3 };
    const res = await (await s.req('POST', '/api/kick/run', { body: run, cookie })).json();
    expect(res).toMatchObject({ best: 4200, improved: true, rank: 1, of: 1, week: '2026-W49' });
    expect((await s.req('POST', '/api/kick/run', { body: run, cookie })).status).toBe(429);
    expect((await s.req('POST', '/api/kick/run', { body: { ...run, seconds: 3 }, cookie })).status).toBe(400);

    await s.req('POST', '/api/kick/state', { body: { chatOn: true, run: { playing: true, score: 99, tier: 1, region: 'CITY', hp: 80, seconds: 20 } }, cookie });
    resetCaches();
    const board = await s.req('GET', '/api/leaderboard');
    expect(board.headers.get('netlify-cdn-cache-control')).toContain('s-maxage');
    const b = await board.json();
    expect(b.week).toBe('2026-W49');
    expect(b.rows[0]).toMatchObject({ rank: 1, name: 'ZoneQueen', best: 4200, active: true, live: true, current: 99 });
    // a week later the board starts empty, and the streamer is still listed while active
    s.clock.t += 7 * 86_400_000;
    resetCaches();
    expect((await (await s.req('GET', '/api/leaderboard')).json()).rows).toEqual([]);
  });

  it('says when Kick refused the title permission, so the game stops asking again', async () => {
    const s = setup();
    await connect(s);
    // GO LIVE asked for channel:write; this Kick app is not allowed it, so Kick grants the rest
    s.k.setGrant('user:read channel:read channel:rewards:read channel:rewards:write chat:write events:subscribe kicks:read streamkey:read');
    const login = await s.req('GET', '/api/kick/login?streaming=1');
    expect(new URL(login.headers.get('location')!).searchParams.get('scope')).toContain('channel:write');
    const st = new URL(login.headers.get('location')!).searchParams.get('state')!;
    const c2 = (await s.req('GET', `/kick/callback?code=x&state=${st}`)).headers.get('set-cookie')!.split(';')[0];
    expect(await (await s.req('GET', '/api/kick/channel', { cookie: c2 })).json()).toMatchObject({ canWrite: false, writeDenied: true });
  });

  it('streamers who follow the studio channel get a CREW badge, seen from the studio\'s own follow events', async () => {
    const s = setup();
    const cookie = await connect(s);
    expect((await (await s.req('GET', '/api/kick/me', { cookie })).json()).followsStudio).toBe(false);
    // the studio channel (pardescosync) is connected to Streamer Mode like any streamer
    await s.kv.set('st/500', { ...(await s.kv.get<Record<string, unknown>>('st/77'))!, uid: 500, slug: 'pardescosync', name: 'PARDESCO SYNC' });
    // a follow of another channel is not a studio follow
    await webhook(s, 'channel.followed', { broadcaster: { user_id: 77 }, follower: { user_id: 9, username: 'fan' } });
    expect(s.kv.data.has('fol/9')).toBe(false);
    expect((await webhook(s, 'channel.followed', { broadcaster: { user_id: 500 }, follower: { user_id: 77, username: 'ZoneQueen' } })).status).toBe(200);
    expect((await (await s.req('GET', '/api/kick/me', { cookie })).json()).followsStudio).toBe(true);
    await s.req('POST', '/api/kick/run', { body: { score: 3000, tier: 3, region: 'City', kills: 10, seconds: 200, chatEffects: 0 }, cookie });
    resetCaches();
    const b = await (await s.req('GET', '/api/leaderboard')).json();
    expect(b.rows[0]).toMatchObject({ userId: 77, crew: true });
  });

  it('the season board keeps each streamer\'s best of the whole season (P8 E4)', async () => {
    const s = setup(Date.UTC(2026, 11, 16, 12));
    const cookie = await connect(s);
    const run = { score: 5100, tier: 5, region: 'City', kills: 30, seconds: 300, chatEffects: 0 };
    await s.req('POST', '/api/kick/run', { body: run, cookie });
    // two weeks later the weekly board is empty, the season board still has the run
    s.clock.t += 14 * 86_400_000;
    resetCaches();
    expect((await (await s.req('GET', '/api/leaderboard')).json()).rows).toEqual([]);
    const season = await (await s.req('GET', '/api/leaderboard?scope=season')).json();
    expect(season.season).toMatchObject({ id: 1 });
    expect(season.rows[0]).toMatchObject({ name: 'ZoneQueen', best: 5100 });
    // before season 1 there is no season board
    const pre = setup(Date.UTC(2026, 11, 2, 12));
    resetCaches();
    const p = await (await pre.req('GET', '/api/leaderboard?scope=season')).json();
    expect(p.season.id).toBe(0);
    expect(p.rows).toEqual([]);
  });

  it('chat posts only the game\'s fixed messages, rate-limited', async () => {
    const s = setup();
    const cookie = await connect(s);
    expect((await s.req('POST', '/api/kick/chat', { body: { kind: 'free', data: { text: 'anything' } }, cookie })).status).toBe(400);
    expect((await s.req('POST', '/api/kick/chat', { body: { kind: 'run', data: { score: 5000, tier: 3, region: 'old campus', rank: 2, chatEffects: 1 } }, cookie })).status).toBe(200);
    const sent = JSON.parse(s.k.calls.filter((c) => c.url.endsWith('/chat')).pop()!.body);
    expect(sent).toEqual({ type: 'user', broadcaster_user_id: 77, content: '🏁 ZoneQueen scored 5,000 (tier 3, OLD CAMPUS) with 1 chat effect. Weekly streamer rank #2. Play: https://yzg.test' });
    expect((await s.req('POST', '/api/kick/chat', { body: { kind: 'hello' }, cookie })).status).toBe(429);
    s.clock.t += 5000;
    expect((await s.req('POST', '/api/kick/chat', { body: { kind: 'vote', data: { option: 1, votes: 7 } }, cookie })).status).toBe(200);
  });

  it('installs the three rewards once (never touching the streamer\'s own) and removes them', async () => {
    const s = setup();
    const cookie = await connect(s);
    expect(await (await s.req('POST', '/api/kick/rewards', { body: { action: 'install' }, cookie })).json()).toEqual({ installed: true });
    await s.req('POST', '/api/kick/rewards', { body: { action: 'install' }, cookie });
    expect(s.k.rewards.map((r) => r.title)).toEqual(['Song Request', ...KICK_REWARDS.map((r) => r.title)]);
    const made = JSON.parse(s.k.calls.find((c) => c.method === 'POST' && c.url.endsWith('/channels/rewards'))!.body);
    expect(made.should_redemptions_skip_request_queue).toBe(false);
    expect(await (await s.req('POST', '/api/kick/rewards', { body: { action: 'remove' }, cookie })).json()).toEqual({ installed: false });
    expect(s.k.rewards.map((r) => r.title)).toEqual(['Song Request']);
  });

  it('accepts and rejects redemptions with clean ids only', async () => {
    const s = setup();
    const cookie = await connect(s);
    await s.req('POST', '/api/kick/redemptions', { body: { accept: ['01KBHE78'], reject: ['bad id!', 'R2'] }, cookie });
    const acc = s.k.calls.find((c) => c.url.endsWith('/redemptions/accept'))!;
    const rej = s.k.calls.find((c) => c.url.endsWith('/redemptions/reject'))!;
    expect(JSON.parse(acc.body)).toEqual({ ids: ['01KBHE78'] });
    expect(JSON.parse(rej.body)).toEqual({ ids: ['R2'] });
  });

  it('refreshes an expiring access token and keeps using the new one', async () => {
    const s = setup();
    const cookie = await connect(s);
    s.clock.t += 3600_000;
    await s.req('POST', '/api/kick/redemptions', { body: { accept: ['A1'] }, cookie });
    const refresh = s.k.calls.filter((c) => c.url.endsWith('/oauth/token')).pop()!;
    expect(new URLSearchParams(refresh.body).get('grant_type')).toBe('refresh_token');
    expect(new URLSearchParams(refresh.body).get('refresh_token')).toBe('rt1');
    expect(s.k.calls.find((c) => c.url.endsWith('/redemptions/accept'))!.auth).toBe('Bearer at2');
  });

  it('the overlay feed works by its private key only, and a reset retires the old link', async () => {
    const s = setup();
    const cookie = await connect(s);
    const me = await (await s.req('GET', '/api/kick/me', { cookie })).json();
    const key = new URL(me.overlayUrl).searchParams.get('key')!;
    await s.req('POST', '/api/kick/state', { body: { chatOn: true, alerts: [{ id: 'a1', kind: 'follow', title: 'NEW FOLLOWER', sub: '@fan', at: 1 }] }, cookie });
    const feed = await (await s.req('GET', `/api/kick/overlay?key=${key}`)).json();
    expect(feed).toMatchObject({ streamer: { name: 'ZoneQueen' }, live: true, supporters: [{ name: 'BigGifter', amount: 900 }], site: SITE });
    expect(feed.state.alerts[0].title).toBe('NEW FOLLOWER');
    expect((await s.req('GET', '/api/kick/overlay?key=' + 'x'.repeat(30))).status).toBe(404);
    const reset = await (await s.req('POST', '/api/kick/overlay/reset', { cookie })).json();
    expect(reset.overlayUrl).not.toBe(me.overlayUrl);
    expect((await s.req('GET', `/api/kick/overlay?key=${key}`)).status).toBe(404);
  });

  it('logout unsubscribes and forgets the streamer\'s tokens and session', async () => {
    const s = setup();
    const cookie = await connect(s);
    const res = await s.req('POST', '/api/kick/logout', { cookie });
    expect(res.headers.get('set-cookie')).toContain('Max-Age=0');
    expect(s.k.calls.some((c) => c.method === 'DELETE' && c.url.includes('id=sub0'))).toBe(true);
    expect(await s.kv.get('st/77')).toBeNull();
    expect([...s.kv.data.keys()].filter((k) => k.startsWith('sess/'))).toEqual([]);
    expect(await (await s.req('GET', '/api/kick/me', { cookie })).json()).toEqual({ connected: false });
  });

  it('sealed tokens round-trip and fail closed with the wrong secret', async () => {
    const sealed = await seal('token', 'a');
    expect(await unseal(sealed, 'a')).toBe('token');
    expect(await unseal(sealed, 'b')).toBeNull();
    expect(await unseal('junk', 'a')).toBeNull();
  });

  it('GO LIVE: the stream key needs the extra scope, comes fresh from Kick and is never stored', async () => {
    const s = setup();
    const cookie = await connect(s);
    expect((await (await s.req('GET', '/api/kick/me', { cookie })).json()).streaming).toBe(false);
    expect((await s.req('GET', '/api/kick/stream-key', { cookie })).status).toBe(403);
    // reconnect with streaming: the authorize URL asks for streamkey:read
    s.k.setGrant('user:read channel:read channel:rewards:read channel:rewards:write chat:write events:subscribe kicks:read streamkey:read');
    const login = await s.req('GET', '/api/kick/login?streaming=1');
    const loc = new URL(login.headers.get('location')!);
    expect(loc.searchParams.get('scope')).toContain('streamkey:read');
    const cb = await s.req('GET', `/kick/callback?code=x&state=${loc.searchParams.get('state')}`);
    expect(cb.headers.get('location')).toBe('/?kick=connected&streaming=1');
    const c2 = cb.headers.get('set-cookie')!.split(';')[0];
    expect((await (await s.req('GET', '/api/kick/me', { cookie: c2 })).json()).streaming).toBe(true);
    const r = await s.req('GET', '/api/kick/stream-key', { cookie: c2 });
    expect(r.headers.get('cache-control')).toContain('no-store');
    expect(await r.json()).toEqual({ url: 'rtmps://fa723fc1b171.global-contribute.live-video.net:443/app/', key: 'sk_us-west-2_SECRETKEY42' });
    expect((await s.req('GET', '/api/kick/stream-key', { cookie: c2 })).status).toBe(429);
    // nothing in storage holds the key
    expect(JSON.stringify([...s.kv.data.values()])).not.toContain('SECRETKEY42');
    // other sites cannot read it (no CORS for them)
    const evil = await s.req('GET', '/api/kick/stream-key', { cookie: c2, headers: { origin: 'https://evil.example' } });
    expect(evil.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('the Android app signs in with a one-time handoff and a Bearer token, with CORS for its origin only', async () => {
    const s = setup();
    s.k.setGrant('user:read channel:read channel:rewards:read channel:rewards:write chat:write events:subscribe kicks:read streamkey:read');
    const login = await s.req('GET', '/api/kick/login?client=app&streaming=1&pkg=app.chronicleofchagy.staging');
    const loginUrl = new URL(login.headers.get('location')!);
    expect(loginUrl.searchParams.get('scope')).toContain('channel:write');
    const state = loginUrl.searchParams.get('state')!;
    const cb = await s.req('GET', `/kick/callback?code=x&state=${state}`);
    expect(cb.headers.get('set-cookie')).toBeNull();
    // a page with an intent link to the exact app build, not a bare redirect Chrome may ignore
    expect(cb.status).toBe(200);
    const page = await cb.text();
    const intent = /href="(intent:\/\/kick\/callback\?[^"]+)"/.exec(page)![1].replace(/&amp;/g, '&');
    expect(intent).toMatch(/^intent:\/\/kick\/callback\?handoff=[\w-]{20,}&streaming=1#Intent;scheme=app\.chronicleofchagy;package=app\.chronicleofchagy\.staging;end$/);
    const handoff = new URL(intent.replace('intent://', 'https://x/')).searchParams.get('handoff')!;
    const app = { origin: 'https://localhost' };
    const pre = await s.req('OPTIONS', '/api/kick/app/session', { headers: { ...app, 'access-control-request-method': 'POST' } });
    expect(pre.status).toBe(204);
    expect(pre.headers.get('access-control-allow-headers')).toContain('Authorization');
    const tok = await s.req('POST', '/api/kick/app/session', { body: { handoff }, headers: app });
    expect(tok.headers.get('access-control-allow-origin')).toBe('https://localhost');
    const { token } = await tok.json();
    expect(token).toMatch(/^[\w-]{30,}$/);
    // single use
    expect((await s.req('POST', '/api/kick/app/session', { body: { handoff }, headers: app })).status).toBe(401);
    const auth = { ...app, authorization: `Bearer ${token}` };
    expect(await (await s.req('GET', '/api/kick/me', { headers: auth })).json()).toMatchObject({ connected: true, streaming: true });
    expect((await s.req('GET', '/api/kick/stream-key', { headers: auth })).status).toBe(200);
    expect((await s.req('POST', '/api/kick/run', { body: { score: 900, tier: 2, region: 'CITY', kills: 3, seconds: 60, chatEffects: 0 }, headers: auth })).status).toBe(200);
    // an expired handoff never signs in
    const l2 = await s.req('GET', '/api/kick/login?client=app&pkg=evil.package');
    const st2 = new URL(l2.headers.get('location')!).searchParams.get('state')!;
    const p2 = await (await s.req('GET', `/kick/callback?code=x&state=${st2}`)).text();
    // an unknown package falls back to the store app
    expect(p2).toContain('package=app.chronicleofchagy;end');
    const h2 = /handoff=([\w-]+)/.exec(p2)![1];
    s.clock.t += 3 * 60_000;
    expect((await s.req('POST', '/api/kick/app/session', { body: { handoff: h2 }, headers: app })).status).toBe(401);
    // the webhook never answers CORS
    expect((await s.req('OPTIONS', '/api/kick/webhook', { headers: app })).status).toBe(403);
  });

  it('GO LIVE sets the stream title and category on Kick (needs the channel:write scope)', async () => {
    const s = setup();
    const cookie = await connect(s);
    expect((await s.req('POST', '/api/kick/channel', { body: { title: 'x' }, cookie })).status).toBe(403);
    s.k.setGrant('user:read channel:read channel:rewards:read channel:rewards:write chat:write events:subscribe kicks:read streamkey:read channel:write');
    const login = await s.req('GET', '/api/kick/login?streaming=1');
    const st = new URL(login.headers.get('location')!).searchParams.get('state')!;
    const c2 = (await s.req('GET', `/kick/callback?code=x&state=${st}`)).headers.get('set-cookie')!.split(';')[0];
    expect(await (await s.req('GET', '/api/kick/channel', { cookie: c2 })).json()).toEqual({ title: 'old title', category: { id: 5, name: 'JUST CHATTING' }, canWrite: true, writeDenied: false });
    const cats = await (await s.req('GET', '/api/kick/categories?q=mobile', { cookie: c2 })).json();
    expect(cats.categories).toEqual([{ id: 9, name: 'MOBILE GAMES', thumbnail: 'https://files.kick.com/m.jpg' }, { id: 10, name: 'ACTION B', thumbnail: '' }]);
    // V2 finds nothing: Kick's V1 text search answers instead
    expect((await (await s.req('GET', '/api/kick/categories?q=ch', { cookie: c2 })).json()).categories).toEqual([{ id: 5, name: 'JUST CHATTING', thumbnail: '' }]);
    expect((await s.req('POST', '/api/kick/channel', { body: { title: '  🎮 YAWA ZONE · chat runs my game  ', categoryId: 9 }, cookie: c2 })).status).toBe(200);
    expect(s.k.patched.pop()).toEqual({ stream_title: '🎮 YAWA ZONE · chat runs my game', category_id: 9 });
    expect((await s.req('POST', '/api/kick/channel', { body: { title: '   ' }, cookie: c2 })).status).toBe(400);
    expect((await s.req('POST', '/api/kick/channel', { body: { categoryId: -2 }, cookie: c2 })).status).toBe(400);
  });
});
