import { cleanUtmValue } from '../social/utm';

/**
 * Optional, anonymous usage counts (docs/ANALYTICS.md). Pure, shared by the game and the server so
 * both sides agree on what an event is. Nothing here touches the network or the page.
 *
 * What exists: five events with a few yes/no or enumerated fields each. No scores, names, text the
 * player typed, device details, IP addresses or exact times. A random install id (made only after
 * the player says yes) lets the server count distinct players per day and how many come back.
 */

export const ANALYTICS_KEY = 'chagy.analytics';
export const ANALYTICS_ID_KEY = 'chagy.analytics.id';
export const MAX_BATCH = 8;

export type LenBucket = 'u1' | 'u3' | 'u8' | 'o8';
export type ShareKind = 'card' | 'story';
export type ShareVia = 'share_sheet' | 'copied_link';

export type AnalyticsEvent =
  /** A visit, with where it came from (`direct`, or the link's labels). */
  | { n: 'session'; ref: string }
  /** A friend's shared Daily link was opened. */
  | { n: 'link_open'; ref: string; today: boolean }
  /** A run began. `first`: the first of this visit. `fast`: it began within 60 s of opening the page. */
  | { n: 'run_start'; daily: boolean; first: boolean; fast: boolean }
  /** A run ended. `len`: under 1, 3 or 8 minutes, or over 8. */
  | { n: 'run_end'; daily: boolean; win: boolean; len: LenBucket }
  | { n: 'share'; kind: ShareKind; via: ShareVia };

export const EVENT_NAMES = ['session', 'link_open', 'run_start', 'run_end', 'share'] as const;

/** Where a visit came from: `direct`, or `source|medium|campaign` from the UTM labels, or `dappstore`. */
export const REF_RE = /^(direct|other|[a-z0-9_-]{1,40}(\|[a-z0-9_-]{0,40}){0,2})$/;
export const ID_RE = /^[a-f0-9]{32}$/;

/** The visit's origin from a query string such as `location.search`. Never throws. */
export function refFromSearch(search: unknown): string {
  try {
    if (typeof search !== 'string' || search.length > 2048) return 'direct';
    const q = new URLSearchParams(search);
    const source = cleanUtmValue(q.get('utm_source'));
    if (source) {
      const medium = cleanUtmValue(q.get('utm_medium'));
      const campaign = cleanUtmValue(q.get('utm_campaign'));
      return [source, medium, campaign].join('|').replace(/\|+$/, '');
    }
    return q.get('src') === 'dappstore' ? 'dappstore' : 'direct';
  } catch {
    return 'direct';
  }
}

export function lenBucket(seconds: number): LenBucket {
  const s = Number.isFinite(seconds) ? seconds : 0;
  return s < 60 ? 'u1' : s < 180 ? 'u3' : s < 480 ? 'u8' : 'o8';
}

/** A random install id: 32 lower-case hex characters. `bytes` must be 16 random bytes. */
export function idFromBytes(bytes: Uint8Array): string {
  return Array.from(bytes.subarray(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
}

export type Consent = 'yes' | 'no' | 'unset';

export function parseConsent(v: unknown): Consent {
  return v === '1' ? 'yes' : v === '0' ? 'no' : 'unset';
}

/** True when the browser asks not to be tracked (Do Not Track or Global Privacy Control). Counts then stay off and no notice is shown. */
export function privacySignal(nav: { doNotTrack?: unknown; globalPrivacyControl?: unknown } | undefined): boolean {
  if (!nav) return false;
  return nav.doNotTrack === '1' || nav.doNotTrack === 'yes' || nav.globalPrivacyControl === true;
}

export interface Hosting {
  /** `import.meta.env.MODE` */
  mode: string;
  /** Running inside the Android app. */
  native: boolean;
  /** `HOST.host` */
  host: string;
  /** `PlatformInfo.platform` */
  platform: string;
}

/** The plain web build on our own site. Never the Android app, the Playgama portal build, or a dApp Store web view. */
export function isPlainWeb(h: Hosting): boolean {
  return h.mode !== 'playgama' && h.mode !== 'cards' && !h.mode.startsWith('android') && !h.native && h.host === 'web' && h.platform === 'web';
}

const bool = (v: unknown): v is boolean => typeof v === 'boolean';

function oneEvent(x: unknown): AnalyticsEvent | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  switch (o.n) {
    case 'session':
      return typeof o.ref === 'string' && REF_RE.test(o.ref) ? { n: 'session', ref: o.ref } : null;
    case 'link_open':
      return typeof o.ref === 'string' && REF_RE.test(o.ref) && bool(o.today) ? { n: 'link_open', ref: o.ref, today: o.today } : null;
    case 'run_start':
      return bool(o.daily) && bool(o.first) && bool(o.fast) ? { n: 'run_start', daily: o.daily, first: o.first, fast: o.fast } : null;
    case 'run_end':
      return bool(o.daily) && bool(o.win) && (o.len === 'u1' || o.len === 'u3' || o.len === 'u8' || o.len === 'o8')
        ? { n: 'run_end', daily: o.daily, win: o.win, len: o.len }
        : null;
    case 'share':
      return (o.kind === 'card' || o.kind === 'story') && (o.via === 'share_sheet' || o.via === 'copied_link') ? { n: 'share', kind: o.kind, via: o.via } : null;
    default:
      return null;
  }
}

/**
 * A request body from the game: `{ id, events: [...] }`. Returns the id and only the valid events,
 * each rebuilt from known fields (anything extra is dropped). Null when there is nothing valid. Never throws.
 */
export function sanitizeBatch(json: unknown): { id: string; events: AnalyticsEvent[] } | null {
  if (!json || typeof json !== 'object') return null;
  const o = json as Record<string, unknown>;
  if (typeof o.id !== 'string' || !ID_RE.test(o.id) || !Array.isArray(o.events)) return null;
  const events: AnalyticsEvent[] = [];
  for (const e of o.events.slice(0, MAX_BATCH)) {
    const v = oneEvent(e);
    if (v) events.push(v);
  }
  return events.length ? { id: o.id, events } : null;
}

/** The counter key of an event: its name and its fields in a fixed order, e.g. `run_end:daily=1,len=u3,win=0`. */
export function dimKey(e: AnalyticsEvent): string {
  const { n, ...rest } = e as AnalyticsEvent & Record<string, unknown>;
  const fields = Object.keys(rest).sort().map((k) => `${k}=${typeof rest[k] === 'boolean' ? (rest[k] ? 1 : 0) : String(rest[k])}`);
  return `${n}:${fields.join(',')}`;
}

/** Splits a counter key back into its name and fields. */
export function parseDimKey(key: string): { n: string; f: Record<string, string> } {
  const i = key.indexOf(':');
  const n = i < 0 ? key : key.slice(0, i);
  const f: Record<string, string> = {};
  if (i >= 0) for (const part of key.slice(i + 1).split(',')) {
    const eq = part.indexOf('=');
    if (eq > 0) f[part.slice(0, eq)] = part.slice(eq + 1);
  }
  return { n, f };
}
