import type { OverlayAlert } from '../../core/kick/overlayState';
import type { Poll } from '../../core/kick/poll';

const FEED_MAX = 4;
const ALERT_MS = 6000;

/**
 * The in-game part of Streamer Mode, inside the HUD (hidden outside runs): a status badge, the
 * chat vote with live bars, and a short feed of alerts. Text only via textContent.
 */
export class KickHud {
  private readonly root: HTMLElement;
  private readonly badge: HTMLElement;
  private readonly pollEl: HTMLElement;
  private readonly pollTime: HTMLElement;
  private readonly pollRows: { label: HTMLElement; bar: HTMLElement; count: HTMLElement }[] = [];
  private readonly feed: HTMLElement;
  private lastPollKey = '';

  constructor() {
    this.root = document.createElement('div');
    this.root.id = 'kick-hud';
    this.root.hidden = true;
    this.root.innerHTML = `
      <div class="kick-badge"><span class="kick-dot"></span><b>KICK</b><span class="kick-badge-text"></span></div>
      <div class="kick-poll" hidden>
        <div class="kick-poll-head"><b>CHAT VOTE</b><span class="kick-poll-time"></span></div>
        <div class="kick-poll-rows"></div>
      </div>
      <ol class="kick-feed" aria-live="polite"></ol>`;
    this.badge = this.root.querySelector('.kick-badge-text')!;
    this.pollEl = this.root.querySelector('.kick-poll')!;
    this.pollTime = this.root.querySelector('.kick-poll-time')!;
    this.feed = this.root.querySelector('.kick-feed')!;
    const rows = this.root.querySelector('.kick-poll-rows')!;
    for (let i = 0; i < 3; i++) {
      const row = document.createElement('div');
      row.className = 'kick-poll-row';
      row.innerHTML = `<span class="kick-key"></span><span class="kick-label"></span><span class="kick-count"></span><span class="kick-bar"><i></i></span>`;
      row.querySelector('.kick-key')!.textContent = `!${i + 1}`;
      rows.appendChild(row);
      this.pollRows.push({ label: row.querySelector('.kick-label')!, bar: row.querySelector('.kick-bar i')!, count: row.querySelector('.kick-count')! });
    }
    (document.getElementById('hud') ?? document.body).appendChild(this.root);
  }

  setConnected(on: boolean, text: string): void {
    this.root.hidden = !on;
    this.badge.textContent = text;
    this.root.classList.toggle('kick-off', /STOPPED|OFF/.test(text));
  }

  update(poll: Poll | null, now: number, playing: boolean): void {
    if (!poll || !playing) {
      this.pollEl.hidden = true;
      this.lastPollKey = '';
      return;
    }
    const t = poll.tally();
    const key = `${poll.secondsLeft(now)}|${t.join(',')}`;
    if (key === this.lastPollKey) return;
    this.lastPollKey = key;
    this.pollEl.hidden = false;
    this.pollTime.textContent = `${poll.secondsLeft(now)}s · ${poll.total} vote${poll.total === 1 ? '' : 's'}`;
    const max = Math.max(1, ...t);
    poll.options.forEach((o, i) => {
      const r = this.pollRows[i];
      r.label.textContent = o.label;
      r.count.textContent = String(t[i]);
      r.bar.style.width = `${Math.round((t[i] / max) * 100)}%`;
    });
  }

  alert(a: OverlayAlert): void {
    const li = document.createElement('li');
    li.className = `kick-alert kick-a-${a.kind}`;
    const title = document.createElement('b');
    title.textContent = a.title;
    const sub = document.createElement('span');
    sub.textContent = a.sub;
    li.append(title, sub);
    this.feed.prepend(li);
    while (this.feed.children.length > FEED_MAX) this.feed.lastElementChild!.remove();
    window.setTimeout(() => li.classList.add('kick-out'), ALERT_MS);
    window.setTimeout(() => li.remove(), ALERT_MS + 400);
  }
}
