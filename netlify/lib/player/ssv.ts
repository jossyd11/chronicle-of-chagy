/**
 * AdMob rewarded-ad server-side verification (SSV): Google calls our callback URL when a player
 * earns a reward, signed with ECDSA P-256 / SHA-256. The content signed is the query string up to
 * (not including) "&signature="; the last two parameters are always `signature` (base64url DER)
 * then `key_id`. Keys come from Google's key server and are rotated, so they are fetched, cached,
 * and fetched again once when a key id is unknown.
 * https://developers.google.com/admob/android/ssv
 */

export const ADMOB_KEYS_URL = 'https://www.gstatic.com/admob/reward/verifier-keys.json';

export interface SsvReward {
  transactionId: string;
  userId: string;
  customData: string;
  adUnit: string;
  timestamp: number;
}

type Fetch = typeof fetch;

let keyCache: { at: number; keys: Map<string, CryptoKey> } | null = null;

/** Tests reset the cached keys. */
export function resetSsvKeys(): void {
  keyCache = null;
}

const b64ToBytes = (b64: string): Uint8Array<ArrayBuffer> => {
  const s = atob(b64.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(b64.length / 4) * 4, '='));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
};

async function loadKeys(f: Fetch, now: number, fresh: boolean): Promise<Map<string, CryptoKey>> {
  if (!fresh && keyCache && now - keyCache.at < 6 * 3_600_000) return keyCache.keys;
  const r = await f(ADMOB_KEYS_URL, { headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error(`AdMob keys ${r.status}`);
  const j = (await r.json()) as { keys?: { keyId?: number | string; base64?: string }[] };
  const keys = new Map<string, CryptoKey>();
  for (const k of j.keys ?? []) {
    if (k.keyId === undefined || typeof k.base64 !== 'string') continue;
    try {
      keys.set(String(k.keyId), await crypto.subtle.importKey('spki', b64ToBytes(k.base64), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']));
    } catch {
      /* a key in another format is skipped */
    }
  }
  if (!keys.size) throw new Error('no AdMob keys');
  keyCache = { at: now, keys };
  return keys;
}

/** A DER ECDSA signature (SEQUENCE of two INTEGERs) as the 64-byte r||s WebCrypto verifies. */
export function derToRaw(der: Uint8Array): Uint8Array<ArrayBuffer> | null {
  if (der.length < 8 || der[0] !== 0x30) return null;
  let p = 2;
  if (der[1] & 0x80) p = 2 + (der[1] & 0x7f);
  const part = (): Uint8Array<ArrayBuffer> | null => {
    if (der[p] !== 0x02) return null;
    const len = der[p + 1];
    let v = der.slice(p + 2, p + 2 + len);
    p += 2 + len;
    while (v.length > 32 && v[0] === 0) v = v.slice(1);
    if (v.length > 32) return null;
    const out = new Uint8Array(32);
    out.set(v, 32 - v.length);
    return out;
  };
  const r = part();
  const s = part();
  if (!r || !s) return null;
  const raw = new Uint8Array(64);
  raw.set(r, 0);
  raw.set(s, 32);
  return raw;
}

/**
 * Verify one callback URL. Returns the reward, or null when the signature does not check out or a
 * required field is missing. Never throws for bad input.
 */
export async function verifySsv(url: string, f: Fetch, now: number): Promise<SsvReward | null> {
  let query: string;
  try {
    query = new URL(url).search.slice(1);
  } catch {
    return null;
  }
  const i = query.indexOf('&signature=');
  if (i < 0) return null;
  const content = query.slice(0, i);
  const rest = new URLSearchParams(query.slice(i + 1));
  const sig = rest.get('signature');
  const keyId = rest.get('key_id');
  if (!sig || !keyId) return null;
  const raw = derToRaw(b64ToBytes(sig));
  if (!raw) return null;
  const data = new TextEncoder().encode(content);
  try {
    let keys = await loadKeys(f, now, false);
    if (!keys.has(keyId)) keys = await loadKeys(f, now, true);
    const key = keys.get(keyId);
    if (!key || !(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, raw, data))) return null;
  } catch {
    return null;
  }
  const q = new URLSearchParams(content);
  const transactionId = q.get('transaction_id') ?? '';
  const userId = q.get('user_id') ?? '';
  if (!/^[A-Za-z0-9]{8,80}$/.test(transactionId) || !userId) return null;
  return { transactionId, userId, customData: q.get('custom_data') ?? '', adUnit: q.get('ad_unit') ?? '', timestamp: Number(q.get('timestamp')) || 0 };
}
