import type { StreamEvent } from '../../core/kick/kickTypes';
import type { BoardRow, RunReport } from '../../core/kick/leaderboard';
import type { OverlayState } from '../../core/kick/overlayState';

/** The signed-in streamer, as /api/kick/me reports it. */
export interface KickMe {
  connected: boolean;
  user?: { id: number; name: string; slug: string; avatar: string };
  live?: boolean;
  rewardsInstalled?: boolean;
  overlayUrl?: string | null;
  rank?: { rank: number; best: number; of: number } | null;
  /** The streamer allowed GO LIVE (Kick's stream key scope). */
  streaming?: boolean;
  /** The server has seen this streamer follow the studio's Kick channel (CREW badge). */
  followsStudio?: boolean;
}

/** The channel's ingest address and key, for the streamer's own OBS or phone. Never stored. */
export interface StreamIngest {
  url: string;
  key: string;
}

/** The stream title and category on Kick, for GO LIVE. */
export interface KickChannelInfo {
  title: string;
  category: { id: number; name: string } | null;
  /** The streamer allowed the game to set them (Kick's channel:write permission). */
  canWrite: boolean;
  /** It was asked and Kick did not grant it. */
  writeDenied?: boolean;
}

export interface KickCategory {
  id: number;
  name: string;
  thumbnail: string;
}

export interface RunResult {
  best: number;
  improved: boolean;
  rank: number | null;
  of: number;
}

export type ChatKind = 'hello' | 'poll' | 'vote' | 'run' | 'effect';

/** Everything Streamer Mode asks of the server; HttpBackend in production, SimBackend for ?kicksim. */
export interface KickBackend {
  readonly sim: boolean;
  /** null when this host has no Streamer Mode server (GitHub Pages, local dev without functions). */
  status(): Promise<{ configured: boolean } | null>;
  me(): Promise<KickMe>;
  /** Kick sign-in; `streaming` also asks for the stream key scope (GO LIVE). */
  login(streaming?: boolean): void;
  /** null with `needs_streaming` when GO LIVE was not allowed yet. */
  streamKey(): Promise<StreamIngest | 'needs_streaming' | null>;
  /** null when Kick could not be reached. */
  channel(): Promise<KickChannelInfo | null>;
  setChannel(c: { title?: string; categoryId?: number }): Promise<'ok' | 'needs_streaming' | 'error'>;
  categories(q: string): Promise<KickCategory[]>;
  logout(): Promise<void>;
  /** Throws NotConnected when the session is gone. */
  events(cursor: string): Promise<{ events: StreamEvent[]; cursor: string }>;
  state(s: OverlayState): Promise<void>;
  run(r: RunReport): Promise<RunResult | null>;
  chat(kind: ChatKind, data?: Record<string, unknown>): Promise<boolean>;
  rewards(action: 'install' | 'remove'): Promise<boolean | null>;
  redemptions(accept: string[], reject: string[]): Promise<void>;
  resetOverlay(): Promise<string | null>;
  /** 'live': streamers in the game now; 'week': this week's bests; 'season': this season's bests (P8 E4). */
  leaderboard(scope: BoardScope): Promise<{ week: string; rows: BoardRow[]; season?: { id: number; daysLeft: number } } | null>;
}

export class NotConnected extends Error {}

export type BoardScope = 'live' | 'week' | 'season';

const TIMEOUT_MS = 8000;

/**
 * Where the server is and how this client signs in: the website uses its own origin and the
 * HttpOnly cookie; the Android app uses the site's address and a Bearer token.
 */
export interface HttpAuth {
  base: string;
  token: () => string | null;
  /** Replaces the web sign-in (the app opens the system browser and returns by deep link). */
  login?: (streaming: boolean) => void;
  onLogout?: () => void;
}

const WEB_AUTH: HttpAuth = { base: '', token: () => null };

async function jsonOrNull<T>(r: Response): Promise<T | null> {
  if (!r.ok) return null;
  try {
    return (await r.json()) as T;
  } catch {
    return null;
  }
}

/** The Netlify functions (netlify/functions/kick.ts) on this site. */
export class HttpBackend implements KickBackend {
  readonly sim = false;

  constructor(private readonly auth: HttpAuth = WEB_AUTH) {}

  private async call(method: 'GET' | 'POST', path: string, body?: unknown): Promise<Response> {
    const ctl = new AbortController();
    const t = window.setTimeout(() => ctl.abort(), TIMEOUT_MS);
    const token = this.auth.token();
    const headers: Record<string, string> = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;
    try {
      return await fetch(`${this.auth.base}${path}`, {
        method,
        credentials: this.auth.base ? 'omit' : 'same-origin',
        cache: 'no-store',
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: ctl.signal,
      });
    } finally {
      window.clearTimeout(t);
    }
  }

