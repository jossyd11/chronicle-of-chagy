/**
 * The daily day key and seed (S1-R4, S1-R5). Pure. The day comes from UTC so everyone in the
 * world shares the same 24-hour window; the time comes from the device clock (unverified).
 */

const DAY_MS = 86_400_000;

/** 'YYYY-MM-DD' of the UTC day containing `ms`. */
export function utcDayKey(ms: number): string {
  const d = new Date(Number.isFinite(ms) ? ms : 0);
  return d.toISOString().slice(0, 10);
}

/** Milliseconds until the next UTC midnight after `ms` (1..86 400 000). */
export function msToNextUtcDay(ms: number): number {
  const t = Number.isFinite(ms) ? ms : 0;
  return DAY_MS - (((t % DAY_MS) + DAY_MS) % DAY_MS);
}

/** Whole UTC days between two day keys (b - a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);
}

/** The day key `n` days after `key`. */
export function addDays(key: string, n: number): string {
  return utcDayKey(Date.parse(`${key}T00:00:00Z`) + n * DAY_MS);
}

/** Stable 32-bit string hash: FNV-1a over UTF-16 code units, then the murmur3 finaliser for spread. */
export function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** The major part of a semver string ('1.4.2' gives '1'). */
export function majorVersion(version: string): string {
  const m = /^\s*v?(\d+)/.exec(String(version));
  return m ? String(Number(m[1])) : '0';
}

/** `hash32(dateKey + ':' + major)`: the seed everyone gets for that day and major version. */
export function dailySeed(dateKey: string, gameVersion: string): number {
  return hash32(`${dateKey}:${majorVersion(gameVersion)}`);
}

/**
 * The seed from a RIFT ORACLE draw: the day's 32 VRF bytes (hex) from programs/yawa_rift, kept
 * per major version like `dailySeed`, so a new major version still gets a fresh world.
 */
export function oracleSeed(randomnessHex: string, gameVersion: string): number {
  return hash32(`rift:${randomnessHex.toLowerCase()}:${majorVersion(gameVersion)}`);
}
