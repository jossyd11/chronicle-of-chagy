import { beforeEach, describe, expect, it } from 'vitest';
import { ECONOMY, computeRunGrant, newEconomy, type EconomyState } from '../src/core/economy';
import { handlePlayer } from '../netlify/lib/player/ledger';
import { ADMOB_KEYS_URL, derToRaw, resetSsvKeys } from '../netlify/lib/player/ssv';
import { base58Decode, base58Encode, isSolanaAddress } from '../netlify/lib/player/wallet';
import { checkSiws, siwsMessage } from '../src/core/solana/siws';
import { memoryKV } from '../netlify/lib/store';

const SITE = 'https://yawazoneera.netlify.app';
const H = 3_600_000;

/** A P-256 key standing in for Google's, and a signer that writes AdMob's DER signatures. */
async function fakeGoogle() {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const spki = new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey));
  const base64 = btoa(String.fromCharCode(...spki));
  const der = (raw: Uint8Array): Uint8Array => {
    const int = (b: Uint8Array): number[] => {
      let v = [...b];
      while (v.length > 1 && v[0] === 0 && !(v[1] & 0x80)) v = v.slice(1);
      if (v[0] & 0x80) v = [0, ...v];
      return [0x02, v.length, ...v];
    };
    const body = [...int(raw.slice(0, 32)), ...int(raw.slice(32))];
    return new Uint8Array([0x30, body.length, ...body]);
  };
  const b64url = (b: Uint8Array): string => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return {
    keys: { keys: [{ keyId: 4242, base64 }] },
    async callback(params: Record<string, string>, tamper = false): Promise<string> {
      const content = Object.keys(params).sort().map((k) => `${k}=${encodeURIComponent(params[k])}`).join('&');
      const raw = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, new TextEncoder().encode(content)));
      return `${SITE}/api/player/ssv?${tamper ? content.replace('reward_amount=1', 'reward_amount=9') : content}&signature=${b64url(der(raw))}&key_id=4242`;
    },
  };
}

function setup(enabled = true) {
  const kv = memoryKV();
  let t = Date.UTC(2026, 11, 12, 10, 0, 0);
  let google: Awaited<ReturnType<typeof fakeGoogle>> | null = null;
  const f = (async (input: RequestInfo | URL) => {
    if (String(input) === ADMOB_KEYS_URL && google) return new Response(JSON.stringify(google.keys), { status: 200 });
    return new Response('nope', { status: 404 });
  }) as typeof fetch;
  const d = { kv, fetch: f, now: () => t, enabled };
  const req = async (method: string, path: string, opt: { token?: string; body?: unknown; ip?: string; origin?: string; url?: string } = {}) => {
    const headers: Record<string, string> = { 'x-nf-client-connection-ip': opt.ip ?? '203.0.113.7' };
    if (opt.token) headers['X-Chagy-Player'] = opt.token;
    if (opt.body !== undefined) headers['Content-Type'] = 'application/json';
    if (opt.origin) headers.Origin = opt.origin;
    return handlePlayer(new Request(opt.url ?? `${SITE}${path}`, { method, headers, body: opt.body !== undefined ? JSON.stringify(opt.body) : undefined }), d);
  };
  const register = async (ip?: string) => (await (await req('POST', '/api/player/register', { body: {}, ip })).json()) as { pid: string; token: string; state: EconomyState };
  const sync = async (token: string, ops: unknown[]) => (await (await req('POST', '/api/player/sync', { token, body: { ops } })).json()) as { results: { id: string; ok: boolean; pending?: boolean; reason?: string; shards?: number }[]; state: EconomyState };
  const start = async (token: string) => ((await (await req('POST', '/api/player/run/start', { token, body: {} })).json()) as { runToken: string }).runToken;
  return {
    kv, req, register, sync, start,
    advance: (ms: number) => { t += ms; },
    now: () => t,
    useGoogle: async () => { google = await fakeGoogle(); return google; },
  };
}

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function base58(bytes: Uint8Array): string {
  let n = 0n;
  for (const b of bytes) n = n * 256n + BigInt(b);
  let out = '';
  while (n > 0n) { out = B58[Number(n % 58n)] + out; n /= 58n; }
  for (const b of bytes) { if (b !== 0) break; out = '1' + out; }
  return out;
}

