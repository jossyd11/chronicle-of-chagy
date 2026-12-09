import { OBS_DEFAULT_PORT, OBS_EVENTS, OBS_RPC_VERSION, OP, obsAuth, obsErrorText } from '../../core/stream/obs';

/**
 * A small obs-websocket v5 client (OBS Studio 28+: Tools → WebSocket Server Settings). It only
 * talks to OBS on this computer (127.0.0.1 / localhost). The WebSocket constructor is injectable
 * so tests can stand in for OBS.
 */

export class ObsError extends Error {
  constructor(message: string, readonly code = 0) {
    super(message);
  }
}

type WsLike = Pick<WebSocket, 'send' | 'close' | 'readyState'> & {
  onopen: ((ev: Event) => unknown) | null;
  onmessage: ((ev: MessageEvent) => unknown) | null;
  onclose: ((ev: CloseEvent) => unknown) | null;
  onerror: ((ev: Event) => unknown) | null;
};
export type WsFactory = (url: string) => WsLike;

interface Pending {
  resolve: (data: Record<string, unknown>) => void;
  reject: (err: Error) => void;
  timer: number;
}

const REQUEST_TIMEOUT_MS = 10_000;
const CONNECT_TIMEOUT_MS = 6000;

/** Close codes obs-websocket uses during identification. */
const CLOSE_TEXT: Record<number, string> = {
  4009: 'Wrong OBS WebSocket password.',
  4010: 'This OBS is too old. Update OBS Studio to version 28 or later.',
  4011: 'OBS closed the connection.',
};

export class ObsClient {
  private ws: WsLike | null = null;
  private seq = 0;
  private readonly pending = new Map<string, Pending>();
  onEvent: ((type: string, data: Record<string, unknown>) => void) | null = null;
  onClose: ((reason: string) => void) | null = null;
  obsVersion = '';

  constructor(private readonly makeWs: WsFactory = (u) => new WebSocket(u) as unknown as WsLike) {}

  get connected(): boolean {
    return !!this.ws && this.ws.readyState === 1;
  }

  /** Connects and identifies. Only loopback hosts are allowed. */
  connect(opts: { port?: number; password?: string; host?: string } = {}): Promise<void> {
    const host = opts.host ?? '127.0.0.1';
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(host)) return Promise.reject(new ObsError('OBS must run on this computer.'));
    const port = opts.port ?? OBS_DEFAULT_PORT;
    if (!Number.isInteger(port) || port < 1 || port > 65_535) return Promise.reject(new ObsError('That port number is not valid.'));
    this.close();
    return new Promise((resolve, reject) => {
      let settled = false;
      const fail = (msg: string, code = 0): void => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        try {
          ws.close();
        } catch {
          /* already closed */
        }
        this.ws = null;
        reject(new ObsError(msg, code));
      };
      const timer = window.setTimeout(() => fail('OBS did not answer. Is OBS open, with the WebSocket server switched on?'), CONNECT_TIMEOUT_MS);
      let ws: WsLike;
      try {
        ws = this.makeWs(`ws://${host}:${port}`);
      } catch {
        fail('Your browser blocked the connection to OBS.');
        return;
      }
      this.ws = ws;
      ws.onerror = () => fail('Could not reach OBS. Open OBS, then Tools → WebSocket Server Settings → Enable WebSocket server.');
      ws.onclose = (ev) => {
        if (!settled) fail(CLOSE_TEXT[ev.code] ?? 'OBS closed the connection.', ev.code);
        else this.handleClose(CLOSE_TEXT[ev.code] ?? 'OBS disconnected.');
      };
      ws.onmessage = async (ev) => {
        let msg: { op?: number; d?: Record<string, unknown> };
        try {
          msg = JSON.parse(String(ev.data));
        } catch {
          return;
        }
        const d = msg.d ?? {};
        if (msg.op === OP.Hello) {
          this.obsVersion = typeof d.obsWebSocketVersion === 'string' ? d.obsWebSocketVersion : '';
          const identify: Record<string, unknown> = { rpcVersion: OBS_RPC_VERSION, eventSubscriptions: OBS_EVENTS };
          const auth = d.authentication as { salt?: string; challenge?: string } | undefined;
          if (auth?.salt && auth.challenge) {
            if (!opts.password) {
              fail('OBS asks for its WebSocket password. Copy it from Tools → WebSocket Server Settings → Show Connect Info.', 4009);
              return;
            }
            identify.authentication = await obsAuth(opts.password, auth.salt, auth.challenge);
          }
          ws.send(JSON.stringify({ op: OP.Identify, d: identify }));
        } else if (msg.op === OP.Identified) {
          if (!settled) {
            settled = true;
            window.clearTimeout(timer);
            resolve();
          }
        } else if (msg.op === OP.RequestResponse) {
          const id = String(d.requestId ?? '');
          const p = this.pending.get(id);
          if (!p) return;
          this.pending.delete(id);
          window.clearTimeout(p.timer);
          const st = (d.requestStatus ?? {}) as { result?: boolean; code?: number; comment?: string };
          if (st.result) p.resolve((d.responseData ?? {}) as Record<string, unknown>);
          else p.reject(new ObsError(obsErrorText(st.code ?? 0, st.comment), st.code ?? 0));
        } else if (msg.op === OP.Event) {
          this.onEvent?.(String(d.eventType ?? ''), (d.eventData ?? {}) as Record<string, unknown>);
        }
      };
    });
  }

  /** One request; resolves with responseData, rejects with a readable ObsError. */
  call<T extends Record<string, unknown> = Record<string, unknown>>(requestType: string, requestData?: Record<string, unknown>): Promise<T> {
    if (!this.ws || !this.connected) return Promise.reject(new ObsError('Not connected to OBS.'));
    const requestId = `yz${++this.seq}`;
    return new Promise<T>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.pending.delete(requestId);
        reject(new ObsError(`OBS did not answer ${requestType}.`));
      }, REQUEST_TIMEOUT_MS);
      this.pending.set(requestId, { resolve: resolve as (d: Record<string, unknown>) => void, reject, timer });
      this.ws!.send(JSON.stringify({ op: OP.Request, d: { requestType, requestId, ...(requestData ? { requestData } : {}) } }));
    });
  }

  close(): void {
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.onclose = null;
      try {
        ws.close();
      } catch {
        /* already closed */
      }
    }
    this.failPending('Disconnected from OBS.');
  }

  private handleClose(reason: string): void {
    this.ws = null;
    this.failPending(reason);
    this.onClose?.(reason);
  }

  private failPending(reason: string): void {
    for (const [, p] of this.pending) {
      window.clearTimeout(p.timer);
      p.reject(new ObsError(reason));
    }
    this.pending.clear();
  }
}
