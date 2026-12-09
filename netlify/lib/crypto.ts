/** Web Crypto helpers for the Kick functions (Node 22 and the browser both have them). */

type Bytes = Uint8Array<ArrayBuffer>;

const enc = new TextEncoder();
const dec = new TextDecoder();

export function b64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64(s: string): Bytes {
  const norm = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(norm + '='.repeat((4 - (norm.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** A random URL-safe token with `bytes` bytes of entropy. */
export function randomToken(bytes = 32): string {
  return b64url(crypto.getRandomValues(new Uint8Array(bytes)));
}

export async function sha256(text: string): Promise<Bytes> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(text)));
}

/** Hex SHA-256: session ids are stored only as their hash. */
export async function sha256Hex(text: string): Promise<string> {
  return [...(await sha256(text))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** PKCE S256 code challenge for a verifier. */
export async function pkceChallenge(verifier: string): Promise<string> {
  return b64url(await sha256(verifier));
}

async function aesKey(secret: string): Promise<CryptoKey> {
  const raw = await sha256(`yawa-zone-genesis/kick-tokens/v1:${secret}`);
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

/** Encrypts a token for storage (AES-GCM, key derived from the app's client secret). */
export async function seal(plain: string, secret: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(secret), enc.encode(plain)));
  return `${b64url(iv)}.${b64url(ct)}`;
}

export async function unseal(sealed: string, secret: string): Promise<string | null> {
  const [iv, ct] = sealed.split('.');
  if (!iv || !ct) return null;
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(iv) }, await aesKey(secret), fromB64(ct));
    return dec.decode(pt);
  } catch {
    return null;
  }
}

/** Imports a PEM "PUBLIC KEY" (SPKI) for RSASSA-PKCS1-v1_5 / SHA-256 verification. */
export async function importRsaPublicKey(pem: string): Promise<CryptoKey> {
  const body = pem.replace(/-----(BEGIN|END) PUBLIC KEY-----/g, '').replace(/\s+/g, '');
  return crypto.subtle.importKey('spki', fromB64(body), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
}

/**
 * Kick webhook signature check: the base64 signature over "messageId.timestamp.rawBody"
 * (docs.kick.com/events/webhook-security).
 */
export async function verifyKickSignature(key: CryptoKey, messageId: string, timestamp: string, body: string, signatureB64: string): Promise<boolean> {
  let sig: Bytes;
  try {
    sig = fromB64(signatureB64);
  } catch {
    return false;
  }
  return crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, sig, enc.encode(`${messageId}.${timestamp}.${body}`));
}
