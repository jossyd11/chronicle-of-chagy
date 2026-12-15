import {
  ANALYTICS_ID_KEY,
  ANALYTICS_KEY,
  idFromBytes,
  isPlainWeb,
  lenBucket,
  parseConsent,
  privacySignal,
  refFromSearch,
  type AnalyticsEvent,
  type ShareKind,
  type ShareVia,
} from '../../core/analytics/events';
import { SITE_URL } from '../../config/brand';
import { readDeepLink, utcDayKey } from '../../core/social';
import { persist } from '../../game/persist';

/**
 * Optional anonymous usage counts (docs/ANALYTICS.md). Off until the player says yes. Only the plain
 * web build on our own site can ever turn it on: never the Android app, the Playgama portal build
 * or a dApp Store web view. A browser's Do Not Track or Global Privacy Control keeps it off and
 * hides the notice. `public/analytics-switch.json` can switch the whole feature off without a new
 * build. Sending is fire-and-forget: a failure is ignored and nothing is queued or retried.
 *
 * The link's labels must be read before the game removes them from the address bar, so the address
 * is captured when this module loads, which is before the game starts.
 */
const BOOT_SEARCH = typeof location === 'undefined' ? '' : location.search;

export interface AnalyticsOptions {
  mode: string;
  native: boolean;
  host: string;
  platform: string;
  /** '' for our own site. */
  base: string;
}

interface ShareDetail {
  kind: ShareKind;
  via: ShareVia;
}

export class AnalyticsController {
  private id: string | null = null;
  private ranThisVisit = false;
  private runStartedAt = 0;
  private notice: HTMLElement | null = null;
  private readonly buttons: HTMLButtonElement[] = [];

  constructor(private readonly opt: AnalyticsOptions) {}

  /** Starts if this build may offer counts and the switch is on; otherwise does nothing at all. */
  async start(): Promise<void> {
    if (!isPlainWeb(this.opt)) return;
    // only on the official site, which has the server that receives the counts (not a mirror or a preview)
    if (location.hostname !== new URL(SITE_URL).hostname) return;
    const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
    if (privacySignal(nav)) {
      // the browser asked not to be tracked: stay off, forget any earlier yes
      this.turnOff(false);
      return;
    }
    if (!(await this.switchOn())) return;

    this.addButtons();
    window.addEventListener('chagy:run-start', (e) => this.onRunStart(e as CustomEvent<{ daily?: boolean }>));
    window.addEventListener('chagy:run-end', (e) => this.onRunEnd(e as CustomEvent<{ win?: boolean; daily?: boolean }>));
    window.addEventListener('chagy:share', (e) => this.onShare(e as CustomEvent<ShareDetail>));

    const consent = parseConsent(persist.getItem(ANALYTICS_KEY));
    if (consent === 'yes') {
      this.id = this.loadId() ?? this.makeId();
      this.sendVisit();
    } else if (consent === 'unset') {
      this.showNotice();
    }
    this.refreshButtons();
  }

  private async switchOn(): Promise<boolean> {
    try {
      const res = await fetch(`${this.opt.base}/analytics-switch.json`, { cache: 'no-cache', credentials: 'omit', signal: AbortSignal.timeout(3000) });
      if (!res.ok) return false;
      const sw = (await res.json()) as { enabled?: unknown };
      return sw.enabled === true;
    } catch {
      return false;
    }
  }

  // ---- consent ----

  private get on(): boolean {
    return this.id !== null;
  }

  private loadId(): string | null {
    const v = persist.getItem(ANALYTICS_ID_KEY);
    return v && /^[a-f0-9]{32}$/.test(v) ? v : null;
  }

  private makeId(): string {
    const id = idFromBytes(crypto.getRandomValues(new Uint8Array(16)));
    persist.setItem(ANALYTICS_ID_KEY, id);
    return id;
  }

  private turnOn(): void {
    persist.setItem(ANALYTICS_KEY, '1');
    this.id = this.loadId() ?? this.makeId();
    this.hideNotice();
    this.sendVisit();
    this.refreshButtons();
  }

  /** Stops counting, forgets the id on this device and asks the server to delete its record of it. */
  private turnOff(remember = true): void {
    const old = this.id ?? this.loadId();
    this.id = null;
    persist.removeItem(ANALYTICS_ID_KEY);
    if (remember) persist.setItem(ANALYTICS_KEY, '0');
    else persist.removeItem(ANALYTICS_KEY);
    this.hideNotice();
    if (old) void this.post('/api/a/forget', { id: old });
    this.refreshButtons();
  }

