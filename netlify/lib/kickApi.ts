/**
 * Thin client for the Kick OAuth server (id.kick.com) and the public API (api.kick.com), as
 * documented at docs.kick.com. Every call takes the fetch to use, so tests can fake Kick.
 */

export const KICK_ID = 'https://id.kick.com';
export const KICK_API = 'https://api.kick.com/public/v1';

export const KICK_SCOPES = ['user:read', 'channel:read', 'channel:rewards:read', 'channel:rewards:write', 'chat:write', 'events:subscribe', 'kicks:read'];

export interface TokenSet {
  access: string;
  refresh: string;
  /** ms since epoch */
  expiresAt: number;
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

export function authorizeUrl(app: KickApp, state: string, challenge: string): string {
  const q = new URLSearchParams({
    response_type: 'code',
    client_id: app.clientId,
    redirect_uri: app.redirectUri,
    scope: KICK_SCOPES.join(' '),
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
  const j = (await res.json()) as { access_token?: string; refresh_token?: string; expires_in?: number | string };
  if (!j.access_token) throw new KickError(502, 'token response without access_token');
  const ttl = Number(j.expires_in) > 0 ? Number(j.expires_in) : 3600;
  return { access: j.access_token, refresh: j.refresh_token ?? '', expiresAt: now + ttl * 1000 };
}

export function exchangeCode(f: Fetch, app: KickApp, code: string, verifier: string, now: number): Promise<TokenSet> {
  return tokenRequest(f, { grant_type: 'authorization_code', client_id: app.clientId, client_secret: app.clientSecret, redirect_uri: app.redirectUri, code_verifier: verifier, code }, now);
}

export function refreshTokens(f: Fetch, app: KickApp, refresh: string, now: number): Promise<TokenSet> {
  return tokenRequest(f, { grant_type: 'refresh_token', client_id: app.clientId, client_secret: app.clientSecret, refresh_token: refresh }, now);
}

/** One authorised call to the public API; returns the `data` field. */
export async function kickCall<T>(f: Fetch, token: string, method: string, path: string, body?: unknown): Promise<T> {
  const res = await f(`${KICK_API}${path}`, {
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
  stream?: { is_live?: boolean; viewer_count?: number };
}

/** Fetches Kick's current webhook public key (PEM). Never hardcoded: Kick may rotate it. */
export async function fetchPublicKey(f: Fetch): Promise<string> {
  const res = await f(`${KICK_API}/public-key`, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new KickError(res.status, 'public key fetch failed');
  const j = (await res.json()) as { data?: { public_key?: string } };
  if (!j.data?.public_key) throw new KickError(502, 'public key missing');
  return j.data.public_key;
}
