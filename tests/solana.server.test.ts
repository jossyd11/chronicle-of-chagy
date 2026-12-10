import { beforeEach, describe, expect, it } from 'vitest';
import { memoryKV } from '../netlify/lib/store';
import { resetMeBudget, type MeDeps } from '../netlify/lib/me/client';
import { holdingsFromDas } from '../netlify/lib/me/das';
import { resetSwitchCache, serve, type ServeDeps, type ServeEnv } from '../netlify/lib/me/serve';

const ADDR = '5Zdh21XiGcmzY5pogHMwinieBceAe1Nui43eWxGWz2FF';
const MINT = 'BYYbtbnKWsUn1J1nH9CfpV2uHKwNsq4pTprQXpeBrEjw';
const KEY = 'sk_live_FAKE_KEY_FOR_TESTS_0123456789';

const ACT = [
  { signature: 's1', type: 'buyNow', blockTime: 1000, buyer: ADDR, price: 3, image: 'https://arweave.net/a' },
  { signature: 's2', type: 'bid', blockTime: 1100, buyer: ADDR, price: 2 },
  { signature: 's3', type: 'list', blockTime: 1200, seller: ADDR, price: 4 },
];
const STATS = { symbol: 'okay_bears', floorPrice: 3750000000, listedCount: 505, avgPrice24hr: 5873913342.5, volume7d: 331245987607 };
const TOKENS = [{ mintAddress: MINT, collection: 'okay_bears', name: 'Okay Bear #8209', image: 'https://arweave.net/x', owner: ADDR }];

type Script = (url: URL, n: number) => { status: number; body?: unknown; headers?: Record<string, string> } | 'throw';

function harness(over: { enabled?: boolean; script?: Script; switchJson?: unknown; apiKey?: string; rpcUrl?: string; relicMint?: string } = {}) {
  const calls: { url: string; auth: string | null }[] = [];
  const sleeps: number[] = [];
  let now = 1_000_000;
  const script: Script = over.script ?? ((url) => {
    if (url.pathname.endsWith('/activities')) return { status: 200, body: ACT };
    if (url.pathname.endsWith('/stats')) return { status: 200, body: STATS };
    return { status: 200, body: TOKENS };
  });
  const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input instanceof URL ? input.href : input));
    const headers = (init?.headers ?? {}) as Record<string, string>;
    calls.push({ url: url.href, auth: headers.Authorization ?? null });
    const r = script(url, calls.length);
    if (r === 'throw') throw new Error('network down');
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), { status: r.status, headers: r.headers });
  }) as typeof fetch;
  const me: MeDeps = {
    kv: memoryKV(),
    fetch: fakeFetch,
    now: () => now,
    sleep: async (ms) => { sleeps.push(ms); now += ms; },
    random: () => 0.5,
    cfg: { base: 'https://me.test/v2', apiKey: over.apiKey, timeoutMs: 1000, maxAttempts: 3 },
  };
  const env: ServeEnv = { enabled: over.enabled ?? true, collection: 'okay_bears', relicCollection: 'okay_bears', rpcUrl: over.rpcUrl, relicMint: over.relicMint, site: 'https://yzg.test' };
  const deps: ServeDeps = { me, env, readSwitch: async () => ('switchJson' in over ? over.switchJson : { v: 1, enabled: true, ticker: true, holdings: true }) };
  return { deps, calls, sleeps, advance: (ms: number) => { now += ms; } };
}

const get = (path: string): Request => new Request(`https://yzg.test/api/solana/${path}`);

beforeEach(() => {
  resetMeBudget();
  resetSwitchCache();
});

describe('Legion Wall routes', () => {
  it('activities: normalised, newest first, attributed, no bids', async () => {
    const h = harness();
    const res = await serve('activities', get('activities'), h.deps);
    expect(res.status).toBe(200);
    const j = await res.json();
    expect(j.ok).toBe(true);
    expect(j.items.map((x: { id: string }) => x.id)).toEqual(['s3', 's1']);
    expect(j.attribution).toMatchObject({ name: 'Magic Eden', url: 'https://magiceden.io/marketplace/okay_bears' });
    expect(j.source).toBe('live');
    expect(h.calls).toHaveLength(1);
    expect(h.calls[0].url).toContain('/collections/okay_bears/activities');
    expect(h.calls[0].url).toContain('limit=100');
  });

  it('stats: SOL values and attribution', async () => {
    const j = await (await serve('stats', get('stats'), harness().deps)).json();
    expect(j.stats).toEqual({ floorSol: 3.75, avg24hSol: 5.8739, volume7dSol: 331.246, listed: 505 });
    expect(j.attribution.name).toBe('Magic Eden');
  });

  it('a hundred players cost one upstream request (cache, then a single flight)', async () => {
    const h = harness();
    await Promise.all(Array.from({ length: 100 }, () => serve('activities', get('activities'), h.deps)));
    expect(h.calls).toHaveLength(1);
    for (let i = 0; i < 50; i++) await serve('activities', get('activities'), h.deps);
    expect(h.calls).toHaveLength(1);
    const again = await (await serve('activities', get('activities'), h.deps)).json();
    expect(again.source).toBe('cache');
    h.advance(31_000);
    await serve('activities', get('activities'), h.deps);
    expect(h.calls).toHaveLength(2);
  });
});