  // ---- events ----

  private sendVisit(): void {
    const events: AnalyticsEvent[] = [{ n: 'session', ref: refFromSearch(BOOT_SEARCH) }];
    const link = readDeepLink(BOOT_SEARCH, utcDayKey(Date.now()));
    if (link) events.push({ n: 'link_open', ref: refFromSearch(BOOT_SEARCH), today: link.linkIsToday });
    this.send(events);
  }

  private onRunStart(e: CustomEvent<{ daily?: boolean }>): void {
    this.hideNotice();
    this.runStartedAt = performance.now();
    const first = !this.ranThisVisit;
    this.ranThisVisit = true;
    // performance.now() counts from when the page began to load
    this.send([{ n: 'run_start', daily: !!e.detail?.daily, first, fast: first && performance.now() < 60_000 }]);
  }

  private onRunEnd(e: CustomEvent<{ win?: boolean; daily?: boolean }>): void {
    const seconds = this.runStartedAt ? (performance.now() - this.runStartedAt) / 1000 : 0;
    this.send([{ n: 'run_end', daily: !!e.detail?.daily, win: !!e.detail?.win, len: lenBucket(seconds) }]);
  }

  private onShare(e: CustomEvent<ShareDetail>): void {
    const d = e.detail;
    if (d && (d.kind === 'card' || d.kind === 'story') && (d.via === 'share_sheet' || d.via === 'copied_link')) this.send([{ n: 'share', kind: d.kind, via: d.via }]);
  }

  private send(events: AnalyticsEvent[]): void {
    if (!this.id) return;
    void this.post('/api/a/e', { id: this.id, events });
  }

  private async post(path: string, body: unknown): Promise<void> {
    try {
      await fetch(`${this.opt.base}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        keepalive: true,
        credentials: 'omit',
        cache: 'no-store',
        signal: AbortSignal.timeout(5000),
      });
    } catch {
      /* counts are optional: a failure is dropped, never retried */
    }
  }

  // ---- interface ----

  private addButtons(): void {
    const make = (): HTMLButtonElement => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ghost an-toggle';
      b.addEventListener('click', () => (this.on ? this.turnOff() : this.turnOn()));
      this.buttons.push(b);
      return b;
    };
    document.querySelector('#title .menu .row')?.appendChild(make());
    const pauseLinks = document.querySelector('#pause .doc-links');
    if (pauseLinks?.parentElement) pauseLinks.parentElement.insertBefore(make(), pauseLinks);
  }

  private refreshButtons(): void {
    for (const b of this.buttons) {
      b.textContent = `USAGE COUNTS: ${this.on ? 'ON' : 'OFF'}`;
      b.setAttribute('aria-pressed', String(this.on));
      b.title = 'Share anonymous usage counts (no name, no email, no scores). Off by default.';
    }
  }

  private showNotice(): void {
    const n = document.createElement('div');
    n.id = 'analytics-notice';
    n.className = 'an-notice';
    n.setAttribute('role', 'region');
    n.setAttribute('aria-label', 'Usage counts');
    const p = document.createElement('p');
    p.append(
      'Help improve YAWA ZONE? Share anonymous usage counts: whether runs start and end, and which link you came from. No name, no email, no scores. Off unless you say yes. ',
    );
    const a = document.createElement('a');
    a.href = 'privacy.html';
    a.target = '_blank';
    a.rel = 'noopener';
    a.textContent = 'PRIVACY';
    p.append(a);
    const row = document.createElement('div');
    row.className = 'an-row';
    const yes = document.createElement('button');
    yes.type = 'button';
    yes.className = 'ghost';
    yes.textContent = 'SHARE COUNTS';
    yes.addEventListener('click', () => this.turnOn());
    const no = document.createElement('button');
    no.type = 'button';
    no.className = 'ghost';
    no.textContent = 'NO THANKS';
    no.addEventListener('click', () => this.turnOff());
    row.append(yes, no);
    n.append(p, row);
    document.body.append(n);
    this.notice = n;
  }

  private hideNotice(): void {
    this.notice?.remove();
    this.notice = null;
  }
}
