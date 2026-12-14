import { COMMAND_HELP } from '../../core/kick/commands';
import { INTENSITIES, type Intensity } from '../../core/kick/effects';
import type { BoardRow } from '../../core/kick/leaderboard';
import type { OverlayShow } from '../../core/kick/overlayState';
import type { KickBackend, KickMe } from './backend';
import { KICK_STUDIO, STREAMER_GUIDE_URL } from '../../config/brand';
import { GoLive, mobileWebNotice } from '../stream/GoLive';
import type { StreamContext } from '../stream/device';

export interface PanelSettings {
  effects: boolean;
  votes: boolean;
  chat: boolean;
  intensity: Intensity;
  show: OverlayShow;
}

export interface PanelActions {
  connect(): void;
  disconnect(): void;
  settings(s: PanelSettings): void;
  /** Toggles "stop all chat effects"; returns the new stopped state. */
  stopAll(): boolean;
  rewards(action: 'install' | 'remove'): Promise<boolean | null>;
  resetOverlay(): Promise<string | null>;
}

const SHOW_LABELS: [keyof OverlayShow, string][] = [
  ['alerts', 'ALERTS'],
  ['poll', 'CHAT VOTE'],
  ['stats', 'RUN STATS'],
  ['commands', 'COMMANDS'],
  ['supporters', 'TOP SUPPORTERS'],
  ['rank', 'GLOBAL RANK'],
  ['cta', 'PLAY CARD'],
];

const ERRORS: Record<string, string> = {
  denied: 'Kick sign-in was cancelled.',
  expired: 'The sign-in took too long. Please try again.',
  not_configured: 'Streamer Mode is not set up on this site yet.',
  kick: 'Kick did not answer. Please try again in a minute.',
};

/**
 * The Streamer Mode window (title menu → KICK STREAMERS, and the pause menu): connect Kick,
 * chat settings, the stop switch, channel rewards, the OBS overlay link, and the global
 * streamers leaderboard. A modal overlay like DocPages: Escape and the Android back close it.
 */
export class StreamerPanel {
  private readonly root: HTMLElement;
  private readonly card: HTMLElement;
  private opener: HTMLElement | null = null;
  private me: KickMe = { connected: false };
  private scope: 'live' | 'week' | 'season' = 'week';
  private boardTimer = 0;
  private readonly goLive: GoLive;
  private gateDismissed = false;

