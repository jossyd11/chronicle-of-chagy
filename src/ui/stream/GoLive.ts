import { KICK_LIMITS, PRESETS, presetById, publishUri, streamHealth, type HealthSample, type PresetId, type StreamPreset } from '../../core/stream/kickIngest';
import { OBS_DEFAULT_PORT, sampleFromStatus } from '../../core/stream/obs';
import { ANDROID_APP_URL, KICK_STUDIO, SITE_URL, STREAMER_GUIDE_URL } from '../../config/brand';
import { persist } from '../../game/persist';
import { NotConnected, type KickBackend, type KickCategory, type KickChannelInfo, type KickMe } from '../kick/backend';
import { ObsClient, ObsError } from './ObsClient';
import { setUpObsForKick } from './obsSetup';
import { KickLive, type NativeLiveStatus } from './nativeLive';
import type { StreamContext } from './device';

/**
 * GO LIVE ON KICK, inside the Streamer Mode window. Kick's stream address and key are fetched
 * for the streamer after they allow it (Kick's stream key permission), so nobody copies a key:
 * - desktop: one-click OBS setup over OBS's own WebSocket on this computer, then GO LIVE / END
 *   STREAM with live health (bitrate, dropped frames);
 * - Android app: streams straight from the phone (the game screen, its sound, the microphone);
 * - phone browsers: a notice pointing to the computer version or the app, because streaming from
 *   a phone browser means leaving the game.
 * Every preset stays inside Kick's limits: H.264 CBR up to 8,000 kbps, 1080p, 60 fps, 2 s keyframes.
 */

const PREF = 'chagy.kick.golive';
/** The title the game suggests when the channel still has Kick's placeholder (or none). */
export const SUGGESTED_TITLE = '🎮 YAWA ZONE GENESIS · chat controls my run · !heal !swarm !power';
/** Kick's own placeholder for a new channel, and empty titles: replaced by the suggestion. */
export const isPlaceholderTitle = (t: string): boolean => !t.trim() || /^my first (live ?)?stream!?$/i.test(t.trim());
const TITLE_KEY = 'chagy.kick.title';

interface Prefs {
  preset: PresetId;
  port: number;
  password: string;
  remember: boolean;
  mic: boolean;
  gameAudio: boolean;
  /** Android app: draw the YAWA ZONE overlay into the stream. */
  overlay: boolean;
}

