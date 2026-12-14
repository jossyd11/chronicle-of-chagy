import { describe, expect, it } from 'vitest';
import { RELICS, newEconomy, relicMetadata } from '../src/core/economy';
import { handlePlayer, type PlayerRecord } from '../netlify/lib/player/ledger';
import type { RelicChain, RelicConfig } from '../netlify/lib/player/relics';
import { memoryKV } from '../netlify/lib/store';

const SITE = 'https://yawazoneera.netlify.app';
const ADMIN = 'owner-key-123';

async function sha(s: string) {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** A chain that records what it was asked to do. */
function fakeChain(balance = 1) {
  const minted: { owner: string; name: string; uri: string; collection: string }[] = [];
  let fail = false;
  const make = (): RelicChain => ({
    authority: 'Auth1111111111111111111111111111111111111111',
    balanceSol: async () => balance,
    createCollection: async () => 'Coll1111111111111111111111111111111111111111',
    mint: async (a) => {
      if (fail) throw new Error('rpc down');
      minted.push(a);
      return { asset: `Asset${minted.length}`, signature: `sig${minted.length}` };
    },
  });
  return { make, minted, setFail: (v: boolean) => { fail = v; } };
}

async function setup(opts: { network?: 'devnet' | 'mainnet'; cap?: number } = {}) {
  const kv = memoryKV();
  const chain = fakeChain();
  const relics: RelicConfig = { network: opts.network ?? 'devnet', envSecret: null, chain: () => chain.make(), adminKeyHash: await sha(ADMIN), sealKey: 'seal-secret', dailyCap: opts.cap ?? 200, site: SITE };
  const d = { kv, fetch, now: () => Date.UTC(2026, 11, 20), enabled: true, relics };
  const req = (method: string, path: string, o: { token?: string; body?: unknown } = {}) =>
    handlePlayer(new Request(`${SITE}${path}`, { method, headers: { 'Content-Type': 'application/json', 'x-nf-client-connection-ip': `198.51.100.${Math.floor(Math.random() * 200)}`, ...(o.token ? { 'X-Chagy-Player': o.token } : {}) }, body: o.body !== undefined ? JSON.stringify(o.body) : undefined }), d);
  const player = async (wallet: string | null, stats: Partial<PlayerRecord['s']['stats']> = {}) => {
    const r = await (await req('POST', '/api/player/register', { body: {} })).json();
    const rec = (await kv.get<PlayerRecord>(`p/${r.pid}`))!;
    rec.s = { ...rec.s, stats: { ...rec.s.stats, ...stats } };
    rec.wallet = wallet ? { address: wallet, linkedAt: 0 } : null;
    await kv.set(`p/${r.pid}`, rec);
    return r.token as string;
  };
  return { kv, chain, req, player };
}

const W1 = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';
const W2 = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin';

describe('Relics (on-chain collectibles)', () => {
  it('sets up the devnet authority and the collection only with the owner key, and refuses a stored key on mainnet', async () => {
    const s = await setup();
    expect((await s.req('POST', '/api/relics/admin/setup?key=wrong', { body: {} })).status).toBe(404);
    const key = Array.from({ length: 64 }, (_, i) => i);
    const r = await (await s.req('POST', `/api/relics/admin/setup?key=${ADMIN}`, { body: { secretKey: key, createCollection: true } })).json();
    expect(r.collection).toMatch(/^Coll/);
    // the secret is stored sealed, never in plain
    expect(JSON.stringify([...s.kv.data.values()])).not.toContain('[0,1,2,3,4,5');
    const st = await (await s.req('GET', '/api/relics/status')).json();
    expect(st).toMatchObject({ network: 'devnet', ready: true });
    const main = await setup({ network: 'mainnet' });
    expect((await main.req('POST', `/api/relics/admin/setup?key=${ADMIN}`, { body: { secretKey: key } })).status).toBe(400);
  });

  it('mints only what the server ledger says was earned, to the linked wallet, once per wallet and per player', async () => {
    const s = await setup();
    await s.req('POST', `/api/relics/admin/setup?key=${ADMIN}`, { body: { secretKey: Array.from({ length: 64 }, () => 7), createCollection: true } });
    const none = await s.player(null, { runs: 3 });
    expect((await s.req('POST', '/api/player/relics/mint', { token: none, body: { id: 'first-light' } })).status).toBe(409);
    const t = await s.player(W1, { runs: 1 });
    const list = await (await s.req('GET', '/api/player/relics', { token: t })).json();
    expect(list.relics.find((r: { id: string }) => r.id === 'first-light').earned).toBe(true);
    expect(list.relics.find((r: { id: string }) => r.id === 'contract-breaker').earned).toBe(false);
    expect((await s.req('POST', '/api/player/relics/mint', { token: t, body: { id: 'contract-breaker' } })).status).toBe(403);
    const ok = await (await s.req('POST', '/api/player/relics/mint', { token: t, body: { id: 'first-light' } })).json();
    expect(ok).toMatchObject({ asset: 'Asset1', network: 'devnet' });
    expect(s.chain.minted[0]).toMatchObject({ owner: W1, name: 'FIRST LIGHT', uri: `${SITE}/relics/meta/first-light.json` });
    expect((await s.req('POST', '/api/player/relics/mint', { token: t, body: { id: 'first-light' } })).status).toBe(409);
    // switching wallets does not mint the same Relic twice
    const rec = (await s.kv.list('p/')).map(async (k) => s.kv.get<PlayerRecord>(k));
    for (const p of await Promise.all(rec)) if (p?.wallet?.address === W1) { p.wallet = { address: W2, linkedAt: 0 }; await s.kv.set(`p/${p.pid}`, p); }
    expect((await s.req('POST', '/api/player/relics/mint', { token: t, body: { id: 'first-light' } })).status).toBe(409);
    expect(s.chain.minted).toHaveLength(1);
    const after = await (await s.req('GET', '/api/player/relics', { token: t })).json();
    expect(after.wallet).toBe(W2);
  });

  it('holds the daily cap and survives a failed mint without recording it', async () => {
    const s = await setup({ cap: 1 });
    await s.req('POST', `/api/relics/admin/setup?key=${ADMIN}`, { body: { secretKey: Array.from({ length: 64 }, () => 9), createCollection: true } });
    const a = await s.player(W1, { runs: 1 });
    s.chain.setFail(true);
    expect((await s.req('POST', '/api/player/relics/mint', { token: a, body: { id: 'first-light' } })).status).toBe(502);
    s.chain.setFail(false);
    expect((await s.req('POST', '/api/player/relics/mint', { token: a, body: { id: 'first-light' } })).status).toBe(200);
    const b = await s.player(W2, { runs: 1 });
    expect((await s.req('POST', '/api/player/relics/mint', { token: b, body: { id: 'first-light' } })).status).toBe(429);
  });

  it('describes every Relic with Metaplex metadata on the site', () => {
    for (const r of RELICS) {
      const m = relicMetadata(r, SITE);
      expect(m).toMatchObject({ name: r.name, image: `${SITE}/relics/art/${r.id}.png` });
      expect(r.earned(newEconomy(0))).toBe(false);
    }
  });
});