  constructor(private readonly backend: KickBackend, private settings: PanelSettings, private readonly configured: boolean, private readonly links: boolean, private readonly act: PanelActions, private readonly ctx: StreamContext = 'desktop') {
    this.root = document.createElement('div');
    this.root.id = 'kick-panel';
    this.root.dataset.overlay = '';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', 'Kick Streamer Mode');
    this.root.hidden = true;
    this.root.innerHTML = `
      <div class="kick-card">
        <header class="kick-head">
          <div><div class="kick-kicker"><span class="kick-logo">KICK</span> STREAMER MODE</div><h2>YAWA ZONE <em>GENESIS</em></h2></div>
          <div class="kick-head-actions"><a class="kick-guide" href="${STREAMER_GUIDE_URL}" target="_blank" rel="noopener">STREAMER GUIDE</a><button type="button" class="ghost kick-close" aria-label="Close">CLOSE</button></div>
        </header>
        <div class="kick-gate" hidden></div>
        <p class="kick-error" hidden></p>
        <section class="kick-account"></section>
        <section class="kick-controls" hidden>
          <div class="kick-golive-slot"></div>
          <h3>CHAT CONTROL</h3>
          <div class="kick-row">
            <button type="button" class="ghost" data-k="effects"></button>
            <button type="button" class="ghost" data-k="votes"></button>
            <button type="button" class="ghost" data-k="intensity"></button>
            <button type="button" class="ghost" data-k="chat"></button>
          </div>
          <button type="button" class="kick-stop" data-k="stop">STOP ALL CHAT EFFECTS</button>
          <p class="kick-help"></p>
          <h3>CHANNEL POINT REWARDS</h3>
          <div class="kick-row"><button type="button" class="ghost" data-k="rewards"></button><span class="kick-note" data-k="rewards-note"></span></div>
          <h3>OBS OVERLAY</h3>
          <div class="kick-row">
            <button type="button" class="ghost kick-accent" data-k="copy">COPY OVERLAY LINK</button>
            <button type="button" class="ghost" data-k="reset">NEW LINK</button>
          </div>
          <p class="kick-note">In OBS, add a Browser source, paste the link and set 1920 × 1080. Keep the link private: anyone with it sees your overlay.</p>
          <div class="kick-chips" data-k="show"></div>
        </section>
        <section class="kick-studio"></section>
        <section class="kick-board">
          <div class="kick-board-head">
            <h3>GLOBAL STREAMERS LEADERBOARD</h3>
            <div class="kick-tabs" role="tablist">
              <button type="button" class="ghost" data-k="tab-live" role="tab">LIVE NOW</button>
              <button type="button" class="ghost" data-k="tab-week" role="tab">THIS WEEK</button>
              <button type="button" class="ghost" data-k="tab-season" role="tab">SEASON</button>
            </div>
          </div>
          <ol class="kick-rows"><li class="kick-empty">Loading…</li></ol>
          <p class="kick-note kick-week"></p>
        </section>
      </div>`;
    this.card = this.root.querySelector('.kick-card')!;
    this.goLive = new GoLive(backend, ctx);
    this.root.querySelector('.kick-golive-slot')!.appendChild(this.goLive.root);
    document.body.appendChild(this.root);
    this.root.querySelector('.kick-close')!.addEventListener('click', () => this.close());
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.close();
    });
    this.wireControls();
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key !== 'Escape' || this.root.hidden) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        this.close();
      },
      true,
    );
    window.addEventListener('chagy:overlay-closed', () => {
      if (this.root.hidden) this.afterClose();
    });
    this.addMenuButtons();
    this.render();
    void this.refreshTitleTicker();
    window.setInterval(() => void this.refreshTitleTicker(), 60_000);
  }

  // ---------- open / close ----------

  open(): void {
    if (!this.root.hidden) return;
    this.opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.root.hidden = false;
    this.showGate();
    (this.root.querySelector('.kick-close') as HTMLElement).focus();
    void this.loadBoard();
    window.clearInterval(this.boardTimer);
    this.boardTimer = window.setInterval(() => void this.loadBoard(), 20_000);
  }

  close(): void {
    if (this.root.hidden) return;
    this.root.hidden = true;
    this.afterClose();
  }

  private afterClose(): void {
    window.clearInterval(this.boardTimer);
    this.opener?.focus();
    this.opener = null;
  }

  showError(reason: string): void {
    const p = this.root.querySelector('.kick-error') as HTMLElement;
    p.textContent = ERRORS[reason] ?? 'Something went wrong connecting to Kick. Please try again.';
    p.hidden = false;
  }

  /** Scrolls the GO LIVE section into view (after the streamer allowed it on Kick). */
  focusGoLive(): void {
    this.goLive.root.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  /** Phone and tablet browsers: say first where streaming works without breaking the game. */
  private showGate(): void {
    const gate = this.root.querySelector('.kick-gate') as HTMLElement;
    const on = this.ctx === 'mobile-web' && !this.gateDismissed;
    this.card.classList.toggle('kick-gated', on);
    gate.hidden = !on;
    if (!on) return;
    gate.textContent = '';
    gate.appendChild(
      mobileWebNotice(() => {
        this.gateDismissed = true;
        this.showGate();
      }),
    );
  }

  setMe(me: KickMe): void {
    this.me = me;
    this.goLive.setMe(me);
    if (me.connected) (this.root.querySelector('.kick-error') as HTMLElement).hidden = true;
    this.render();
  }

  // ---------- menu buttons ----------

  private addMenuButtons(): void {
    const make = (id: string): HTMLButtonElement => {
      const b = document.createElement('button');
      b.id = id;
      b.type = 'button';
      b.className = 'ghost kick-menu-btn';
      b.innerHTML = `<span class="kick-logo">KICK</span> STREAMERS`;
      b.addEventListener('click', () => this.open());
      return b;
    };
    document.querySelector('#title .menu .row')?.appendChild(make('btn-kick'));
    const pauseLinks = document.querySelector('#pause .doc-links');
    pauseLinks?.parentElement?.insertBefore(make('btn-kick2'), pauseLinks);
    const docs = document.querySelector('#title .doc-links');
    if (docs) {
      const a = document.createElement('a');
      a.href = STREAMER_GUIDE_URL;
      a.target = '_blank';
      a.rel = 'noopener';
      a.className = 'kick-guide-link';
      a.textContent = 'STREAMER GUIDE';
      docs.appendChild(a);
    }
    const ticker = document.createElement('div');
    ticker.id = 'kick-ticker';
    ticker.hidden = true;
    document.querySelector('#title .menu')?.appendChild(ticker);
  }

  private async refreshTitleTicker(): Promise<void> {
    const t = document.getElementById('kick-ticker');
    if (!t) return;
    const title = document.getElementById('title');
    if (title?.hidden) return;
    const b = await this.backend.leaderboard('live');
    const live = b?.rows.filter((r) => r.live || r.active) ?? [];
    t.hidden = live.length === 0;
    if (!live.length) return;
    t.textContent = '';
    const dot = document.createElement('span');
    dot.className = 'kick-dot';
    const txt = document.createElement('span');
    txt.textContent = `${live.length} STREAMER${live.length > 1 ? 'S' : ''} IN THE ZONE NOW · ${live.slice(0, 3).map((r) => r.name).join(' · ')}`;
    t.append(dot, txt);
  }

  // ---------- controls ----------

  private btn(k: string): HTMLButtonElement {
    return this.root.querySelector(`[data-k="${k}"]`) as HTMLButtonElement;
  }

  private wireControls(): void {
    const save = (): void => {
      this.act.settings({ ...this.settings, show: { ...this.settings.show } });
      this.render();
    };
    this.btn('effects').addEventListener('click', () => { this.settings.effects = !this.settings.effects; save(); });
    this.btn('votes').addEventListener('click', () => { this.settings.votes = !this.settings.votes; save(); });
    this.btn('chat').addEventListener('click', () => { this.settings.chat = !this.settings.chat; save(); });
    this.btn('intensity').addEventListener('click', () => {
      this.settings.intensity = INTENSITIES[(INTENSITIES.indexOf(this.settings.intensity) + 1) % INTENSITIES.length];
      save();
    });
    this.btn('stop').addEventListener('click', () => {
      const stopped = this.act.stopAll();
      this.btn('stop').classList.toggle('on', stopped);
      this.btn('stop').textContent = stopped ? 'CHAT EFFECTS STOPPED · TAP TO RESUME' : 'STOP ALL CHAT EFFECTS';
    });
    this.btn('rewards').addEventListener('click', async () => {
      const b = this.btn('rewards');
      b.disabled = true;
      const installed = await this.act.rewards(this.me.rewardsInstalled ? 'remove' : 'install');
      b.disabled = false;
      if (installed !== null) this.me = { ...this.me, rewardsInstalled: installed };
      else this.note('rewards-note', 'Kick did not accept that. Check that your channel has channel points.');
      this.render();
    });
    this.btn('copy').addEventListener('click', () => void this.copyOverlay());
    this.btn('reset').addEventListener('click', async () => {
      const url = await this.act.resetOverlay();
      if (url) {
        this.me = { ...this.me, overlayUrl: url };
        this.btn('copy').textContent = 'NEW LINK READY · COPY';
      }
    });
    for (const sc of ['live', 'week', 'season'] as const) this.btn(`tab-${sc}`).addEventListener('click', () => { this.scope = sc; void this.loadBoard(); this.render(); });
    const chips = this.root.querySelector('[data-k="show"]')!;
    for (const [k, label] of SHOW_LABELS) {
      const c = document.createElement('button');
      c.type = 'button';
      c.className = 'kick-chip';
      c.dataset.show = k;
      c.textContent = label;
      c.addEventListener('click', () => { this.settings.show[k] = !this.settings.show[k]; save(); });
      chips.appendChild(c);
    }
  }

  private note(k: string, text: string): void {
    const n = this.root.querySelector(`[data-k="${k}"]`);
    if (n) n.textContent = text;
  }

  private async copyOverlay(): Promise<void> {
    const url = this.me.overlayUrl;
    const b = this.btn('copy');
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      b.textContent = 'COPIED · PASTE INTO OBS';
    } catch {
      window.prompt('Copy your overlay link:', url);
    }
    window.setTimeout(() => (b.textContent = 'COPY OVERLAY LINK'), 3000);
  }

  // ---------- rendering ----------

  private render(): void {
    this.renderStudio();
    const acc = this.root.querySelector('.kick-account') as HTMLElement;
    acc.textContent = '';
    const me = this.me;
    if (!this.configured) {
      const p = document.createElement('p');
      p.className = 'kick-note';
      p.textContent = 'Streamer Mode is not switched on for this site yet. The leaderboard below still works.';
      acc.appendChild(p);
    } else if (!me.connected) {
      const p = document.createElement('p');
      p.className = 'kick-pitch';
      p.textContent = 'Stream YAWA ZONE GENESIS on Kick and let your chat in: votes, swarms, heals, supply drops, channel point rewards, alerts that hit the game, and a themed OBS overlay. Every run counts on the global streamers leaderboard.';
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'primary kick-connect';
      b.innerHTML = '<span class="kick-logo">KICK</span> CONNECT YOUR CHANNEL';
      b.addEventListener('click', () => this.act.connect());
      const fine = document.createElement('p');
      fine.className = 'kick-note';
      fine.textContent = 'Your stream key is only read if you turn on GO LIVE, and then only to set up your own OBS or phone. Disconnect any time.';
      const guide = document.createElement('p');
      guide.className = 'kick-note';
      guide.append('New to streaming? ');
      const a = document.createElement('a');
      a.href = STREAMER_GUIDE_URL;
      a.target = '_blank';
      a.rel = 'noopener';
      a.textContent = 'Follow the step-by-step streamer guide';
      guide.append(a, ' (OBS setup, overlay, chat commands, tips).');
      acc.append(p, b, fine, guide);
    } else {
      const who = document.createElement('div');
      who.className = 'kick-who';
      if (me.user?.avatar) {
        const img = document.createElement('img');
        img.src = me.user.avatar;
        img.alt = '';
        img.referrerPolicy = 'no-referrer';
        who.appendChild(img);
      }
      const t = document.createElement('div');
      const name = document.createElement('b');
      name.textContent = me.user?.name ?? 'Streamer';
      const line = document.createElement('span');
      line.className = me.live ? 'kick-live' : '';
      line.textContent = `${me.live ? 'LIVE ON KICK' : 'OFFLINE'}${me.rank ? ` · #${me.rank.rank} OF ${me.rank.of} THIS WEEK` : ''}${this.backend.sim ? ' · SIMULATOR' : ''}`;
      t.append(name, line);
      const out = document.createElement('button');
      out.type = 'button';
      out.className = 'ghost';
      out.textContent = 'DISCONNECT';
      out.addEventListener('click', () => this.act.disconnect());
      who.append(t, out);
      acc.appendChild(who);
    }
    const controls = this.root.querySelector('.kick-controls') as HTMLElement;
    controls.hidden = !me.connected;
    const s = this.settings;
    this.btn('effects').textContent = `CHAT EFFECTS: ${s.effects ? 'ON' : 'OFF'}`;
    this.btn('votes').textContent = `CHAT VOTES: ${s.votes ? 'ON' : 'OFF'}`;
    this.btn('intensity').textContent = `INTENSITY: ${s.intensity.toUpperCase()}`;
    this.btn('chat').textContent = `POST TO CHAT: ${s.chat ? 'ON' : 'OFF'}`;
    (this.root.querySelector('.kick-help') as HTMLElement).textContent = `Viewers type ${COMMAND_HELP}. Never in a Daily Challenge.`;
    this.btn('rewards').textContent = me.rewardsInstalled ? 'REMOVE GAME REWARDS' : 'ADD GAME REWARDS';
    this.note('rewards-note', me.rewardsInstalled ? 'Swarm · Heal · Supply drop are on your channel. Refunded outside a run.' : 'Adds Swarm (500) · Heal (300) · Supply drop (400).');
    this.btn('copy').disabled = !me.overlayUrl;
    this.root.querySelectorAll<HTMLElement>('.kick-chip').forEach((c) => c.classList.toggle('on', !!s.show[c.dataset.show as keyof OverlayShow]));
    for (const sc of ['live', 'week', 'season'] as const) {
      this.btn(`tab-${sc}`).classList.toggle('on', this.scope === sc);
      this.btn(`tab-${sc}`).setAttribute('aria-selected', String(this.scope === sc));
    }
  }

  private async loadBoard(): Promise<void> {
    const list = this.root.querySelector('.kick-rows') as HTMLElement;
    const b = await this.backend.leaderboard(this.scope);
    list.textContent = '';
    const rows = b?.rows ?? [];
    if (!b) list.appendChild(this.empty('The leaderboard is not reachable right now.'));
    else if (!rows.length) list.appendChild(this.empty(this.scope === 'live' ? 'No streamers in the zone right now. Be the first.' : this.scope === 'season' ? (b.season?.id ? 'No streamer runs this season yet. Set the first record.' : 'Season 1 has not started yet.') : 'No streamer runs this week yet. Set the first record.'));
    for (const r of rows) list.appendChild(this.row(r));
    const week = this.root.querySelector('.kick-week') as HTMLElement;
    week.textContent = !b ? '' : this.scope === 'season' && b.season ? (b.season.id ? `Season ${b.season.id} · ${b.season.daysLeft} days left · best run of the season · streamer-reported scores` : 'Season 1 has not started yet') : `Week ${b.week.split('-W')[1]} · resets Monday 00:00 UTC · streamer-reported scores`;
    this.card.classList.toggle('kick-has-board', rows.length > 0);
  }

  private empty(text: string): HTMLElement {
    const li = document.createElement('li');
    li.className = 'kick-empty';
    li.textContent = text;
    return li;
  }

  /** The studio's Kick channel: an invitation to follow (never required), and the CREW badge it earns. */
  private renderStudio(): void {
    const box = this.root.querySelector('.kick-studio') as HTMLElement;
    box.textContent = '';
    const h = document.createElement('h3');
    h.textContent = 'JOIN THE CREW';
    const p = document.createElement('p');
    p.className = 'kick-note';
    if (this.me.followsStudio) {
      p.textContent = `You follow ${KICK_STUDIO.name}, the studio behind YAWA ZONE. Your CREW badge shows next to your name on the global leaderboard.`;
      box.append(h, p);
      return;
    }
    p.textContent = `Follow ${KICK_STUDIO.name} on Kick, the studio behind YAWA ZONE: game updates, new seasons and streams of the game. Streamers who follow get a CREW badge next to their name on the global leaderboard.`;
    box.append(h, p);
    if (this.links) {
      const a = document.createElement('a');
      a.className = 'primary kick-connect kick-follow';
      a.href = KICK_STUDIO.url;
      a.target = '_blank';
      a.rel = 'noopener';
      a.innerHTML = '<span class="kick-logo">KICK</span>';
      a.append(` FOLLOW ${KICK_STUDIO.name}`);
      box.appendChild(a);
    } else {
      const t = document.createElement('p');
      t.className = 'kick-note';
      t.textContent = `kick.com/${KICK_STUDIO.slug}`;
      box.appendChild(t);
    }
  }

  private row(r: BoardRow): HTMLElement {
    const li = document.createElement('li');
    li.className = `kick-r${r.userId === this.me.user?.id ? ' kick-me' : ''}${r.rank <= 3 && r.best > 0 ? ` kick-top${r.rank}` : ''}`;
    const rank = document.createElement('span');
    rank.className = 'kick-rank';
    rank.textContent = r.best > 0 ? `#${r.rank}` : '·';
    const av = document.createElement('span');
    av.className = 'kick-av';
    if (r.avatar) {
      const img = document.createElement('img');
      img.src = r.avatar;
      img.alt = '';
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      av.appendChild(img);
    } else av.textContent = r.name.slice(0, 1).toUpperCase();
    const name = document.createElement(this.links && r.slug ? 'a' : 'span');
    name.className = 'kick-name';
    name.textContent = r.name;
    if (name instanceof HTMLAnchorElement) {
      name.href = `https://kick.com/${encodeURIComponent(r.slug)}`;
      name.target = '_blank';
      name.rel = 'noopener noreferrer';
    }
    const tag = document.createElement('span');
    tag.className = `kick-tag${r.live ? ' kick-tag-live' : r.active ? ' kick-tag-on' : ''}`;
    tag.textContent = r.live ? 'LIVE' : r.active ? 'IN GAME' : '';
    const best = document.createElement('span');
    best.className = 'kick-best';
    best.textContent = r.best > 0 ? r.best.toLocaleString() : '—';
    const sub = document.createElement('span');
    sub.className = 'kick-sub';
    sub.textContent = [r.best > 0 ? `T${r.tier}${r.region ? ` · ${r.region}` : ''}` : 'no run yet', r.current !== null ? `NOW ${r.current.toLocaleString()}` : ''].filter(Boolean).join(' · ');
    if (r.crew) {
      const crew = document.createElement('span');
      crew.className = 'kick-crew';
      crew.title = `Follows ${KICK_STUDIO.name} on Kick`;
      crew.textContent = 'CREW';
      name.append(' ', crew);
    }
    li.append(rank, av, name, tag, best, sub);
    return li;
  }
}
