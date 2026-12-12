import { beforeEach, describe, expect, it, vi } from 'vitest';
import { newEconomy } from '../src/core/economy';
import { LedgerSync } from '../src/game/economy/ledgerSync';
import { handlePlayer } from '../netlify/lib/player/ledger';
import { memoryKV } from '../netlify/lib/store';

/** The real server handler behind a fake fetch, so the client is tested against what it talks to. */
function wire(switchOn = true) {
  const kv = memoryKV();
  let down = false;
  const d = { kv, fetch, now: () => Date.now(), enabled: true };
  const f = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (down) throw new TypeError('offline');
    if (url.endsWith('/economy-switch.json')) return new Response(JSON.stringify({ v: 1, ledger: { web: switchOn, android: false } }));
    return handlePlayer(new Request(`https://site.test${url.replace(/^https?:\/\/[^/]+/, '')}`, init), d);
  });
  vi.stubGlobal('fetch', f);
  return { kv, setDown: (v: boolean) => { down = v; } };
}

// the little of a browser the client needs: localStorage and window timers
const store = new Map<string, string>();
const localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, String(v)), removeItem: (k: string) => void store.delete(k), clear: () => store.clear() };
(globalThis as unknown as { localStorage: typeof localStorage }).localStorage = localStorage;
(globalThis as unknown as { window: typeof globalThis }).window = globalThis;

beforeEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe('LedgerSync (client)', () => {
  it('stays off when the switch says off for this platform', async () => {
    wire(false);
    expect(await new LedgerSync({ base: '', platform: 'web' }).available()).toBe(false);
  });

  it('registers, imports local progress once, and keeps the identity', async () => {
    wire();
    const l = new LedgerSync({ base: '', platform: 'web' });
    expect(await l.available()).toBe(true);
    const st = await l.start({ ...newEconomy(0), shards: 120 });
    expect(st?.shards).toBe(120);
    expect(l.playerId).toBeTruthy();
    // a second start (next launch) does not import again
    const again = await new LedgerSync({ base: '', platform: 'web' }).start({ ...newEconomy(0), shards: 9999 });
    expect(again?.shards).toBe(120);
  });

  it('queues payments while offline and sends them when the connection returns', async () => {
    const w = wire();
    const l = new LedgerSync({ base: '', platform: 'web' });
    await l.start(newEconomy(0));
    w.setDown(true);
    l.enqueue({ id: 'run-offline1', type: 'run', clientRunId: 'off-000001', at: Date.now(), claim: { score: 2000, kills: 10, seconds: 200, win: false, daily: false, contracts: [], rescues: 0 } });
    expect(await l.flush()).toBeNull();
    expect(l.unsent).toBe(1);
    // the queue survives a restart
    const later = new LedgerSync({ base: '', platform: 'web' });
    expect(later.unsent).toBe(1);
    w.setDown(false);
    const st = await later.flush();
    expect(st?.stats.runs).toBe(1);
    expect(later.unsent).toBe(0);
  });

  it('keeps an unconfirmed ad in the queue without blocking the rest', async () => {
    wire();
    const l = new LedgerSync({ base: '', platform: 'web' });
    await l.start(newEconomy(0));
    l.enqueue({ id: 'ad-chest-xyz123', type: 'ad', kind: 'chest', nonce: 'nonce99999', at: Date.now() });
    l.enqueue({ id: 'run-after001', type: 'run', clientRunId: 'aft-000001', at: Date.now(), claim: { score: 1000, kills: 5, seconds: 120, win: false, daily: false, contracts: [], rescues: 0 } });
    const st = await l.flush();
    expect(st?.stats.runs).toBe(1);
    expect(l.queued).toBe(1);
    expect(l.unsent).toBe(0);
  });

  it('deleting the account forgets it here too', async () => {
    wire();
    const l = new LedgerSync({ base: '', platform: 'web' });
    await l.start(newEconomy(0));
    expect(await l.deleteAccount()).toBe(true);
    expect(l.playerId).toBeNull();
    expect(localStorage.getItem('chagy.player')).toBeNull();
  });
});
