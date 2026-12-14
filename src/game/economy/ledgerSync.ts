import type { AdBonus, EconomyState, RunClaim } from '../../core/economy';
import { persist } from '../persist';
import type { SiwsInput } from '../../core/solana/siws';

/**
 * The client side of the server ledger (P8 E2, netlify/lib/player/ledger.ts). The game keeps
 * paying and showing rewards at once from its own copy of the rules; every payment is also queued
 * here and sent to the server, which runs the same rules with its own checks and answers with the
 * authoritative state. Played offline, the queue waits and is sent when the connection returns.
 *
 * Silent account: the first sync registers a random player id and secret token (no login,
 * nothing personal). Off unless `economy-switch.json` says on for this platform and the server
 * answers; anything unexpected leaves the game on its local economy, as before.
 */

export interface RelicsView {
  network: 'devnet' | 'mainnet' | null;
  wallet: string | null;
  relics: { id: string; name: string; how: string; earned: boolean; minted: { asset: string; signature: string; at: number } | null }[];
}

export interface SeasonBoard {
  season: { id: number; startsAt: number; endsAt: number; daysLeft: number };
  rows: { rank: number; sign: string; tier: number; xp: number; me: boolean }[];
  me: { rank: number | null; sign: string } | null;
}

export type LedgerOp =
  | { id: string; type: 'run'; runToken?: string; clientRunId: string; at: number; claim: RunClaim; revived?: boolean }
  | { id: string; type: 'ad'; kind: AdBonus; nonce: string; runToken?: string; clientRunId?: string; at: number }
  | { id: string; type: 'buy'; item: string; at: number }
  | { id: string; type: 'equip'; item: string; at: number };

interface Ident {
  pid: string;
  token: string;
}

interface Result {
  id: string;
  ok: boolean;
  pending?: boolean;
  reason?: string;
}

const ID_KEY = 'chagy.player';
const QUEUE_KEY = 'chagy.player.queue';
const TIMEOUT_MS = 8000;
/** An ad whose confirmation never arrives is given up after this long. */
const PENDING_MAX_MS = 60 * 60_000;
const QUEUE_MAX = 200;

export interface LedgerOptions {
  /** The server's origin: '' on our own website, the site's address in the Android app. */
  base: string;
  platform: 'web' | 'android';
}

export class LedgerSync {
  private ident: Ident | null = null;
  private queue: LedgerOp[] = [];
  private flushing: Promise<EconomyState | null> | null = null;
  private again = false;
  /** The run-start token of each run, by the game's own run id. */
  private starts = new Map<string, string>();
  /** True after the last call reached the server. */
  online = false;

  constructor(private readonly opt: LedgerOptions) {
    try {
      const id = JSON.parse(persist.getItem(ID_KEY) ?? 'null') as Ident | null;
      if (id && typeof id.pid === 'string' && typeof id.token === 'string') this.ident = id;
      const q = JSON.parse(persist.getItem(QUEUE_KEY) ?? '[]') as unknown;
      if (Array.isArray(q)) this.queue = (q as LedgerOp[]).filter((o) => o && typeof o.id === 'string').slice(-QUEUE_MAX);
    } catch {
      /* a damaged saved queue starts empty */
    }
  }

  get playerId(): string | null {
    return this.ident?.pid ?? null;
  }

  get queued(): number {
    return this.queue.length;
  }

  /** Runs, purchases or equips not yet accepted by the server (ads waiting for Google do not count). */
  get unsent(): number {
    return this.queue.filter((o) => o.type !== 'ad').length;
  }

