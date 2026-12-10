/**
 * Run fragments, pure: the game gives 1 for a finished run and 2 for a win, at most 6 a day; 6 fragments
 * are one rent-only bubble in the Debt Exchange (docs/TIME_MARKET.md, "Game link").
 *
 * They are counted in the browser, so they are client-trusted. That is fine for devnet cosmetics and
 * not for mainnet. The program limits what a spoofed count can buy to one rent-only bubble a UTC day
 * (`open_fragment_cache`). Fragments never feed back into the game: no score, stat or Time Debt reads them.
 */

export const FRAGMENTS_PER_BUBBLE = 6;
export const FRAGMENT_DAILY_CAP = 6;
/** The most that can be kept, so a stored value cannot grow without end. */
export const FRAGMENT_BALANCE_CAP = 60;

export interface Fragments {
  balance: number;
  /** The UTC date `earnedToday` counts for. */
  day: string;
  earnedToday: number;
}

export const NO_FRAGMENTS: Fragments = { balance: 0, day: '', earnedToday: 0 };

/** The UTC date of a time in ms, as `YYYY-MM-DD`. */
export const fragmentDay = (ms: number): string => new Date(Number.isFinite(ms) ? ms : 0).toISOString().slice(0, 10);

/** What a finished run is worth: 1, or 2 for a win. */
export const worth = (win: boolean): number => (win ? 2 : 1);

/**
 * A run ended. `already` is what this same run gave before (a revived run ends twice): only the
 * difference is added, so a run is never counted twice. The day's cap applies.
 */
export function earn(f: Fragments, win: boolean, day: string, already = 0): { state: Fragments; gained: number } {
  const today = f.day === day ? f : { ...f, day, earnedToday: 0 };
  const gained = Math.max(0, Math.min(worth(win) - already, FRAGMENT_DAILY_CAP - today.earnedToday, FRAGMENT_BALANCE_CAP - today.balance));
  return { state: { balance: today.balance + gained, day, earnedToday: today.earnedToday + gained }, gained };
}

export const canRedeem = (f: Fragments): boolean => f.balance >= FRAGMENTS_PER_BUBBLE;

/** Spend one bubble's worth, or null when there are not enough. */
export function spend(f: Fragments): Fragments | null {
  return canRedeem(f) ? { ...f, balance: f.balance - FRAGMENTS_PER_BUBBLE } : null;
}

const whole = (v: unknown, max: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, Math.floor(v))) : 0);

/** Reads stored fragments defensively: anything malformed is no fragments, and numbers are clamped. */
export function parseFragments(raw: string | null | undefined): Fragments {
  if (!raw) return NO_FRAGMENTS;
  try {
    const j = JSON.parse(raw) as Record<string, unknown>;
    if (!j || typeof j !== 'object') return NO_FRAGMENTS;
    return {
      balance: whole(j.balance, FRAGMENT_BALANCE_CAP),
      day: typeof j.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(j.day) ? j.day : '',
      earnedToday: whole(j.earnedToday, FRAGMENT_DAILY_CAP),
    };
  } catch {
    return NO_FRAGMENTS;
  }
}

export const serializeFragments = (f: Fragments): string => JSON.stringify(f);

/**
 * The end-of-run line about fragments: what this run gave and the total. Plain facts only: it never says a bubble
 * is "ready" or "waiting", so the end screen (which follows a loss as often as a win) makes no offer (TM-R12).
 */
export function endLine(gained: number, f: Fragments, day: string): string {
  const total = `TOTAL ${f.balance}`;
  if (gained > 0) return `+${gained} RUN FRAGMENT${gained === 1 ? '' : 'S'} · ${total}`;
  const earned = f.day === day ? f.earnedToday : 0;
  return earned >= FRAGMENT_DAILY_CAP ? `RUN FRAGMENTS · ${total} · TODAY'S LIMIT REACHED` : `RUN FRAGMENTS · ${total}`;
}

/** The counter in the HUD while a run is on. Empty when there are none, so a new player sees nothing. */
export const hudText = (balance: number): string => (balance > 0 ? String(balance) : '');
