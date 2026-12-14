import type { RiftDraw } from '../../core/social';
import { featureOn, parseSolanaSwitch, type SolanaPlatform } from '../../core/solana/solanaSwitch';
import { persist } from '../persist';

/**
 * RIFT ORACLE on the device (docs/proposals/MAGICBLOCK_INTEGRATION.md, M1). When solana-switch.json
 * says `"oracle": true`, the game fetches today's and the next two days' draws from
 * /api/rift/day and keeps them, so the Daily Challenge uses the on-chain world even offline. A
 * day without a draw keeps the classic world. The switch off clears everything: classic worlds.
 */

const CACHE_KEY = 'chagy.rift.v1';
const KEEP_DAYS = 5;
const DAY_MS = 86_400_000;
const HEX64 = /^[0-9a-f]{64}$/;

type Cache = Record<string, RiftDraw>;

function load(): Cache {
  try {
    const raw = persist.getItem(CACHE_KEY);
    const c = raw ? (JSON.parse(raw) as Cache) : {};
    return c && typeof c === 'object' ? c : {};
  } catch {
    return {};
  }
}

function save(c: Cache): void {
  try {
    persist.setItem(CACHE_KEY, JSON.stringify(c));
  } catch {
    /* storage full or blocked: the classic world is used */
  }
}

/** The draw kept for a date, if any. */
export function riftFor(date: string): RiftDraw | undefined {
  const d = load()[date];
  return d && HEX64.test(d.randomness) ? d : undefined;
}

/** A served day, checked before it is kept. */
function parseDay(json: unknown, date: string): RiftDraw | null {
  if (!json || typeof json !== 'object') return null;
  const r = json as Record<string, unknown>;
  if (r.ok !== true || r.status !== 'drawn' || r.date !== date) return null;
  if (typeof r.randomness !== 'string' || !HEX64.test(r.randomness)) return null;
  if (typeof r.account !== 'string' || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(r.account)) return null;
  if (typeof r.explorer !== 'string' || !r.explorer.startsWith('https://explorer.solana.com/address/')) return null;
  return { randomness: r.randomness, account: r.account, explorer: r.explorer };
}

async function getJson(url: string): Promise<unknown> {
  const r = await fetch(url, { signal: AbortSignal.timeout(6000), credentials: 'omit', cache: 'no-cache' });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

/**
 * Reads the switch and fills the cache. Resolves to true when anything changed (the title should
 * refresh). Never throws; unreadable means the switch is off and nothing changes.
 */
export async function refreshRift(opt: { base: string; platform: SolanaPlatform; now?: number }): Promise<boolean> {
  let sw;
  try {
    sw = parseSolanaSwitch(await getJson(`${opt.base}/solana-switch.json`));
  } catch {
    return false; // offline: keep what the device has
  }
  const before = JSON.stringify(load());
  if (!featureOn(sw, 'oracle', opt.platform)) {
    if (before !== '{}') save({});
    return before !== '{}';
  }
  const now = opt.now ?? Date.now();
  const cache = load();
  for (let i = 0; i <= 2; i++) {
    const date = new Date(now + i * DAY_MS).toISOString().slice(0, 10);
    if (riftFor(date)) continue; // a drawn day never changes
    try {
      const d = parseDay(await getJson(`${opt.base}/api/rift/day?date=${date}`), date);
      if (d) cache[date] = d;
    } catch {
      /* not drawn yet or unreachable: try again next launch */
    }
  }
  const oldest = new Date(now - KEEP_DAYS * DAY_MS).toISOString().slice(0, 10);
  for (const k of Object.keys(cache)) if (k < oldest) delete cache[k];
  save(cache);
  return JSON.stringify(cache) !== before;
}
