/**
 * Keeping inside Magic Eden's limits (SOL-R6): the documented public default is 120 requests a minute per IP
 * (the live API also reported `x-ratelimit-limit: 180` on 2026-12-10; plan for the lower one). Pure: the clock is passed in.
 */

export interface BudgetConfig {
  /** Requests allowed in any one sliding minute, across everything. */
  perMinute: number;
  /** Of those, how many holdings lookups may use (they come from callers, so they must not starve the shared ticker). */
  holdingsShare: number;
}

export const DEFAULT_BUDGET: BudgetConfig = { perMinute: 90, holdingsShare: 0.3 };

export type BudgetKind = 'shared' | 'holdings';

/** A sliding one-minute window of request times, with a separate cap for holdings lookups. */
export class RequestBudget {
  private readonly shared: number[] = [];
  private readonly holdings: number[] = [];

  constructor(private readonly cfg: BudgetConfig = DEFAULT_BUDGET) {}

  private trim(now: number): void {
    for (const a of [this.shared, this.holdings]) while (a.length && now - a[0] >= 60_000) a.shift();
  }

  /** Records a request and returns true if there is room for it; false (and records nothing) if not. */
  take(kind: BudgetKind, now: number): boolean {
    this.trim(now);
    const total = this.shared.length + this.holdings.length;
    if (total >= this.cfg.perMinute) return false;
    if (kind === 'holdings') {
      if (this.holdings.length >= Math.max(1, Math.floor(this.cfg.perMinute * this.cfg.holdingsShare))) return false;
      this.holdings.push(now);
    } else {
      this.shared.push(now);
    }
    return true;
  }

  reset(): void {
    this.shared.length = 0;
    this.holdings.length = 0;
  }

  used(now: number): number {
    this.trim(now);
    return this.shared.length + this.holdings.length;
  }
}

/**
 * Delay before retry number `attempt` (0 for the first retry): exponential from 500 ms with full jitter on
 * the upper half, never below a `Retry-After` the server asked for, never above `capMs`.
 */
export function backoffDelay(attempt: number, random: number, retryAfterMs = 0, capMs = 5000): number {
  const exp = 500 * 2 ** Math.max(0, attempt);
  const jittered = exp * (0.5 + 0.5 * Math.min(1, Math.max(0, random)));
  return Math.min(capMs, Math.max(jittered, retryAfterMs));
}

/** Retry-After as milliseconds: seconds ("3") or an HTTP date; anything else is 0. */
export function parseRetryAfter(value: string | null, now: number): number {
  if (!value) return 0;
  const secs = Number(value);
  if (Number.isFinite(secs) && secs >= 0) return Math.round(secs * 1000);
  const t = Date.parse(value);
  return Number.isFinite(t) ? Math.max(0, t - now) : 0;
}