  async status(): Promise<{ configured: boolean } | null> {
    try {
      const j = await jsonOrNull<{ ok?: boolean; configured?: boolean }>(await this.call('GET', '/api/kick/status'));
      return j?.ok ? { configured: !!j.configured } : null;
    } catch {
      return null;
    }
  }

  async me(): Promise<KickMe> {
    try {
      return (await jsonOrNull<KickMe>(await this.call('GET', '/api/kick/me'))) ?? { connected: false };
    } catch {
      return { connected: false };
    }
  }

  login(streaming = false): void {
    if (this.auth.login) return this.auth.login(streaming);
    location.href = `/api/kick/login${streaming ? '?streaming=1' : ''}`;
  }

  async logout(): Promise<void> {
    await this.call('POST', '/api/kick/logout', {}).catch(() => undefined);
    this.auth.onLogout?.();
  }

  async streamKey(): Promise<StreamIngest | 'needs_streaming' | null> {
    try {
      const r = await this.call('GET', '/api/kick/stream-key');
      if (r.status === 403) return 'needs_streaming';
      if (r.status === 401) throw new NotConnected();
      const j = await jsonOrNull<StreamIngest>(r);
      return j && typeof j.url === 'string' && typeof j.key === 'string' ? j : null;
    } catch (err) {
      if (err instanceof NotConnected) throw err;
      return null;
    }
  }

  async channel(): Promise<KickChannelInfo | null> {
    try {
      const r = await this.call('GET', '/api/kick/channel');
      if (r.status === 401) throw new NotConnected();
      return await jsonOrNull<KickChannelInfo>(r);
    } catch (err) {
      if (err instanceof NotConnected) throw err;
      return null;
    }
  }

  async setChannel(c: { title?: string; categoryId?: number }): Promise<'ok' | 'needs_streaming' | 'error'> {
    try {
      const r = await this.call('POST', '/api/kick/channel', c);
      return r.ok ? 'ok' : r.status === 403 ? 'needs_streaming' : 'error';
    } catch {
      return 'error';
    }
  }

  async categories(q: string): Promise<KickCategory[]> {
    try {
      const j = await jsonOrNull<{ categories: KickCategory[] }>(await this.call('GET', `/api/kick/categories?q=${encodeURIComponent(q)}`));
      return j?.categories ?? [];
    } catch {
      return [];
    }
  }

  async events(cursor: string): Promise<{ events: StreamEvent[]; cursor: string }> {
    const r = await this.call('GET', `/api/kick/events${cursor ? `?after=${encodeURIComponent(cursor)}` : ''}`);
    if (r.status === 401) throw new NotConnected();
    const j = await jsonOrNull<{ events: StreamEvent[]; cursor: string }>(r);
    if (!j) throw new Error(`events ${r.status}`);
    return j;
  }

  async state(s: OverlayState): Promise<void> {
    const r = await this.call('POST', '/api/kick/state', s);
    if (r.status === 401) throw new NotConnected();
  }

  async run(rep: RunReport): Promise<RunResult | null> {
    try {
      return await jsonOrNull<RunResult>(await this.call('POST', '/api/kick/run', rep));
    } catch {
      return null;
    }
  }

  async chat(kind: ChatKind, data: Record<string, unknown> = {}): Promise<boolean> {
    try {
      return (await this.call('POST', '/api/kick/chat', { kind, data })).ok;
    } catch {
      return false;
    }
  }

  async rewards(action: 'install' | 'remove'): Promise<boolean | null> {
    try {
      const j = await jsonOrNull<{ installed: boolean }>(await this.call('POST', '/api/kick/rewards', { action }));
      return j ? j.installed : null;
    } catch {
      return null;
    }
  }

  async redemptions(accept: string[], reject: string[]): Promise<void> {
    await this.call('POST', '/api/kick/redemptions', { accept, reject }).catch(() => undefined);
  }

  async resetOverlay(): Promise<string | null> {
    try {
      return (await jsonOrNull<{ overlayUrl: string }>(await this.call('POST', '/api/kick/overlay/reset', {})))?.overlayUrl ?? null;
    } catch {
      return null;
    }
  }

  async leaderboard(scope: BoardScope): Promise<{ week: string; rows: BoardRow[]; season?: { id: number; daysLeft: number } } | null> {
    try {
      return await jsonOrNull(await this.call('GET', `/api/leaderboard${scope === 'week' ? '' : `?scope=${scope}`}`));
    } catch {
      return null;
    }
  }
}
