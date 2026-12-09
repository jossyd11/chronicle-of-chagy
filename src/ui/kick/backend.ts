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
  login(): void;
  logout(): Promise<void>;
  /** Throws NotConnected when the session is gone. */
  events(cursor: string): Promise<{ events: StreamEvent[]; cursor: string }>;
  state(s: OverlayState): Promise<void>;
  run(r: RunReport): Promise<RunResult | null>;
  chat(kind: ChatKind, data?: Record<string, unknown>): Promise<boolean>;
  rewards(action: 'install' | 'remove'): Promise<boolean | null>;
  redemptions(accept: string[], reject: string[]): Promise<void>;
  resetOverlay(): Promise<string | null>;
  leaderboard(liveOnly: boolean): Promise<{ week: string; rows: BoardRow[] } | null>;
}

export class NotConnected extends Error {}

const TIMEOUT_MS = 8000;

async function call(method: 'GET' | 'POST', path: string, body?: unknown): Promise<Response> {
  const ctl = new AbortController();
  const t = window.setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    return await fetch(path, {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ctl.signal,
    });
  } finally {
    window.clearTimeout(t);
  }
}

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

  async status(): Promise<{ configured: boolean } | null> {
    try {
      const j = await jsonOrNull<{ ok?: boolean; configured?: boolean }>(await call('GET', '/api/kick/status'));
      return j?.ok ? { configured: !!j.configured } : null;
    } catch {
      return null;
    }
  }

  async me(): Promise<KickMe> {
    try {
      return (await jsonOrNull<KickMe>(await call('GET', '/api/kick/me'))) ?? { connected: false };
    } catch {
      return { connected: false };
    }
  }

  login(): void {
    location.href = '/api/kick/login';
  }

  async logout(): Promise<void> {
    await call('POST', '/api/kick/logout', {}).catch(() => undefined);
  }

  async events(cursor: string): Promise<{ events: StreamEvent[]; cursor: string }> {
    const r = await call('GET', `/api/kick/events${cursor ? `?after=${encodeURIComponent(cursor)}` : ''}`);
    if (r.status === 401) throw new NotConnected();
    const j = await jsonOrNull<{ events: StreamEvent[]; cursor: string }>(r);
    if (!j) throw new Error(`events ${r.status}`);
    return j;
  }

  async state(s: OverlayState): Promise<void> {
    const r = await call('POST', '/api/kick/state', s);
    if (r.status === 401) throw new NotConnected();
  }

  async run(rep: RunReport): Promise<RunResult | null> {
    try {
      return await jsonOrNull<RunResult>(await call('POST', '/api/kick/run', rep));
    } catch {
      return null;
    }
  }

  async chat(kind: ChatKind, data: Record<string, unknown> = {}): Promise<boolean> {
    try {
      return (await call('POST', '/api/kick/chat', { kind, data })).ok;
    } catch {
      return false;
    }
  }

  async rewards(action: 'install' | 'remove'): Promise<boolean | null> {
    try {
      const j = await jsonOrNull<{ installed: boolean }>(await call('POST', '/api/kick/rewards', { action }));
      return j ? j.installed : null;
    } catch {
      return null;
    }
  }

  async redemptions(accept: string[], reject: string[]): Promise<void> {
    await call('POST', '/api/kick/redemptions', { accept, reject }).catch(() => undefined);
  }

  async resetOverlay(): Promise<string | null> {
    try {
      return (await jsonOrNull<{ overlayUrl: string }>(await call('POST', '/api/kick/overlay/reset', {})))?.overlayUrl ?? null;
    } catch {
      return null;
    }
  }

  async leaderboard(liveOnly: boolean): Promise<{ week: string; rows: BoardRow[] } | null> {
    try {
      return await jsonOrNull(await call('GET', `/api/leaderboard${liveOnly ? '?scope=live' : ''}`));
    } catch {
      return null;
    }
  }
}