describe('retries, budget and stale answers', () => {
  it('backs off on 429 (Retry-After first) and then succeeds', async () => {
    const h = harness({ script: (_url, n) => (n === 1 ? { status: 429, headers: { 'retry-after': '2' } } : n === 2 ? { status: 503 } : { status: 200, body: ACT }) });
    const res = await serve('activities', get('activities'), h.deps);
    expect(res.status).toBe(200);
    expect(h.calls).toHaveLength(3);
    expect(h.sleeps).toHaveLength(2);
    expect(h.sleeps[0]).toBeGreaterThanOrEqual(2000); // Retry-After
    expect(h.sleeps[1]).toBeGreaterThanOrEqual(h.sleeps[0] > 0 ? 500 : 0);
  });

  it('gives up after three tries and says so, without throwing', async () => {
    const h = harness({ script: () => ({ status: 429 }) });
    const res = await serve('activities', get('activities'), h.deps);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false, error: 'unavailable' });
    expect(h.calls).toHaveLength(3);
  });

  it('does not retry a 4xx that is not a 429', async () => {
    const h = harness({ script: () => ({ status: 400 }) });
    await serve('stats', get('stats'), h.deps);
    expect(h.calls).toHaveLength(1);
  });

  it('serves the last good copy when the API fails after the cache expired', async () => {
    let fail = false;
    const h = harness({ script: (url) => (fail ? 'throw' : url.pathname.endsWith('/stats') ? { status: 200, body: STATS } : { status: 200, body: ACT }) });
    await serve('stats', get('stats'), h.deps);
    h.advance(120_000);
    fail = true;
    const j = await (await serve('stats', get('stats'), h.deps)).json();
    expect(j.ok).toBe(true);
    expect(j.source).toBe('stale');
  });

  it('stays inside the request budget under a burst of different wallets (SOL-R6)', async () => {
    const h = harness();
    const wallets = Array.from({ length: 80 }, (_, i) => ADDR.slice(0, 40) + String(1000 + i).replace(/0/g, '1').slice(0, 4));
    const results = await Promise.all(wallets.map((w) => serve('holdings', get(`holdings?wallet=${w}`), h.deps)));
    // holdings may take at most 30% of 90 = 27 upstream requests a minute; the rest are told to wait
    expect(h.calls.length).toBeLessThanOrEqual(27);
    expect(results.filter((r) => r.status === 429).length).toBeGreaterThan(0);
    // the shared ticker still has its budget
    const a = await serve('activities', get('activities'), h.deps);
    expect(a.status).toBe(200);
  });
});

describe('the kill switch and the key', () => {
  it('off by env: no route works and nothing is fetched', async () => {
    const h = harness({ enabled: false });
    for (const r of ['activities', 'stats', 'holdings'] as const) expect((await serve(r, get(`${r}?wallet=${ADDR}`), h.deps)).status).toBe(404);
    expect(h.calls).toHaveLength(0);
  });

  it('off by the site switch, unreadable, or per feature: also nothing is fetched', async () => {
    for (const sw of [{ v: 1, enabled: false, ticker: true, holdings: true }, null, 'garbage', { v: 1, enabled: true, ticker: false, holdings: true }]) {
      resetSwitchCache();
      const h = harness({ switchJson: sw });
      expect((await serve('activities', get('activities'), h.deps)).status).toBe(404);
      expect(h.calls).toHaveLength(0);
    }
    resetSwitchCache();
    const holdingsOff = harness({ switchJson: { v: 1, enabled: true, ticker: true, holdings: false } });
    expect((await serve('holdings', get(`holdings?wallet=${ADDR}`), holdingsOff.deps)).status).toBe(404);
    expect(holdingsOff.calls).toHaveLength(0);
  });

  it('a switch that cannot be read fails closed', async () => {
    const h = harness();
    h.deps.readSwitch = async () => { throw new Error('site down'); };
    expect((await serve('stats', get('stats'), h.deps)).status).toBe(404);
  });

  it('the key goes to Magic Eden as a Bearer header and appears in no response', async () => {
    const h = harness({ apiKey: KEY });
    const bodies: string[] = [];
    for (const r of ['activities', 'stats', 'holdings'] as const) {
      const res = await serve(r, get(`${r}?wallet=${ADDR}`), h.deps);
      bodies.push(await res.text(), [...res.headers.entries()].join(';'));
    }
    expect(h.calls.every((c) => c.auth === `Bearer ${KEY}`)).toBe(true);
    for (const b of bodies) expect(b).not.toContain(KEY);
    expect(harness().calls.length).toBe(0);
  });

  it('without a key no Authorization header is sent', async () => {
    const h = harness();
    await serve('stats', get('stats'), h.deps);
    expect(h.calls[0].auth).toBeNull();
  });
});

