/**
 * Solana wallet proofs for the player ledger (P8 E3): a wallet proves it is the player's by signing
 * a one-time message (Ed25519, as every Solana wallet's signMessage does). No transaction, no fee,
 * nothing on chain. Addresses are base58 public keys.
 */

const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

export function base58Decode(s: string): Uint8Array<ArrayBuffer> | null {
  if (!s || s.length > 64) return null;
  const bytes: number[] = [0];
  for (const ch of s) {
    let carry = ALPHABET.indexOf(ch);
    if (carry < 0) return null;
    for (let i = 0; i < bytes.length; i++) {
      carry += bytes[i] * 58;
      bytes[i] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }
  for (const ch of s) {
    if (ch !== '1') break;
    bytes.push(0);
  }
  return new Uint8Array(bytes.reverse());
}

export function base58Encode(bytes: Uint8Array): string {
  const digits = [0];
  for (const b of bytes) {
    let carry = b;
    for (let i = 0; i < digits.length; i++) {
      carry += digits[i] << 8;
      digits[i] = carry % 58;
      carry = (carry / 58) | 0;
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = (carry / 58) | 0;
    }
  }
  let out = '';
  for (const b of bytes) {
    if (b !== 0) break;
    out += '1';
  }
  for (let i = digits.length - 1; i >= 0; i--) out += ALPHABET[digits[i]];
  return out;
}

/** A Solana address: base58 of exactly 32 bytes. */
export function isSolanaAddress(a: unknown): a is string {
  return typeof a === 'string' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a) && base58Decode(a)?.length === 32;
}

const fromBase64 = (b64: string): Uint8Array<ArrayBuffer> | null => {
  try {
    const s = atob(b64);
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
};

/** Did `address` sign exactly `message`? The signature is base64 (64 bytes). Never throws. */
export async function verifyWalletSignature(address: string, message: string, signatureB64: string): Promise<boolean> {
  return verifyWalletBytes(address, new TextEncoder().encode(message), signatureB64);
}

/** The same over raw bytes (a sign-in message exactly as the wallet signed it). */
export async function verifyWalletBytes(address: string, data: Uint8Array<ArrayBuffer>, signatureB64: string): Promise<boolean> {
  const pub = isSolanaAddress(address) ? base58Decode(address) : null;
  const sig = typeof signatureB64 === 'string' ? fromBase64(signatureB64) : null;
  if (!pub || !sig || sig.length !== 64) return false;
  try {
    const key = await crypto.subtle.importKey('raw', pub, { name: 'Ed25519' }, false, ['verify']);
    return await crypto.subtle.verify({ name: 'Ed25519' }, key, sig, data);
  } catch {
    return false;
  }
}

/** The text a wallet signs. Plain words, so the wallet shows the player what they agree to. */
export function walletMessage(purpose: 'link' | 'restore', sign: string, nonce: string, issuedMs: number, ttlMs: number): string {
  const what = purpose === 'link'
    ? `Link this wallet to the YAWA ZONE player ${sign}, so its progress can be restored on another device.`
    : `Restore the YAWA ZONE progress linked to this wallet on this device.`;
  return `${what}\n\nThis is a signature only: no transaction, no fee.\n\nNonce: ${nonce}\nIssued: ${new Date(issuedMs).toISOString()}\nExpires: ${new Date(issuedMs + ttlMs).toISOString()}`;
}
