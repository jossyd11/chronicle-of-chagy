import { addDays, daysBetween, hash32 } from './dailySeed';
import { maxScore, SCORE_CONFIG } from './score';
import { isDateKey, type FactionId } from './types';

/**
 * Share codes (S1-R13, S1-R15): a compact, versioned code for the `?c=` link parameter.
 *
 * Layout (13 bytes, 18 base64url characters):
 *   0      version (1)
 *   1..2   day number since 2020-01-01 (UTC), big-endian
 *   3..6   score, big-endian
 *   7      allies freed
 *   8      faction (0 Team Squirrel, 1 Team PAKO)
 *   9..12  checksum: hash32 of a salt and bytes 0..8
 *
 * `decodeShareCode` never throws and returns null for anything that is not a valid, untouched
 * code: wrong characters or length, non-canonical base64 (so the spare bits of the last
 * character cannot carry an edit), unknown version, faction or date, out-of-range numbers, or a
 * bad checksum. What it returns is numbers, a checked date and an enum, never text taken from
 * the input, so nothing from a link can reach the page as markup.
 *
 * The checksum catches typos and casual edits. It is not a signature: anyone can make a valid
 * code for any score, which is why the banner says "unverified" (verified scores need S2).
 */

export interface ShareCodeV1 {
  v: 1;
  /** 'YYYY-MM-DD' (UTC) of the challenge. */
  d: string;
  /** Score. */
  s: number;
  /** Allies freed. */
  a: number;
  f: FactionId;
  /** Checksum as carried in the code. */
  c: number;
}

export type ShareInput = Omit<ShareCodeV1, 'v' | 'c'>;

export const SHARE_CODE = {
  version: 1,
  bytes: 13,
  /** Longest input `decodeShareCode` will even look at. */
  maxLength: 64,
  epoch: '2020-01-01',
  /** Last day a code may carry (the uint16 day field reaches 2199; 2100 is plenty). */
  lastDay: '2100-12-31',
  maxAllies: SCORE_CONFIG.caps.alliesFreed,
  salt: 'chagy-share-v1',
} as const;

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const FACTION_BYTE: Record<FactionId, number> = { squirrel: 0, pako: 1 };

function toBase64Url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    const chars = i + 2 < bytes.length ? 4 : i + 1 < bytes.length ? 3 : 2;
    for (let k = 0; k < chars; k++) out += B64[(n >>> (18 - 6 * k)) & 63];
  }
  return out;
}

function fromBase64Url(s: string): Uint8Array | null {
  if (s.length % 4 === 1) return null;
  const out: number[] = [];
  let buf = 0;
  let bits = 0;
  for (let i = 0; i < s.length; i++) {
    const v = B64.indexOf(s[i]);
    if (v < 0) return null;
    buf = (buf << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((buf >>> bits) & 0xff);
    }
  }
  return Uint8Array.from(out);
}

function checksum(bytes: Uint8Array): number {
  let s: string = SHARE_CODE.salt;
  for (let i = 0; i < 9; i++) s += String.fromCharCode(bytes[i]);
  return hash32(s);
}

function inRange(n: unknown, max: number): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= max;
}

/** The code for a result, or null if the result itself is out of range. Never throws. */
export function encodeShareCode(x: ShareInput): string | null {
  if (!x || typeof x !== 'object' || !isDateKey(x.d)) return null;
  const day = daysBetween(SHARE_CODE.epoch, x.d);
  if (!inRange(day, daysBetween(SHARE_CODE.epoch, SHARE_CODE.lastDay))) return null;
  if (!inRange(x.s, maxScore()) || !inRange(x.a, SHARE_CODE.maxAllies)) return null;
  if (x.f !== 'squirrel' && x.f !== 'pako') return null;
  const b = new Uint8Array(SHARE_CODE.bytes);
  b[0] = SHARE_CODE.version;
  b[1] = (day >>> 8) & 0xff; b[2] = day & 0xff;
  b[3] = (x.s >>> 24) & 0xff; b[4] = (x.s >>> 16) & 0xff; b[5] = (x.s >>> 8) & 0xff; b[6] = x.s & 0xff;
  b[7] = x.a;
  b[8] = FACTION_BYTE[x.f];
  const c = checksum(b);
  b[9] = (c >>> 24) & 0xff; b[10] = (c >>> 16) & 0xff; b[11] = (c >>> 8) & 0xff; b[12] = c & 0xff;
  return toBase64Url(b);
}

/** The result in a code, or null if the code is malformed or was changed. Never throws. */
export function decodeShareCode(input: unknown): ShareCodeV1 | null {
  try {
    if (typeof input !== 'string' || input.length === 0 || input.length > SHARE_CODE.maxLength) return null;
    if (!/^[A-Za-z0-9_-]+$/.test(input)) return null;
    const b = fromBase64Url(input);
    if (!b || b.length !== SHARE_CODE.bytes || toBase64Url(b) !== input) return null;
    if (b[0] !== SHARE_CODE.version) return null;
    const c = ((b[9] << 24) | (b[10] << 16) | (b[11] << 8) | b[12]) >>> 0;
    if (c !== checksum(b)) return null;
    const day = (b[1] << 8) | b[2];
    const d = addDays(SHARE_CODE.epoch, day);
    if (daysBetween(d, SHARE_CODE.lastDay) < 0) return null;
    const s = ((b[3] << 24) | (b[4] << 16) | (b[5] << 8) | b[6]) >>> 0;
    if (s > maxScore()) return null;
    const a = b[7];
    if (a > SHARE_CODE.maxAllies) return null;
    const f: FactionId | null = b[8] === 0 ? 'squirrel' : b[8] === 1 ? 'pako' : null;
    if (!f) return null;
    return { v: 1, d, s, a, f, c };
  } catch {
    return null;
  }
}
