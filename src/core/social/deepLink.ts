import { challengeDateForLink } from './dailyChallenge';
import { decodeShareCode, type ShareCodeV1 } from './shareCode';
import { UTM_PARAMS } from './utm';

/** URL parameter that carries a share code. */
export const SHARE_PARAM = 'c';

export interface DeepLink {
  code: ShareCodeV1;
  /** The day Play starts: the link's day if it is today or yesterday (UTC), otherwise today. */
  playDate: string;
  /** True when the link's day is today. */
  linkIsToday: boolean;
}

/**
 * Reads an incoming link (S1-R14, S1-R15) from a query string such as `location.search`.
 * Returns null for a missing, malformed or tampered code. Never throws.
 */
export function readDeepLink(search: unknown, today: string): DeepLink | null {
  try {
    if (typeof search !== 'string' || search.length > 2048) return null;
    const raw = new URLSearchParams(search).get(SHARE_PARAM);
    const code = decodeShareCode(raw);
    if (!code) return null;
    return { code, playDate: challengeDateForLink(code.d, today), linkIsToday: code.d === today };
  } catch {
    return null;
  }
}

/** The same query string without the share code and the UTM labels (so a reload does not show the banner again). */
export function withoutShareParam(search: string): string {
  const q = new URLSearchParams(search);
  q.delete(SHARE_PARAM);
  for (const k of UTM_PARAMS) q.delete(k);
  const s = q.toString();
  return s ? `?${s}` : '';
}