/** A Solana wallet: an Ed25519 key, its base58 address, and signMessage. */
async function fakeWallet() {
  const pair = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const address = base58(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)));
  return {
    address,
    sign: async (message: string) => btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, pair.privateKey, new TextEncoder().encode(message))))),
  };
}

const claim = (o: Partial<{ score: number; kills: number; seconds: number; win: boolean; daily: boolean; contracts: string[]; rescues: number }> = {}) => ({ score: 4000, kills: 20, seconds: 300, win: false, daily: false, contracts: [], rescues: 0, ...o });

beforeEach(() => resetSsvKeys());

describe('server ledger (P8 E2)', () => {
  it('registers a silent account and answers with a fresh economy', async () => {
    const s = setup();
    const a = await s.register();
    expect(a.pid).toMatch(/^[A-Za-z0-9_-]{16}$/);
    expect(a.token.length).toBeGreaterThan(40);
    const st = await (await s.req('GET', '/api/player/state', { token: a.token })).json();
    expect(st.state.shards).toBe(0);
    expect((await s.req('GET', '/api/player/state', { token: 'not-a-real-token-123' })).status).toBe(401);
    // only a hash of the token is stored
    expect([...s.kv.data.keys()].some((k) => k.includes(a.token))).toBe(false);
  });

  it('imports earlier progress once, capped, and re-earns titles instead of trusting them', async () => {
    const s = setup();
    const a = await s.register();
    const local = { ...newEconomy(0), shards: 99_999, xp: 50_000, owned: ['echo.default', 'echo.aurora', 'title.captain', 'bogus.item'], stats: { runs: 3, kills: 40, contracts: 1, dailies: 0, rescues: 0 } };
    const r = await (await s.req('POST', '/api/player/import', { token: a.token, body: { state: local } })).json();
    expect(r.imported).toBe(true);
    expect(r.state.shards).toBe(ECONOMY.sync.importShardsMax);
    expect(r.state.xp).toBe(ECONOMY.sync.importXpMax);
    expect(r.state.owned).toContain('echo.aurora');
    expect(r.state.owned).not.toContain('bogus.item');
    const again = await (await s.req('POST', '/api/player/import', { token: a.token, body: { state: { ...local, shards: 5 } } })).json();
    expect(again.imported).toBe(false);
    expect(again.state.shards).toBe(ECONOMY.sync.importShardsMax);
  });

  it('pays a run by the game rules, bounds its length by what the server saw, and pays it once', async () => {
    const s = setup();
    const a = await s.register();
    const tok = await s.start(a.token);
    s.advance(120_000);
    // the client claims 50 minutes; the server saw 2
    const r = await s.sync(a.token, [{ id: 'run-aaaaaa', type: 'run', runToken: tok, clientRunId: 'cr-000001', at: s.now(), claim: claim({ seconds: 3000 }) }]);
    const expected = computeRunGrant(newEconomy(s.now()), { runId: 'x', score: 4000, kills: 20, seconds: 120 + ECONOMY.sync.runSlackSeconds, win: false, daily: false, contracts: [], rescues: 0, now: s.now() });
    expect(r.results[0].ok).toBe(true);
    expect(r.state.shards).toBe(expected.shards);
    // the same operation, and a new operation for the same run, pay nothing more
    const again = await s.sync(a.token, [{ id: 'run-aaaaaa', type: 'run', runToken: tok, clientRunId: 'cr-000001', at: s.now(), claim: claim() }, { id: 'run-bbbbbb', type: 'run', runToken: tok, clientRunId: 'cr-000001', at: s.now(), claim: claim() }]);
    expect(again.state.shards).toBe(expected.shards);
  });

  it('accepts recent offline runs at the offline length limit, refuses old ones, and holds the daily cap', async () => {
    const s = setup();
    const a = await s.register();
    const old = await s.sync(a.token, [{ id: 'run-old000', type: 'run', clientRunId: 'off-old0', at: s.now() - (ECONOMY.sync.offlineMaxAgeHours + 1) * H, claim: claim() }]);
    expect(old.results[0]).toMatchObject({ ok: false, reason: 'too old' });
    const many = Array.from({ length: 12 }, (_, i) => ({ id: `run-off${String(i).padStart(3, '0')}`, type: 'run', clientRunId: `off-${String(i).padStart(4, '0')}`, at: s.now() - H, claim: claim({ score: 900_000, kills: 900, seconds: 99_999 }) }));
    const r = await s.sync(a.token, many);
    expect(r.results.every((x) => x.ok)).toBe(true);
    expect(r.state.shards).toBe(ECONOMY.caps.shardsPerDay);
    expect(r.state.day.shards).toBe(ECONOMY.caps.shardsPerDay);
  });

  it('tops a revived run up by what the extra minutes earned, once', async () => {
    const s = setup();
    const a = await s.register();
    // not the first run ever (that one has a floor that hides the top-up)
    await s.sync(a.token, [{ id: 'run-warm01', type: 'run', clientRunId: 'warm-0001', at: s.now(), claim: claim({ seconds: 60 }) }]);
    const tok = await s.start(a.token);
    s.advance(600_000);
    const first = await s.sync(a.token, [{ id: 'run-rev001', type: 'run', runToken: tok, clientRunId: 'cr-rev001', at: s.now(), claim: claim({ seconds: 300 }) }]);
    s.advance(300_000);
    const second = await s.sync(a.token, [{ id: 'run-rev001-r', type: 'run', runToken: tok, clientRunId: 'cr-rev001', at: s.now(), claim: claim({ seconds: 600, score: 8000, kills: 40 }), revived: true }]);
    expect(second.state.shards).toBeGreaterThan(first.state.shards);
    const third = await s.sync(a.token, [{ id: 'run-rev002-r', type: 'run', runToken: tok, clientRunId: 'cr-rev001', at: s.now(), claim: claim({ seconds: 600, score: 8000, kills: 40 }), revived: true }]);
    expect(third.state.shards).toBe(second.state.shards);
  });

  it('sells cosmetics only for shards the player has, and wears what was bought', async () => {
    const s = setup();
    const a = await s.register();
    const b = await s.register('192.0.2.1');
    const poor = await s.sync(b.token, [{ id: 'buy-echo.aurora', type: 'buy', item: 'echo.aurora' }]);
    expect(poor.results[0]).toMatchObject({ ok: false, reason: 'not enough shards' });
    // once a player has played on the server, earlier progress can no longer be imported
    expect((await (await s.req('POST', '/api/player/import', { token: b.token, body: { state: { ...newEconomy(0), shards: 500 } } })).json()).imported).toBe(false);
    await s.req('POST', '/api/player/import', { token: a.token, body: { state: { ...newEconomy(0), shards: 500 } } });
    const ok = await s.sync(a.token, [{ id: 'buy-echo.aurora2', type: 'buy', item: 'echo.aurora' }]);
    expect(ok.results[0].ok).toBe(true);
    expect(ok.state.shards).toBe(500 - 80);
    expect(ok.state.equipped.echo).toBe('echo.aurora');
    const twice = await s.sync(a.token, [{ id: 'buy-echo.aurora3', type: 'buy', item: 'echo.aurora' }]);
    expect(twice.results[0]).toMatchObject({ ok: false, reason: 'owned' });
    expect(twice.state.shards).toBe(420);
  });

  it('pays a rewarded-ad bonus only after Google confirms the ad, once per confirmation', async () => {
    const s = setup();
    const g = await s.useGoogle();
    const a = await s.register();
    const tok = await s.start(a.token);
    s.advance(300_000);
    const run = await s.sync(a.token, [{ id: 'run-ad0001', type: 'run', runToken: tok, clientRunId: 'cr-ad0001', at: s.now(), claim: claim() }]);
    const adOp = { id: 'ad-double-cr-ad0001', type: 'ad', kind: 'double', nonce: 'nonce123abc', runToken: tok, clientRunId: 'cr-ad0001', at: s.now() };
    const early = await s.sync(a.token, [adOp]);
    expect(early.results[0]).toMatchObject({ ok: false, pending: true });
    expect(early.state.shards).toBe(run.state.shards);
    // a forged callback is refused; Google's real one is recorded, and a retry of it is harmless
    const params = { ad_network: '5450213213286189855', ad_unit: '2039974312', custom_data: 'nonce123abc', reward_amount: '1', reward_item: 'shards', timestamp: String(s.now()), transaction_id: 'abcdef0123456789abcdef', user_id: a.pid };
    expect((await s.req('GET', '', { url: await g.callback(params, true) })).status).toBe(400);
    const good = await g.callback(params);
    expect((await s.req('GET', '', { url: good })).status).toBe(200);
    expect((await s.req('GET', '', { url: good })).status).toBe(200);
    const paid = await s.sync(a.token, [adOp]);
    expect(paid.results[0].ok).toBe(true);
    expect(paid.state.shards).toBe(run.state.shards + Math.min(ECONOMY.ads.doubleMax, run.state.shards));
    // the confirmation is spent: the same nonce under a new operation pays nothing
    const reuse = await s.sync(a.token, [{ ...adOp, id: 'ad-double-again1' }]);
    expect(reuse.results[0].ok).toBe(false);
    expect(reuse.state.shards).toBe(paid.state.shards);
  });

  it('loses nothing when two devices sync at the same moment', async () => {
    const s = setup();
    const a = await s.register();
    const ops = (n: number) => [{ id: `run-par${n}00`, type: 'run', clientRunId: `par-${n}0000`, at: s.now(), claim: claim({ seconds: 120 }) }];
    await Promise.all([s.sync(a.token, ops(1)), s.sync(a.token, ops(2)), s.sync(a.token, ops(3))]);
    const st = await (await s.req('GET', '/api/player/state', { token: a.token })).json();
    expect(st.state.stats.runs).toBe(3);
  });

  it('deletes an account and everything in it', async () => {
    const s = setup();
    const a = await s.register();
    expect((await s.req('POST', '/api/player/delete', { token: a.token, body: {} })).status).toBe(200);
    expect((await s.req('GET', '/api/player/state', { token: a.token })).status).toBe(401);
    expect([...s.kv.data.keys()].filter((k) => k.startsWith('p/') || k.startsWith('t/'))).toEqual([]);
  });

  it('limits new accounts per network, answers the app with CORS, and can be switched off', async () => {
    const s = setup();
    for (let i = 0; i < 20; i++) await s.register('198.51.100.9');
    expect((await s.req('POST', '/api/player/register', { body: {}, ip: '198.51.100.9' })).status).toBe(429);
    expect((await s.req('POST', '/api/player/register', { body: {}, ip: '198.51.100.10' })).status).toBe(200);
    const pre = await s.req('OPTIONS', '/api/player/sync', { origin: 'https://localhost' });
    expect(pre.headers.get('access-control-allow-headers')).toContain('X-Chagy-Player');
    expect((await s.req('GET', '/api/player/status', { origin: 'https://evil.example' })).headers.get('access-control-allow-origin')).toBeNull();
    const off = setup(false);
    expect((await off.req('GET', '/api/player/status')).status).toBe(200);
    expect((await off.req('POST', '/api/player/register', { body: {} })).status).toBe(503);
  });

  it('keeps a season board of anonymous call signs, and takes a deleted player off it', async () => {
    const s = setup();
    // into season 1
    s.advance(Date.parse(`${ECONOMY.season.firstStart}T12:00:00Z`) - s.now());
    const a = await s.register('192.0.2.50');
    const b = await s.register('192.0.2.51');
    const big = (id: string) => [{ id: `run-${id}`, type: 'run', clientRunId: `cr-${id}`, at: s.now(), claim: claim({ score: 60_000, kills: 200, seconds: 1800 }) }];
    await s.sync(a.token, big('aaaa01'));
    await s.sync(b.token, big('bbbb01'));
    await s.sync(b.token, big('bbbb02'));
    const pub = await (await s.req('GET', '/api/player/season')).json();
    expect(pub.season.id).toBe(1);
    expect(pub.rows).toHaveLength(2);
    expect(pub.rows[0].xp).toBeGreaterThan(pub.rows[1].xp);
    // no player id on the public board
    expect(JSON.stringify(pub)).not.toContain(a.pid);
    expect(JSON.stringify(pub)).not.toContain(b.pid);
    const mine = await (await s.req('GET', '/api/player/season', { token: a.token })).json();
    expect(mine.me.rank).toBe(2);
    expect(mine.rows[1].me).toBe(true);
    await s.req('POST', '/api/player/delete', { token: b.token, body: {} });
    const after = await (await s.req('GET', '/api/player/season')).json();
    expect(after.rows).toHaveLength(1);
  });

  it('links a wallet by a signed message, one wallet to one player, and restores progress on a new device with it', async () => {
    const s = setup();
    const w = await fakeWallet();
    expect(isSolanaAddress(w.address)).toBe(true);
    expect(base58Decode(w.address)?.length).toBe(32);
    expect(base58Encode(base58Decode(w.address)!)).toBe(w.address);
    const a = await s.register('192.0.2.60');
    await s.sync(a.token, [{ id: 'run-wal001', type: 'run', clientRunId: 'cr-wal001', at: s.now(), claim: claim() }]);
    const ask = async (token: string, purpose: 'link' | 'restore') => ((await (await s.req('POST', '/api/player/wallet/nonce', { token, body: { purpose } })).json()) as { message: string }).message;
    let msg = await ask(a.token, 'link');
    expect(msg).toContain('no transaction, no fee');
    // a signature over another text, or by another wallet, is refused
    expect((await s.req('POST', '/api/player/wallet/link', { token: a.token, body: { address: w.address, signature: await w.sign(`${msg}x`) } })).status).toBe(400);
    msg = await ask(a.token, 'link');
    const other = await fakeWallet();
    expect((await s.req('POST', '/api/player/wallet/link', { token: a.token, body: { address: w.address, signature: await other.sign(msg) } })).status).toBe(400);
    msg = await ask(a.token, 'link');
    expect((await s.req('POST', '/api/player/wallet/link', { token: a.token, body: { address: w.address, signature: await w.sign(msg) } })).status).toBe(200);
    // a message is used once
    expect((await s.req('POST', '/api/player/wallet/link', { token: a.token, body: { address: w.address, signature: await w.sign(msg) } })).status).toBe(400);
    expect((await (await s.req('GET', '/api/player/state', { token: a.token })).json()).wallet).toBe(w.address);

    // another player cannot link the same wallet; on a new device it restores the first player instead
    const b = await s.register('192.0.2.61');
    const m2 = await ask(b.token, 'link');
    expect((await s.req('POST', '/api/player/wallet/link', { token: b.token, body: { address: w.address, signature: await w.sign(m2) } })).status).toBe(409);
    const m3 = await ask(b.token, 'restore');
    const r = await (await s.req('POST', '/api/player/wallet/restore', { token: b.token, body: { address: w.address, signature: await w.sign(m3) } })).json();
    expect(r).toMatchObject({ restored: true, pid: a.pid });
    expect(r.state.stats.runs).toBe(1);
    // the new device's empty account is gone; its new token reaches the first player
    expect((await s.req('GET', '/api/player/state', { token: b.token })).status).toBe(401);
    expect((await (await s.req('GET', '/api/player/state', { token: r.token })).json()).state.stats.runs).toBe(1);

    // an old message expires
    const m4 = await ask(r.token, 'link');
    s.advance(11 * 60_000);
    expect((await s.req('POST', '/api/player/wallet/link', { token: r.token, body: { address: w.address, signature: await w.sign(m4) } })).status).toBe(400);

    // unlinking frees the wallet; deleting a player frees it too
    expect((await s.req('POST', '/api/player/wallet/unlink', { token: a.token, body: {} })).status).toBe(200);
    expect(s.kv.data.has(`w/${w.address}`)).toBe(false);
    const m5 = await ask(a.token, 'link');
    await s.req('POST', '/api/player/wallet/link', { token: a.token, body: { address: w.address, signature: await w.sign(m5) } });
    expect(s.kv.data.get(`w/${w.address}`)).toBe(a.pid);
    await s.req('POST', '/api/player/delete', { token: a.token, body: {} });
    expect(s.kv.data.has(`w/${w.address}`)).toBe(false);
  });

  it('links with Sign In With Solana: the wallet-built message must name our domain, the wallet and our nonce', async () => {
    const s = setup();
    const w = await fakeWallet();
    const a = await s.register('192.0.2.70');
    const ask = async () => (await (await s.req('POST', '/api/player/wallet/nonce', { token: a.token, body: { purpose: 'link' } })).json()) as { siws: Parameters<typeof siwsMessage>[0] };
    const b64 = (t: string) => btoa(String.fromCharCode(...new TextEncoder().encode(t)));
    const send = async (text: string) => s.req('POST', '/api/player/wallet/link', { token: a.token, body: { address: w.address, signature: await w.sign(text), signedMessage: b64(text) } });
    let { siws } = await ask();
    expect(siws.domain).toBe('yawazoneera.netlify.app');
    expect(siws.nonce).toMatch(/^[a-z0-9]{8,}$/);
    // another site's sign-in is refused
    expect((await send(siwsMessage({ ...siws, domain: 'evil.example' }, w.address))).status).toBe(400);
    ({ siws } = await ask());
    expect((await send(siwsMessage({ ...siws, nonce: 'abcdefgh1234' }, w.address))).status).toBe(400);
    ({ siws } = await ask());
    expect((await send(siwsMessage(siws, w.address))).status).toBe(200);
    expect((await (await s.req('GET', '/api/player/state', { token: a.token })).json()).wallet).toBe(w.address);
    // the checks themselves
    expect(checkSiws(siwsMessage(siws, w.address), siws, w.address, Date.parse(siws.issuedAt))).toBeNull();
    expect(checkSiws(siwsMessage(siws, w.address), siws, w.address, Date.parse(siws.expirationTime) + 1)).toBe('expired');
    expect(checkSiws(siwsMessage(siws, 'OtherAddr'), siws, w.address, 0)).toBe('wrong address');
  });

  it('converts DER signatures to the raw form and rejects junk', () => {
    expect(derToRaw(new Uint8Array([1, 2, 3]))).toBeNull();
    const der = new Uint8Array([0x30, 0x08, 0x02, 0x02, 0x00, 0x81, 0x02, 0x02, 0x01, 0x02]);
    const raw = derToRaw(der)!;
    expect(raw.length).toBe(64);
    expect(raw[31]).toBe(0x81);
    expect(raw[62]).toBe(0x01);
    expect(raw[63]).toBe(0x02);
  });
});