  private async call(method: 'GET' | 'POST', path: string, body?: unknown): Promise<Response> {
    const ctl = new AbortController();
    const t = window.setTimeout(() => ctl.abort(), TIMEOUT_MS);
    const headers: Record<string, string> = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (this.ident) headers['X-Chagy-Player'] = this.ident.token;
    try {
      const r = await fetch(`${this.opt.base}${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, credentials: 'omit', cache: 'no-store', signal: ctl.signal });
      this.online = true;
      return r;
    } catch (err) {
      this.online = false;
      throw err;
    } finally {
      window.clearTimeout(t);
    }
  }

  /** Is the ledger switched on for this platform, and is the server there? */
  async available(): Promise<boolean> {
    try {
      const sw = await fetch(`${this.opt.base}/economy-switch.json`, { cache: 'no-store', credentials: 'omit' });
      const j = (await sw.json()) as { v?: number; ledger?: Record<string, unknown> };
      if (j.v !== 1 || j.ledger?.[this.opt.platform] !== true) return false;
      const st = (await (await this.call('GET', '/api/player/status')).json()) as { ok?: boolean; enabled?: boolean };
      return st.ok === true && st.enabled === true;
    } catch {
      return false;
    }
  }

  /**
   * Sign in (registering the first time), bring local progress over once, send anything queued,
   * and return the server's state. Null when the server cannot be used now.
   */
  async start(local: EconomyState): Promise<EconomyState | null> {
    try {
      if (!this.ident) {
        const r = await this.call('POST', '/api/player/register', {});
        if (!r.ok) return null;
        const j = (await r.json()) as { pid?: string; token?: string };
        if (!j.pid || !j.token) return null;
        this.ident = { pid: j.pid, token: j.token };
        persist.setItem(ID_KEY, JSON.stringify(this.ident));
        // progress made before the ledger comes over once (the server caps it)
        const imp = await this.call('POST', '/api/player/import', { state: local });
        if (!imp.ok) return null;
      }
      return await this.flush();
    } catch {
      return null;
    }
  }

  /** Ask the server for a token proving the run started now. Never throws; offline runs go without. */
  async runStart(clientRunId: string): Promise<void> {
    if (!this.ident) return;
    try {
      const r = await this.call('POST', '/api/player/run/start', {});
      if (!r.ok) return;
      const j = (await r.json()) as { runToken?: string };
      if (j.runToken) {
        this.starts.set(clientRunId, j.runToken);
        if (this.starts.size > 6) this.starts.delete(this.starts.keys().next().value as string);
      }
    } catch {
      /* offline: the run is sent later without a token */
    }
  }

  runToken(clientRunId: string): string | undefined {
    return this.starts.get(clientRunId);
  }

  enqueue(op: LedgerOp): void {
    if (this.queue.some((o) => o.id === op.id)) return;
    this.queue = [...this.queue, op].slice(-QUEUE_MAX);
    this.save();
  }

  private save(): void {
    persist.setItem(QUEUE_KEY, JSON.stringify(this.queue));
  }

  /** Send the queue; resolves to the server's state (null when it could not be reached). One at a time. */
  flush(): Promise<EconomyState | null> {
    if (this.flushing) {
      this.again = true;
      return this.flushing;
    }
    this.flushing = this.doFlush().finally(() => {
      this.flushing = null;
      if (this.again) {
        this.again = false;
        void this.flush();
      }
    });
    return this.flushing;
  }

  private async doFlush(): Promise<EconomyState | null> {
    if (!this.ident) return null;
    try {
      const now = Date.now();
      // ads that Google never confirmed are given up after an hour
      this.queue = this.queue.filter((o) => !(o.type === 'ad' && now - o.at > PENDING_MAX_MS));
      const batch = this.queue.slice(0, 40);
      const r = batch.length ? await this.call('POST', '/api/player/sync', { ops: batch }) : await this.call('GET', '/api/player/state');
      if (r.status === 401) {
        // the account is gone (deleted elsewhere): start a new one next time
        this.forget();
        return null;
      }
      if (!r.ok) return null;
      const j = (await r.json()) as { state?: EconomyState; results?: Result[] };
      if (batch.length && Array.isArray(j.results)) {
        const settled = new Set(j.results.filter((x) => !x.pending).map((x) => x.id));
        this.queue = this.queue.filter((o) => !settled.has(o.id));
        this.save();
        // a pending ad is retried shortly; the rest of the queue goes in the next batch
        if (this.queue.length) window.setTimeout(() => void this.flush(), j.results.some((x) => x.pending) ? 5000 : 0);
      }
      return j.state ?? null;
    } catch {
      return null;
    }
  }

  /** The season board (anonymous call signs) and this player's place on it. Null offline. */
  async seasonBoard(): Promise<SeasonBoard | null> {
    try {
      const r = await this.call('GET', '/api/player/season');
      return r.ok ? ((await r.json()) as SeasonBoard) : null;
    } catch {
      return null;
    }
  }

  /** This player's call sign and linked wallet (null offline). */
  async account(): Promise<{ sign: string; wallet: string | null } | null> {
    try {
      const r = await this.call('GET', '/api/player/state');
      if (!r.ok) return null;
      const j = (await r.json()) as { sign?: string; wallet?: string | null };
      return { sign: j.sign ?? '', wallet: j.wallet ?? null };
    } catch {
      return null;
    }
  }

  /** The one-time sign-in a wallet must sign to link (or restore): Sign In With Solana fields. */
  async walletMessage(purpose: 'link' | 'restore'): Promise<{ message: string; siws: SiwsInput } | null> {
    try {
      const r = await this.call('POST', '/api/player/wallet/nonce', { purpose });
      const j = r.ok ? ((await r.json()) as { message?: string; siws?: SiwsInput }) : null;
      return j?.message && j.siws ? { message: j.message, siws: j.siws } : null;
    } catch {
      return null;
    }
  }

  /** Link the wallet that signed. Resolves to an error message, or null when linked. */
  async linkWallet(address: string, signature: string, signedMessage?: string): Promise<string | null> {
    try {
      const r = await this.call('POST', '/api/player/wallet/link', { address, signature, signedMessage });
      return r.ok ? null : (((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'The wallet could not be linked.');
    } catch {
      return 'Could not reach the server.';
    }
  }

  async unlinkWallet(): Promise<boolean> {
    try {
      return (await this.call('POST', '/api/player/wallet/unlink', {})).ok;
    } catch {
      return false;
    }
  }

  /**
   * Move this device to the player linked to the signing wallet. Resolves to that player's state,
   * or an error message.
   */
  async restoreWithWallet(address: string, signature: string, signedMessage?: string): Promise<EconomyState | string> {
    try {
      const r = await this.call('POST', '/api/player/wallet/restore', { address, signature, signedMessage });
      const j = (await r.json().catch(() => ({}))) as { restored?: boolean; pid?: string; token?: string; state?: EconomyState; error?: string };
      if (!r.ok) return j.error ?? 'Could not restore.';
      if (j.restored && j.pid && j.token) {
        this.ident = { pid: j.pid, token: j.token };
        persist.setItem(ID_KEY, JSON.stringify(this.ident));
        // what was queued belonged to the old account on this device
        this.queue = [];
        this.save();
      }
      return j.state ?? 'Could not restore.';
    } catch {
      return 'Could not reach the server.';
    }
  }

  /** The Relics: what this player earned and minted (null offline). */
  async relics(): Promise<RelicsView | null> {
    try {
      const r = await this.call('GET', '/api/player/relics');
      return r.ok ? ((await r.json()) as RelicsView) : null;
    } catch {
      return null;
    }
  }

  /** Mint an earned Relic to the linked wallet: the asset, or an error message. */
  async mintRelic(id: string): Promise<{ asset: string; network: string } | string> {
    try {
      const r = await this.call('POST', '/api/player/relics/mint', { id });
      const j = (await r.json().catch(() => ({}))) as { asset?: string; network?: string; error?: string };
      return r.ok && j.asset ? { asset: j.asset, network: j.network ?? 'devnet' } : j.error ?? 'The mint did not go through.';
    } catch {
      return 'Could not reach the server.';
    }
  }

  /** Erase the account on the server and here. */
  async deleteAccount(): Promise<boolean> {
    if (!this.ident) {
      this.forget();
      return true;
    }
    try {
      const r = await this.call('POST', '/api/player/delete', {});
      if (!r.ok && r.status !== 401) return false;
    } catch {
      return false;
    }
    this.forget();
    return true;
  }

  private forget(): void {
    this.ident = null;
    this.queue = [];
    this.starts.clear();
    persist.removeItem(ID_KEY);
    persist.removeItem(QUEUE_KEY);
  }
}