function loadPrefs(): Prefs {
  const d: Prefs = { preset: 'high', port: OBS_DEFAULT_PORT, password: '', remember: false, mic: true, gameAudio: true, overlay: true };
  try {
    const raw = JSON.parse(persist.getItem(PREF) ?? '{}') as Partial<Prefs>;
    return {
      preset: presetById(raw.preset).id,
      port: Number.isInteger(raw.port) && raw.port! > 0 && raw.port! < 65_536 ? raw.port! : d.port,
      password: raw.remember && typeof raw.password === 'string' ? raw.password : '',
      remember: raw.remember === true,
      mic: raw.mic !== false,
      gameAudio: raw.gameAudio !== false,
      overlay: raw.overlay !== false,
    };
  } catch {
    return d;
  }
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

function button(label: string, cls = 'ghost'): HTMLButtonElement {
  const b = el('button', cls, label);
  b.type = 'button';
  return b;
}

const fmtTime = (ms: number): string => {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h ? `${h}:` : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(s % 60).padStart(2, '0')}`;
};

export class GoLive {
  readonly root = el('section', 'kick-golive');
  private me: KickMe = { connected: false };
  private prefs = loadPrefs();
  private readonly obs = new ObsClient();
  private obsState: 'off' | 'connecting' | 'on' = 'off';
  private setupDone = false;
  private live = false;
  private busy = false;
  private lastSample: HealthSample | null = null;
  private healthTimer = 0;
  private native: NativeLiveStatus | null = null;
  private line = '';
  private lineKind: 'info' | 'ok' | 'error' = 'info';
  private report: string[] = [];
  /** The stream title and category on Kick; drafts survive re-renders while typing. */
  private chan: KickChannelInfo | null = null;
  private chanLoading = false;
  private titleDraft = '';
  private catDraft: { id: number; name: string } | null = null;
  private catQuery = '';
  private catResults: KickCategory[] = [];
  private catTimer = 0;

  constructor(private readonly backend: KickBackend, private readonly ctx: StreamContext) {
    this.obs.onClose = (reason) => {
      this.obsState = 'off';
      this.live = false;
      this.stopHealth();
      this.say(reason, 'error');
    };
    this.obs.onEvent = (type, data) => {
      if (type === 'StreamStateChanged') {
        this.live = data.outputActive === true;
        if (this.live) this.startHealth();
        else this.stopHealth();
        this.render();
      }
    };
    if (ctx === 'app') {
      void KickLive.addListener('state', (s) => {
        const wasLive = this.live;
        this.native = s;
        this.live = s.state === 'live' || s.state === 'reconnecting' || s.state === 'starting';
        if (s.state === 'error' && s.message) this.say(s.message, 'error');
        // the numbers change every 2 s: update them in place; rebuild only when live starts or ends
        else if (wasLive !== this.live) this.render();
        else this.updateHealth();
      }).catch(() => undefined);
    }
    this.render();
  }

  setMe(me: KickMe): void {
    const wasStreaming = !!this.me.streaming;
    this.me = me;
    if (!me.connected || !me.streaming) this.chan = null;
    else if (!wasStreaming || !this.chan) void this.loadChannel();
    this.render();
  }

  private async loadChannel(): Promise<void> {
    if (this.chanLoading) return;
    this.chanLoading = true;
    try {
      const c = await this.backend.channel();
      if (c) {
        this.chan = c;
        // Kick's placeholder ("my first live stream") never goes out: the last title used, or the suggestion
        this.titleDraft = isPlaceholderTitle(c.title) ? persist.getItem(TITLE_KEY) || SUGGESTED_TITLE : c.title;
        this.catDraft = c.category;
      }
    } catch {
      /* not connected any more: setMe follows */
    } finally {
      this.chanLoading = false;
      this.render();
    }
  }

  /**
   * Sends the title and category to Kick: right before going live, and whenever UPDATE ON KICK is
   * pressed (also while live). Never blocks going live; says what happened.
   */
  private async applyChannel(): Promise<'ok' | 'same' | 'denied' | 'error'> {
    const c = this.chan;
    if (!c?.canWrite) return 'denied';
    const title = this.titleDraft.trim().slice(0, 140);
    const change: { title?: string; categoryId?: number } = {};
    if (title && title !== c.title) change.title = title;
    if (this.catDraft && this.catDraft.id !== c.category?.id) change.categoryId = this.catDraft.id;
    if (!Object.keys(change).length) return 'same';
    const r = await this.backend.setChannel(change);
    if (r === 'ok') {
      this.chan = { ...c, title: title || c.title, category: this.catDraft ?? c.category };
      if (title) persist.setItem(TITLE_KEY, title);
      return 'ok';
    }
    if (r === 'needs_streaming') this.chan = { ...c, canWrite: false };
    return r === 'needs_streaming' ? 'denied' : 'error';
  }

  private async updateNow(): Promise<void> {
    const r = await this.applyChannel();
    if (r === 'ok') this.say(this.live ? 'Title updated on your live stream.' : 'Title and category saved on Kick.', 'ok');
    else if (r === 'same') this.say('Kick already has this title and category.', 'info');
    else if (r === 'denied') this.say('Kick did not let the game change your title. Press ALLOW TITLE CHANGES, or set it on Kick.', 'error');
    else this.say('Kick did not accept the title. Try a shorter one, or set it on Kick.', 'error');
  }

  private savePrefs(): void {
    const p = { ...this.prefs, password: this.prefs.remember ? this.prefs.password : '' };
    persist.setItem(PREF, JSON.stringify(p));
  }

  private say(text: string, kind: 'info' | 'ok' | 'error' = 'info'): void {
    this.line = text;
    this.lineKind = kind;
    this.render();
  }

  private preset(): StreamPreset {
    return presetById(this.prefs.preset);
  }

  // ---------- rendering ----------

  render(): void {
    const r = this.root;
    r.textContent = '';
    r.appendChild(el('h3', '', 'GO LIVE ON KICK'));
    if (this.ctx === 'mobile-web') {
      r.appendChild(mobileWebNotice());
      return;
    }
    if (!this.me.connected) {
      r.appendChild(el('p', 'kick-note', 'Connect your channel above first.'));
      return;
    }
    if (!this.me.streaming) {
      r.appendChild(
        el(
          'p',
          'kick-pitch kick-pitch-sm',
          this.ctx === 'app'
            ? 'Stream this game straight from your phone. The game fetches your Kick stream address and key for you: nothing to copy, no other apps.'
            : 'Set up OBS for Kick in one click: the game fetches your Kick stream address and key, applies Kick-ready quality settings and builds a YAWA ZONE scene with your overlay.',
        ),
      );
      const allow = button('ALLOW GO LIVE', 'primary kick-connect');
      allow.prepend(Object.assign(el('span', 'kick-logo', 'KICK'), {}));
      allow.addEventListener('click', () => this.backend.login(true));
      r.appendChild(allow);
      r.appendChild(el('p', 'kick-note', this.ctx === 'app' ? 'Kick will ask you to allow reading your stream URL and key, and updating your stream title and category. The key goes straight to this phone\'s streamer and is never stored by us.' : 'Kick will ask you to allow reading your stream URL and key, and updating your stream title and category. The key goes straight into OBS on this computer and is never stored by us.'));
      return;
    }
    r.appendChild(this.qualityRow());
    r.appendChild(this.streamInfo());
    if (this.ctx === 'app') this.renderApp();
    else this.renderDesktop();
    if (this.line) r.appendChild(el('p', `kick-line kick-line-${this.lineKind}`, this.line));
    if (this.report.length) {
      const ul = el('ul', 'kick-report');
      for (const t of this.report) ul.appendChild(el('li', '', t));
      r.appendChild(ul);
    }
    r.appendChild(el('p', 'kick-note', `Kick limits: H.264, CBR, up to ${KICK_LIMITS.maxVideoKbps.toLocaleString()} kbps, 1080p, 60 fps, ${KICK_LIMITS.keyframeSec} s keyframes.`));
  }

  private qualityRow(): HTMLElement {
    const row = el('div', 'kick-row kick-quality');
    const label = el('label', 'kick-field');
    label.appendChild(el('span', '', 'QUALITY'));
    const sel = el('select');
    for (const p of PRESETS) {
      const o = el('option', '', `${p.label} · needs ${p.needsMbps}+ Mbps upload`);
      o.value = p.id;
      o.selected = p.id === this.prefs.preset;
      sel.appendChild(o);
    }
    sel.disabled = this.live;
    sel.addEventListener('change', () => {
      this.prefs.preset = presetById(sel.value).id;
      this.savePrefs();
      if (this.setupDone && this.ctx === 'desktop') this.say('Quality changed: press SET UP OBS again to apply it.', 'info');
    });
    label.appendChild(sel);
    row.appendChild(label);
    return row;
  }

  /** Stream title and category, applied to Kick when GO LIVE is pressed. */
  private streamInfo(): HTMLElement {
    const box = el('div', 'kick-info');
    if (!this.chan) {
      box.appendChild(el('p', 'kick-note', this.chanLoading ? 'Loading your stream title from Kick…' : 'Your stream title and category could not be read from Kick. You can still go live; set them on Kick.'));
      return box;
    }
    if (!this.chan.canWrite) {
      const row = el('div', 'kick-row');
      const now = this.chan.title || '(none)';
      if (this.chan.writeDenied) {
        // asked, and Kick did not grant it: allowing again would not help
        row.appendChild(el('p', 'kick-note', `Your title on Kick is "${now}". Kick did not let the game change titles yet, so set yours on Kick before you go live:`));
        const a = el('a', 'kick-guide', 'SET TITLE ON KICK');
        a.href = 'https://dashboard.kick.com/stream';
        a.target = '_blank';
        a.rel = 'noopener';
        row.appendChild(a);
      } else {
        row.appendChild(el('p', 'kick-note', `Your title on Kick is "${now}"${isPlaceholderTitle(now) ? ", Kick's placeholder" : ''}. Allow the game to set your title and category:`));
        const again = button('ALLOW TITLE CHANGES', 'ghost kick-accent');
        again.addEventListener('click', () => this.backend.login(true));
        row.appendChild(again);
      }
      box.appendChild(row);
      return box;
    }
    const t = el('label', 'kick-field');
    t.appendChild(el('span', '', 'STREAM TITLE'));
    const ti = el('input', 'kick-input');
    ti.maxLength = 140;
    ti.value = this.titleDraft;
    ti.placeholder = SUGGESTED_TITLE;
    ti.addEventListener('input', () => (this.titleDraft = ti.value));
    t.appendChild(ti);
    const c = el('label', 'kick-field');
    c.appendChild(el('span', '', 'CATEGORY'));
    const ci = el('input', 'kick-input');
    ci.maxLength = 40;
    ci.value = this.catQuery || this.catDraft?.name || '';
    ci.placeholder = 'Search Kick categories';

    ci.setAttribute('autocomplete', 'off');
    const list = el('div', 'kick-cats');
    const showResults = (): void => {
      list.textContent = '';
      for (const cat of this.catResults) {
        const b = button(cat.name, `ghost kick-cat${cat.id === this.catDraft?.id ? ' kick-cat-on' : ''}`);
        b.addEventListener('click', () => {
          this.catDraft = { id: cat.id, name: cat.name };
          this.catQuery = '';
          this.catResults = [];
          ci.value = cat.name;
          showResults();
        });
        list.appendChild(b);
      }
    };
    ci.addEventListener('input', () => {
      this.catQuery = ci.value;
      window.clearTimeout(this.catTimer);
      this.catTimer = window.setTimeout(async () => {
        const q = this.catQuery.trim();
        this.catResults = q.length >= 2 ? await this.backend.categories(q) : [];
        if (this.catQuery.trim() === q) showResults();
      }, 300);
    });
    showResults();
    c.append(ci);
    const upd = button(this.live ? 'UPDATE ON KICK' : 'SAVE ON KICK NOW', 'ghost kick-accent');
    upd.addEventListener('click', () => void this.updateNow());
    const row = el('div', 'kick-row');
    row.append(upd, el('span', 'kick-note', this.live ? 'Changes your live title and category at once.' : 'Also sent when you press GO LIVE.'));
    box.append(t, c, list, row, this.studioLine());
    return box;
  }

  /** An invitation (never required) to follow the studio's Kick channel while setting up. */
  private studioLine(): HTMLElement {
    const box = el('div', 'kick-studio-line');
    if (this.me.followsStudio) {
      box.append(el('span', 'kick-tag kick-tag-on', 'CREW'), el('span', 'kick-note', `You follow ${KICK_STUDIO.name} on Kick: your CREW badge shows on the global leaderboard.`));
      return box;
    }
    const a = el('a', 'kick-guide', `FOLLOW ${KICK_STUDIO.name}`);
    a.href = KICK_STUDIO.url;
    a.target = '_blank';
    a.rel = 'noopener';
    a.addEventListener('click', () => persist.setItem('chagy.kick.studioAsked', '1'));
    box.append(a, el('span', 'kick-note', persist.getItem('chagy.kick.studioAsked') ? 'Thanks! Your CREW badge appears on the leaderboard once Kick tells us you follow.' : `Optional: follow the studio behind YAWA ZONE on Kick for updates, and get a CREW badge on the global streamers leaderboard.`));
    return box;
  }

  private renderDesktop(): void {
    const r = this.root;
    // 1. OBS connection
    const conn = el('div', 'kick-step');
    conn.appendChild(el('b', 'kick-step-n', '1'));
    const body = el('div');
    if (this.obsState === 'on') {
      body.appendChild(el('p', 'kick-ok', `Connected to OBS${this.obs.obsVersion ? ` (WebSocket ${this.obs.obsVersion})` : ''}.`));
      const dis = button('DISCONNECT OBS');
      dis.addEventListener('click', () => {
        this.obs.close();
        this.obsState = 'off';
        this.setupDone = false;
        this.live = false;
        this.stopHealth();
        this.render();
      });
      body.appendChild(dis);
    } else {
      body.appendChild(el('p', 'kick-note', 'Open OBS Studio (28 or newer). In OBS: Tools → WebSocket Server Settings → tick Enable WebSocket server → Show Connect Info → copy the Server Password.'));
      const fields = el('div', 'kick-row');
      const port = el('input');
      port.type = 'number';
      port.min = '1';
      port.max = '65535';
      port.value = String(this.prefs.port);
      port.className = 'kick-input kick-port';
      port.setAttribute('aria-label', 'OBS WebSocket port');
      const pw = el('input');
      pw.type = 'password';
      pw.autocomplete = 'off';
      pw.placeholder = 'OBS WebSocket password';
      pw.value = this.prefs.password;
      pw.className = 'kick-input';
      pw.setAttribute('aria-label', 'OBS WebSocket password');
      const remember = el('label', 'kick-check');
      const cb = el('input');
      cb.type = 'checkbox';
      cb.checked = this.prefs.remember;
      remember.append(cb, el('span', '', 'Remember on this computer'));
      const go = button(this.obsState === 'connecting' ? 'CONNECTING…' : 'CONNECT OBS', 'ghost kick-accent');
      go.disabled = this.obsState === 'connecting';
      go.addEventListener('click', () => void this.connectObs(Number(port.value), pw.value, cb.checked));
      pw.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') void this.connectObs(Number(port.value), pw.value, cb.checked);
      });
      fields.append(port, pw, go);
      body.append(fields, remember);
      body.appendChild(el('p', 'kick-note', 'If your browser asks to let this site access apps on this device, choose Allow: that is how it reaches OBS. Nothing leaves your computer.'));
    }
    conn.appendChild(body);
    r.appendChild(conn);

    // 2. one-click setup
    const setup = el('div', 'kick-step');
    setup.appendChild(el('b', 'kick-step-n', '2'));
    const sb = el('div');
    const setBtn = button(this.busy ? 'SETTING UP…' : this.setupDone ? 'SET UP OBS AGAIN' : 'SET UP OBS FOR ME', 'primary kick-setup');
    setBtn.disabled = this.obsState !== 'on' || this.busy || this.live;
    setBtn.addEventListener('click', () => void this.setUp());
    sb.appendChild(setBtn);
    sb.appendChild(el('p', 'kick-note', 'Fills in your Kick stream address and key, applies Kick quality settings in a separate "YAWA ZONE GENESIS" OBS profile (your other settings stay untouched), and builds a scene with the game and your overlay.'));
    setup.appendChild(sb);
    r.appendChild(setup);

    // 3. go live
    const live = el('div', 'kick-step');
    live.appendChild(el('b', 'kick-step-n', '3'));
    const lb = el('div');
    const btn = this.live ? button('END STREAM', 'kick-stop') : button('GO LIVE', 'primary kick-golive-btn');
    btn.disabled = this.obsState !== 'on' || this.busy || (!this.live && !this.setupDone);
    btn.addEventListener('click', () => void (this.live ? this.stopObs() : this.startObs()));
    lb.appendChild(btn);
    lb.appendChild(this.healthEl());
    live.appendChild(lb);
    r.appendChild(live);
  }

  private renderApp(): void {
    const r = this.root;
    const opts = el('div', 'kick-row');
    const mk = (label: string, key: 'mic' | 'gameAudio' | 'overlay'): HTMLElement => {
      const l = el('label', 'kick-check');
      const c = el('input');
      c.type = 'checkbox';
      c.checked = this.prefs[key];
      c.disabled = this.live;
      c.addEventListener('change', () => {
        this.prefs[key] = c.checked;
        this.savePrefs();
      });
      l.append(c, el('span', '', label));
      return l;
    };
    opts.append(mk('Microphone', 'mic'), mk('Game sound', 'gameAudio'));
    if (this.me.overlayUrl) opts.append(mk('YAWA ZONE overlay on stream', 'overlay'));
    r.appendChild(opts);
    const btn = this.live ? button('END STREAM', 'kick-stop') : button(this.busy ? 'STARTING…' : 'GO LIVE FROM THIS PHONE', 'primary kick-golive-btn');
    btn.disabled = this.busy;
    btn.addEventListener('click', () => void (this.live ? this.stopNative() : this.startNative()));
    r.appendChild(btn);
    r.appendChild(this.healthEl());
    r.appendChild(el('p', 'kick-note', 'Hold the phone sideways. Android asks to allow screen capture: choose "Entire screen". Turn on Do Not Disturb so notifications stay off your stream. Close this window and keep playing: the stream follows the game. The overlay (alerts, play card) is drawn only into the stream, never on your screen.'));
  }

  /** Refreshes the health line without rebuilding the section (buttons stay put). */
  private updateHealth(): void {
    const cur = this.root.querySelector('.kick-health');
    if (cur) cur.replaceWith(this.healthEl());
  }

  private healthEl(): HTMLElement {
    const h = el('div', 'kick-health');
    if (this.ctx === 'app' && this.native && this.live) {
      const n = this.native;
      const low = n.state === 'live' && n.targetKbps > 0 && n.targetKbps < this.preset().videoKbps * 0.75;
      if (low || n.state === 'reconnecting') h.classList.add('kick-health-struggling');
      h.append(
        el('span', `kick-tag ${n.state === 'live' ? 'kick-tag-live' : 'kick-tag-on'}`, n.state === 'live' ? 'LIVE' : n.state.toUpperCase()),
        el('span', '', `${fmtTime(n.durationMs)} · ${n.sendKbps.toLocaleString()} kbps (target ${n.targetKbps.toLocaleString()}) · ${n.width}×${n.height}${n.fps ? ` · ${n.fps} fps` : ''}`),
      );
      if (n.detail) h.appendChild(el('small', '', `${n.detail}${n.overlay ? ' · overlay on' : ''}`));
      if (low) h.appendChild(el('small', '', 'Your upload is struggling, so the quality was lowered to keep the stream smooth. It climbs back when the connection recovers; Wi-Fi helps.'));
      else if (n.state === 'reconnecting' && n.message) h.appendChild(el('small', '', n.message));
      return h;
    }
    if (this.ctx === 'desktop' && this.live && this.health) {
      const x = this.health;
      h.classList.add(`kick-health-${x.verdict}`);
      h.append(el('span', 'kick-tag kick-tag-live', 'LIVE'), el('span', '', `${fmtTime(x.durationMs)} · ${x.kbps.toLocaleString()} kbps · ${x.dropPct}% dropped · ${x.verdict.toUpperCase()}`), el('small', '', x.advice));
    }
    return h;
  }

  // ---------- desktop: OBS ----------

  private async connectObs(port: number, password: string, remember: boolean): Promise<void> {
    this.prefs.port = Number.isInteger(port) && port > 0 ? port : OBS_DEFAULT_PORT;
    this.prefs.password = password;
    this.prefs.remember = remember;
    this.savePrefs();
    this.obsState = 'connecting';
    this.say('Connecting to OBS…');
    try {
      await this.obs.connect({ port: this.prefs.port, password });
      this.obsState = 'on';
      const st = sampleFromStatus(await this.obs.call('GetStreamStatus'), Date.now());
      this.live = st.active;
      if (this.live) this.startHealth();
      this.say('OBS connected. Next: SET UP OBS FOR ME.', 'ok');
    } catch (err) {
      this.obsState = 'off';
      this.say(err instanceof Error ? err.message : 'Could not reach OBS.', 'error');
    }
  }

  private async ingest(): Promise<{ url: string; key: string } | null> {
    try {
      const k = await this.backend.streamKey();
      if (k === 'needs_streaming') {
        this.me = { ...this.me, streaming: false };
        this.say('Kick needs your permission again: press ALLOW GO LIVE.', 'error');
        return null;
      }
      if (!k) {
        this.say('Kick did not return your stream key. Check that your Kick account can stream (email confirmed), then try again.', 'error');
        return null;
      }
      return k;
    } catch (err) {
      this.say(err instanceof NotConnected ? 'Your Kick connection expired. Connect your channel again.' : 'Could not reach Kick. Try again in a moment.', 'error');
      return null;
    }
  }

  private async setUp(): Promise<void> {
    this.busy = true;
    this.report = [];
    this.render();
    try {
      const ing = await this.ingest();
      if (!ing) return;
      const rep = await setUpObsForKick(this.obs, { ingest: ing, preset: this.preset(), overlayUrl: this.me.overlayUrl ?? null, gameTitles: [document.title, 'Chronicle of CHAGY', 'YAWA ZONE'] }, (t) => this.say(t));
      this.setupDone = true;
      const p = this.preset();
      this.report = [
        `Kick stream address and key: filled in`,
        `Quality: ${p.width}×${p.height} at ${p.fps} fps, ${p.videoKbps.toLocaleString()} kbps CBR, 2 s keyframes, AAC 160 kbps 48 kHz (${rep.encoder === 'x264' ? 'software x264 encoder' : `hardware encoder ${rep.encoder}`})`,
        rep.captureKind
          ? rep.windowFound
            ? 'Game: this browser window is captured'
            : 'Game: in OBS, double-click "YAWA ZONE · game" and pick this browser window'
          : 'Game: add a Window Capture of this browser in OBS (no capture type found)',
        rep.overlay ? 'Overlay: added above the game' : this.me.overlayUrl ? 'Overlay: your OBS has no Browser source; add it by hand with COPY OVERLAY LINK' : 'Overlay: not added',
      ];
      this.say('OBS is ready. Check the preview in OBS, then press GO LIVE.', 'ok');
    } catch (err) {
      this.say(err instanceof ObsError || err instanceof Error ? err.message : 'OBS setup failed.', 'error');
    } finally {
      this.busy = false;
      this.render();
    }
  }

  private async startObs(): Promise<void> {
    this.busy = true;
    this.render();
    try {
      // the key can change on Kick's side; refresh it right before going live
      const ing = await this.ingest();
      if (!ing) return;
      await this.applyChannel();
      await this.obs.call('SetStreamServiceSettings', { streamServiceType: 'rtmp_custom', streamServiceSettings: { server: ing.url, key: ing.key, use_auth: false, bwtest: false } });
      await this.obs.call('StartStream');
      this.live = true;
      this.startHealth();
      this.say('You are live on Kick. Have a great stream!', 'ok');
    } catch (err) {
      this.say(err instanceof Error ? err.message : 'OBS could not start the stream.', 'error');
    } finally {
      this.busy = false;
      this.render();
    }
  }

  private async stopObs(): Promise<void> {
    this.busy = true;
    this.render();
    try {
      await this.obs.call('StopStream');
      this.live = false;
      this.stopHealth();
      this.say('Stream ended. GG!', 'ok');
    } catch (err) {
      this.say(err instanceof Error ? err.message : 'OBS could not stop the stream.', 'error');
    } finally {
      this.busy = false;
      this.render();
    }
  }

  private health: (ReturnType<typeof streamHealth> & { durationMs: number }) | null = null;

  private startHealth(): void {
    if (this.healthTimer) return;
    this.lastSample = null;
    const tick = async (): Promise<void> => {
      if (!this.obs.connected) return;
      try {
        const s = sampleFromStatus(await this.obs.call('GetStreamStatus'), Date.now());
        if (!s.active) {
          this.live = false;
          this.stopHealth();
          this.render();
          return;
        }
        if (this.lastSample) this.health = { ...streamHealth(this.lastSample, s, this.preset()), durationMs: s.durationMs };
        this.lastSample = s;
        this.updateHealth();
      } catch {
        /* the next tick retries */
      }
    };
    void tick();
    this.healthTimer = window.setInterval(() => void tick(), 2000);
  }

  private stopHealth(): void {
    window.clearInterval(this.healthTimer);
    this.healthTimer = 0;
    this.health = null;
  }

  // ---------- Android app: direct ----------

  private async startNative(): Promise<void> {
    this.busy = true;
    this.render();
    try {
      const sup = await KickLive.isSupported();
      if (!sup.supported) {
        this.say(sup.reason ?? 'This phone cannot stream directly (Android 10 or newer is needed).', 'error');
        return;
      }
      if (window.innerHeight > window.innerWidth) {
        this.say('Turn your phone sideways first: the stream keeps the shape the screen has when it starts.', 'error');
        return;
      }
      const ing = await this.ingest();
      if (!ing) return;
      await this.applyChannel();
      const p = this.preset();
      await KickLive.start({
        uri: publishUri(ing.url, ing.key),
        width: p.width,
        height: p.height,
        fps: p.fps,
        videoKbps: p.videoKbps,
        audioKbps: KICK_LIMITS.audioKbps,
        keyframeSec: KICK_LIMITS.keyframeSec,
        sampleRate: KICK_LIMITS.sampleRate,
        mic: this.prefs.mic,
        gameAudio: this.prefs.gameAudio,
        overlayUrl: this.prefs.overlay && this.me.overlayUrl ? phoneOverlay(this.me.overlayUrl) : undefined,
      });
      this.live = true;
      this.say('Going live… Your stream appears on Kick in a few seconds.', 'ok');
    } catch (err) {
      this.say(err instanceof Error && err.message ? err.message : 'The stream could not start.', 'error');
    } finally {
      this.busy = false;
      this.render();
    }
  }

  private async stopNative(): Promise<void> {
    try {
      await KickLive.stop();
    } finally {
      this.live = false;
      this.say('Stream ended. GG!', 'ok');
    }
  }
}

/** The overlay link in its phone layout: only what the game's own screen does not already show. */
export function phoneOverlay(url: string): string {
  const u = new URL(url);
  u.searchParams.set('layout', 'phone');
  return u.href;
}

/** For phone and tablet browsers: where to stream from instead, without breaking the game. */
export function mobileWebNotice(onContinue?: () => void): HTMLElement {
  const box = el('div', 'kick-mobile');
  box.appendChild(el('b', 'kick-mobile-title', 'STREAMING FROM A PHONE BROWSER INTERRUPTS YOUR GAME'));
  box.appendChild(el('p', '', 'To go live, a phone browser has to hand the screen to another streaming app, which pauses or reloads YAWA ZONE mid-run. For a smooth Kick stream, use one of these:'));
  const ul = el('ul');
  const a = el('li');
  a.append(el('strong', '', 'The web version on a computer: '), 'open ');
  const link = el('a', '', SITE_URL.replace('https://', ''));
  link.href = SITE_URL;
  a.append(link, ' and go live with OBS in one click (the game sets OBS up for you).');
  const b = el('li');
  b.append(el('strong', '', 'The YAWA ZONE Android app: '));
  if (ANDROID_APP_URL) {
    const s = el('a', '', 'get the app');
    s.href = ANDROID_APP_URL;
    s.target = '_blank';
    s.rel = 'noopener';
    b.append(s, ' and go live straight from the game, no other apps.');
  } else b.append('coming soon. It goes live straight from the game, no other apps.');
  ul.append(a, b);
  box.appendChild(ul);
  const row = el('div', 'kick-row');
  const copy = button('COPY THE GAME LINK', 'ghost kick-accent');
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(SITE_URL);
      copy.textContent = 'LINK COPIED';
    } catch {
      window.prompt('Open this on your computer:', SITE_URL);
    }
  });
  const guide = el('a', 'kick-guide', 'STREAMER GUIDE');
  guide.href = STREAMER_GUIDE_URL;
  guide.target = '_blank';
  guide.rel = 'noopener';
  row.append(copy, guide);
  if (onContinue) {
    const go = button('CONTINUE ON THIS PHONE');
    go.addEventListener('click', onContinue);
    row.appendChild(go);
  }
  box.appendChild(row);
  box.appendChild(el('p', 'kick-note', 'On this phone you can still connect Kick for chat votes, alerts and the leaderboard; your stream just has to come from a computer or the app.'));
  return box;
}
