/**
 * Thin client for the Kick OAuth server (id.kick.com) and the public API (api.kick.com), as
 * documented at docs.kick.com. Every call takes the fetch to use, so tests can fake Kick.
 */

export const KICK_ID = 'https://id.kick.com';
export const KICK_API = 'https://api.kick.com/public/v1';
/** Newer endpoints live under /public/v2: pass their path as '/v2/…'. */
const KICK_API_ROOT = 'https://api.kick.com/public';

export const KICK_SCOPES = ['user:read', 'channel:read', 'channel:rewards:read', 'channel:rewards:write', 'chat:write', 'events:subscribe', 'kicks:read'];
/**
 * Asked for only when the streamer turns on GO LIVE (one-click OBS setup, the Android
 * streamer): lets the game read the channel's RTMPS URL and stream key so nobody copies it by
 * hand. The key is passed straight to the streamer's own OBS or phone and never stored.
 */
export const STREAMING_SCOPE = 'streamkey:read';
/** Also asked with GO LIVE: set the stream title and category before going live. */
export const CHANNEL_WRITE_SCOPE = 'channel:write';

export interface TokenSet {
  access: string;
  refresh: string;
  /** ms since epoch */
  expiresAt: number;
  /** Scopes Kick granted (space-separated in the response), or [] when Kick does not say. */
  scopes: string[];
}

export class KickError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

type Fetch = typeof fetch;

export interface KickApp {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export function authorizeUrl(app: KickApp, state: string, challenge: string, scopes: readonly string[] = KICK_SCOPES): string {
  const q = new URLSearchParams({
    response_type: 'code',
    client_id: app.clientId,
    redirect_uri: app.redirectUri,
    scope: scopes.join(' '),
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state,
  });
  return `${KICK_ID}/oauth/authorize?${q}`;
}

async function tokenRequest(f: Fetch, body: Record<string, string>, now: number): Promise<TokenSet> {
  const res = await f(`${KICK_ID}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body),
  });
  if (!res.ok) throw new KickError(res.status, `token request failed (${res.status})`);
  const j = (await res.json()) as { access_token?: string; refresh_token?: string; expires_in?: number | string; scope?: string };
  if (!j.access_token) throw new KickError(502, 'token response without access_token');
  const ttl = Number(j.expires_in) > 0 ? Number(j.expires_in) : 3600;
  const scopes = typeof j.scope === 'string' ? j.scope.split(/[\s,]+/).filter(Boolean) : [];
  return { access: j.access_token, refresh: j.refresh_token ?? '', expiresAt: now + ttl * 1000, scopes };
}

export function exchangeCode(f: Fetch, app: KickApp, code: string, verifier: string, now: number): Promise<TokenSet> {
  return tokenRequest(f, { grant_type: 'authorization_code', client_id: app.clientId, client_secret: app.clientSecret, redirect_uri: app.redirectUri, code_verifier: verifier, code }, now);
}

export function refreshTokens(f: Fetch, app: KickApp, refresh: string, now: number): Promise<TokenSet> {
  return tokenRequest(f, { grant_type: 'refresh_token', client_id: app.clientId, client_secret: app.clientSecret, refresh_token: refresh }, now);
}

/** One authorised call to the public API; returns the `data` field. */
export async function kickCall<T>(f: Fetch, token: string, method: string, path: string, body?: unknown): Promise<T> {
  const res = await f(`${path.startsWith('/v2/') ? KICK_API_ROOT : KICK_API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return undefined as T;
  if (!res.ok) throw new KickError(res.status, `${method} ${path} failed (${res.status})`);
  const j = (await res.json().catch(() => ({}))) as { data?: T };
  return j.data as T;
}

export interface KickUser {
  user_id: number;
  name: string;
  profile_picture?: string;
}

export interface KickChannel {
  broadcaster_user_id: number;
  slug: string;
  /** `url` and `key` are only present with the streamkey:read scope. */
  stream?: { is_live?: boolean; viewer_count?: number; url?: string; key?: string };
}

/** Fetches Kick's current webhook public key (PEM). Never hardcoded: Kick may rotate it. */
export async function fetchPublicKey(f: Fetch): Promise<string> {
  const res = await f(`${KICK_API}/public-key`, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new KickError(res.status, 'public key fetch failed');
  const j = (await res.json()) as { data?: { public_key?: string } };
  if (!j.data?.public_key) throw new KickError(502, 'public key missing');
  return j.data.public_key;
}