describe('holdings (read-only, unverified)', () => {
  it('rejects anything that is not an address before any request', async () => {
    const h = harness();
    for (const w of ['', 'abc', '../../etc/passwd', ADDR + '%00', 'x'.repeat(60)]) {
      const res = await serve('holdings', get(`holdings?wallet=${encodeURIComponent(w)}`), h.deps);
      expect(res.status).toBe(400);
    }
    expect((await serve('holdings', get('holdings'), h.deps)).status).toBe(400);
    expect(h.calls).toHaveLength(0);
  });

  it('returns the relics, says it is not verified, and shortens the wallet', async () => {
    const h = harness();
    const j = await (await serve('holdings', get(`holdings?wallet=${ADDR}`), h.deps)).json();
    expect(j).toMatchObject({ ok: true, verified: false, wallet: '5Zdh…2FF', count: 1 });
    expect(JSON.stringify(j)).not.toContain(ADDR);
    expect(j.relics[0]).toEqual({ mint: MINT, name: 'Okay Bear #8209', image: 'https://arweave.net/x' });
    expect(h.calls[0].url).toContain(`/wallets/${ADDR}/tokens`);
    expect(h.calls[0].url).toContain('collection_symbol=okay_bears');
  });

  it('falls back to the secondary source when Magic Eden is down (SOL-R4)', async () => {
    const h = harness({
      rpcUrl: 'https://rpc.test/secret-path',
      relicMint: MINT,
      script: (url) => (url.hostname === 'rpc.test'
        ? { status: 200, body: { result: { items: [{ id: MINT, grouping: [{ group_key: 'collection', group_value: MINT }], content: { metadata: { name: 'Relic #1' }, links: { image: 'https://arweave.net/r' } } }, { id: ADDR, grouping: [{ group_key: 'collection', group_value: 'other' }] }] } } }
        : { status: 500 }),
    });
    // the fake RPC answers POST on the same fake fetch
    const j = await (await serve('holdings', get(`holdings?wallet=${ADDR}`), h.deps)).json();
    expect(j.ok).toBe(true);
    expect(j.source).toBe('rpc');
    expect(j.relics).toEqual([{ mint: MINT, name: 'Relic #1', image: 'https://arweave.net/r' }]);
    expect(JSON.stringify(j)).not.toContain('secret-path');
  });

  it('no secondary source configured and Magic Eden down: an honest error', async () => {
    const h = harness({ script: () => ({ status: 500 }) });
    const res = await serve('holdings', get(`holdings?wallet=${ADDR}`), h.deps);
    expect(res.status).toBe(502);
  });

  it('DAS helper refuses bad input and survives junk', async () => {
    const f = (async () => new Response('not json', { status: 200 })) as typeof fetch;
    expect(await holdingsFromDas(f, 'https://rpc.test', 'bad', MINT)).toBeNull();
    expect(await holdingsFromDas(f, 'https://rpc.test', ADDR, 'bad')).toBeNull();
    expect(await holdingsFromDas(f, 'https://rpc.test', ADDR, MINT)).toBeNull();
    const down = (async () => { throw new Error('x'); }) as typeof fetch;
    expect(await holdingsFromDas(down, 'https://rpc.test', ADDR, MINT)).toBeNull();
  });
});

describe('http details', () => {
  it('only GET and OPTIONS; CORS is open for these public reads', async () => {
    const h = harness();
    expect((await serve('stats', new Request('https://yzg.test/api/solana/stats', { method: 'POST' }), h.deps)).status).toBe(405);
    const o = await serve('stats', new Request('https://yzg.test/api/solana/stats', { method: 'OPTIONS' }), h.deps);
    expect(o.status).toBe(204);
    expect(o.headers.get('access-control-allow-origin')).toBe('*');
    expect(h.calls).toHaveLength(0);
  });
});
