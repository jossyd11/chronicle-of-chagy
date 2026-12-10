import { DEFAULT_BUDGET, RequestBudget, backoffDelay, parseRetryAfter, type BudgetKind } from '../../../src/core/solana/meBudget';
import type { KV } from '../store';

/**
 * A careful client for the Magic Eden API (SOL-R4, SOL-R5, SOL-R6). Everything the game shows from Magic Eden goes
 * through here, on the server, so one cached copy serves every player: cache first, then a request budget,
 * then bounded retries with backoff on 429 and 5xx, then a stale copy rather than an error. The API key is
 * read from the environment by the caller, sent only as a header to Magic Eden, and never returned or logged.
 */

export interface MeConfig {
  /** `https://api-mainnet.magiceden.dev/v2`, or the devnet base. */
  base: string;
  apiKey?: string;
  timeoutMs: number;
  maxAttempts: number;
}

export const DEFAULT_ME_BASE = 'https://api-mainnet.magiceden.dev/v2';

export interface MeDeps {
  kv: KV;
  fetch: typeof fetch;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  random: () => number;
  cfg: MeConfig;
}

export type MeSource = 'cache' | 'live' | 'stale';

export type MeResult =
  | { ok: true; body: unknown; source: MeSource; fetchedAt: number }
  | { ok: false; reason: 'budget' | 'upstream' | 'timeout' };

interface CacheEntry {
  at: number;
  body: unknown;
}

/** One budget per server instance. A cold start resets it, which is why it is also set well under the documented limit. */
const budget = new RequestBudget(DEFAULT_BUDGET);

export function resetMeBudget(): void {
  budget.reset();
}

const inflight = new Map<string, Promise<MeResult>>();

export interface GetOptions {
  /** Cache key (no secrets) and how long a cached answer stays fresh. */
  key: string;
  ttlMs: number;
  kind: BudgetKind;
}

export function meGet(deps: MeDeps, path: string, query: Record<string, string | number>, opt: GetOptions): Promise<MeResult> {
  // identical requests that arrive together share one upstream call
  const existing = inflight.get(opt.key);
  if (existing) return existing;
  const p = run(deps, path, query, opt).finally(() => inflight.delete(opt.key));
  inflight.set(opt.key, p);
  return p;
}

async function run(deps: MeDeps, path: string, query: Record<string, string | number>, opt: GetOptions): Promise<MeResult> {
  const cacheKey = `me:cache:${opt.key}`;
  const cached = await deps.kv.get<CacheEntry>(cacheKey).catch(() => null);
  const t0 = deps.now();
  if (cached && t0 - cached.at < opt.ttlMs) return { ok: true, body: cached.body, source: 'cache', fetchedAt: cached.at };

  const url = new URL(deps.cfg.base.replace(/\/+$/, '') + path);
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, String(v));
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (deps.cfg.apiKey) headers.Authorization = `Bearer ${deps.cfg.apiKey}`;

  let reason: 'budget' | 'upstream' | 'timeout' = 'upstream';
  for (let attempt = 0; attempt < deps.cfg.maxAttempts; attempt++) {
    if (!budget.take(opt.kind, deps.now())) { reason = 'budget'; break; }
    let res: Response;
    try {
      res = await deps.fetch(url, { headers, signal: AbortSignal.timeout(deps.cfg.timeoutMs) });
    } catch (err) {
      reason = err instanceof Error && err.name === 'TimeoutError' ? 'timeout' : 'upstream';
      await deps.sleep(backoffDelay(attempt, deps.random()));
      continue;
    }
    if (res.ok) {
      let body: unknown;
      try {
        body = await res.json();
      } catch {
        reason = 'upstream';
        break;
      }
      const at = deps.now();
      await deps.kv.set(cacheKey, { at, body } satisfies CacheEntry).catch(() => undefined);
      return { ok: true, body, source: 'live', fetchedAt: at };
    }
    reason = 'upstream';
    if (res.status === 429 || res.status >= 500) {
      // honour what the server asked for: Retry-After, or the time its rate-limit window resets
      let wait = parseRetryAfter(res.headers.get('retry-after'), deps.now());
      const reset = Number(res.headers.get('x-ratelimit-reset'));
      if (res.status === 429 && !wait && Number.isFinite(reset) && reset > 0) wait = Math.max(0, reset * 1000 - deps.now());
      await deps.sleep(backoffDelay(attempt, deps.random(), wait));
      continue;
    }
    break; // a 4xx that is not 429 will not get better by asking again
  }
  // the upstream is down, slow or over budget: an old answer beats no answer
  if (cached) return { ok: true, body: cached.body, source: 'stale', fetchedAt: cached.at };
  return { ok: false, reason };
}
