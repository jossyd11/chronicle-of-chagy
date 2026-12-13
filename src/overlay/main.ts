import '@fontsource/orbitron/latin-700.css';
import '@fontsource/orbitron/latin-900.css';
import '@fontsource/rajdhani/latin-600.css';
import './overlay.css';
import { OVERLAY_SIM_CHANNEL, type OverlayAlert, type OverlayFeed } from '../core/kick/overlayState';
import { demoFeed } from './demo';
import { KICK_STUDIO } from '../config/brand';

/**
 * The YAWA ZONE GENESIS stream overlay (overlay.html), for OBS as a 1920 × 1080 Browser Source.
 * It mirrors the streamer's game through the Kick Streamer Mode server, using the private key
 * in its link: run stats, the chat vote, alerts, the command strip, top Kicks supporters, the
 * streamer's global rank and a "play the game" card. Transparent everywhere else.
 *
 * ?layout=phone is the version the Android app draws into a phone stream. The phone's screen is
 * captured with the game's own HUD and Kick panel (run stats, chat vote, feed), so this layout
 * keeps only what the screen lacks: the big alerts and the play card, placed clear of the HUD
 * corners, on a stage as wide as the stream (phones are wider than 16:9).
 */

const W = 1920;
const H = 1080;
const POLL_MS = 1500;
/** The game is considered closed when its last update is older than this. */
const STALE_MS = 30_000;
const BIG_ALERT_MS = 4800;
const BIG_KINDS = new Set(['follow', 'sub', 'gift', 'kicks', 'reward', 'rank']);
const FEED_MAX = 5;
const CTA_EVERY_MS = 120_000;
const CTA_SHOW_MS = 20_000;

const q = new URLSearchParams(location.search);
const key = q.get('key') ?? '';
const mode: 'live' | 'sim' | 'demo' = q.has('demo') ? 'demo' : q.has('sim') ? 'sim' : 'live';
const phone = q.get('layout') === 'phone';
/** Parts the phone layout never shows (the captured game screen already has them). */
const PHONE_OFF = new Set(['brand', 'rank', 'stats', 'poll', 'commands', 'supporters']);

const stage = document.getElementById('stage')!;
if (phone) document.documentElement.classList.add('ov-phone');
stage.innerHTML = `
  <div class="ov-brand ov-part" data-part="brand">
    <div class="ov-logo"><span class="ov-glitch" data-text="YAWA ZONE">YAWA ZONE</span><em>GENESIS</em></div>
    <div class="ov-streamer"><span class="ov-live">LIVE</span><b class="ov-name"></b></div>
    <div class="ov-rank" data-part="rank"><span class="ov-rank-n"></span><span class="ov-rank-t">GLOBAL STREAMERS · THIS WEEK</span></div>
  </div>
  <div class="ov-run ov-card ov-part" data-part="stats">
    <div class="ov-label">SCORE</div>
    <div class="ov-score">0</div>
    <div class="ov-meta"><span class="ov-tier"></span><span class="ov-region"></span><span class="ov-time"></span></div>
    <div class="ov-hp"><span>HP</span><i><b></b></i><em class="ov-hp-n"></em></div>
  </div>
  <div class="ov-poll ov-card ov-part" data-part="poll">
    <div class="ov-poll-head"><b>CHAT VOTE</b><span class="ov-poll-time"></span></div>
    <div class="ov-poll-rows"></div>
    <div class="ov-poll-foot">TYPE <b>!1</b> <b>!2</b> <b>!3</b> IN CHAT</div>
  </div>
  <div class="ov-big ov-part" data-part="alerts"><div class="ov-big-in"><div class="ov-big-kind"></div><div class="ov-big-title"></div><div class="ov-big-sub"></div></div></div>
  <ol class="ov-feed ov-part" data-part="alerts"></ol>
  <div class="ov-cmds ov-part" data-part="commands">
    <span class="ov-cmds-lead">CHAT CONTROLS THE ZONE</span>
    <span class="ov-cmd" data-e="heal"><b>!heal</b><i></i></span>
    <span class="ov-cmd" data-e="swarm"><b>!swarm</b><i></i></span>
    <span class="ov-cmd" data-e="power"><b>!power</b><i></i></span>
    <span class="ov-cmds-off"></span>
  </div>
  <div class="ov-sup ov-card ov-part" data-part="supporters">
    <div class="ov-label">TOP <span class="ov-kicks">KICKS</span> SUPPORTERS · WEEK</div>
    <ol class="ov-sup-rows"></ol>
  </div>
  <div class="ov-cta ov-part" data-part="cta">
    <div class="ov-cta-k">PLAY FREE IN YOUR BROWSER</div>
    <div class="ov-cta-t">YAWA ZONE <em>GENESIS</em></div>
    <div class="ov-cta-u"></div>
    <div class="ov-cta-by">BY ${KICK_STUDIO.name} · KICK.COM/${KICK_STUDIO.slug.toUpperCase()}</div>
  </div>
  <div class="ov-msg" hidden></div>`;

const $ = <T extends HTMLElement = HTMLElement>(sel: string): T => stage.querySelector(sel) as T;
const pollRows = $('.ov-poll-rows');
for (let i = 0; i < 3; i++) {
  const r = document.createElement('div');
  r.className = 'ov-poll-row';
  r.innerHTML = '<span class="ov-k"></span><span class="ov-l"></span><span class="ov-v"></span><span class="ov-bar"><i></i></span>';
  r.querySelector('.ov-k')!.textContent = `!${i + 1}`;
  pollRows.appendChild(r);
}

function fit(): void {
  if (phone) {
    // full width, as tall as the stream's shape: the corners stay where the stream's corners are
    const s = innerWidth / W;
    stage.style.height = `${Math.round(innerHeight / s)}px`;
    stage.style.transform = `scale(${s})`;
    stage.style.left = '0px';
    stage.style.top = '0px';
    return;
  }
  const s = Math.min(innerWidth / W, innerHeight / H);
  stage.style.transform = `scale(${s})`;
  stage.style.left = `${(innerWidth - W * s) / 2}px`;
  stage.style.top = `${(innerHeight - H * s) / 2}px`;
}
addEventListener('resize', fit);
fit();

function message(text: string | null): void {
  // setup hints are for the OBS preview; a phone stream would show them to viewers
  if (phone) text = null;
  const m = $('.ov-msg');
  m.hidden = !text;
  m.textContent = text ?? '';
}

function show(part: string, on: boolean): void {
  if (phone && PHONE_OFF.has(part)) on = false;
  stage.querySelectorAll<HTMLElement>(`[data-part="${part}"]`).forEach((el) => el.classList.toggle('ov-hide', !on));
}

const fmtTime = (s: number): string => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

// ---------- alerts ----------

const seen = new Set<string>();
const bigQueue: OverlayAlert[] = [];
let bigBusy = false;
let firstFeed = true;

function playBig(): void {
  if (bigBusy) return;
  const a = bigQueue.shift();
  if (!a) return;
  bigBusy = true;
  const el = $('.ov-big');
  el.className = `ov-big ov-part ov-k-${a.kind}${el.classList.contains('ov-hide') ? ' ov-hide' : ''}`;
  $('.ov-big-kind').textContent = { follow: 'NEW FOLLOWER', sub: 'SUBSCRIBER', gift: 'GIFTED SUBS', kicks: 'KICKS', reward: 'CHANNEL REWARD', rank: 'LEADERBOARD' }[a.kind as string] ?? '';
  $('.ov-big-title').textContent = a.title;
  $('.ov-big-sub').textContent = a.sub;
  void el.offsetWidth;
  el.classList.add('ov-on');
  window.setTimeout(() => {
    el.classList.remove('ov-on');
    window.setTimeout(() => {
      bigBusy = false;
      playBig();
    }, 500);
  }, BIG_ALERT_MS);
}

function feedLine(a: OverlayAlert): void {
  const feed = $('.ov-feed');
  const li = document.createElement('li');
  li.className = `ov-f ov-k-${a.kind}`;
  const b = document.createElement('b');
  b.textContent = a.title;
  const s = document.createElement('span');
  s.textContent = a.sub;
  li.append(b, s);
  feed.prepend(li);
  while (feed.children.length > FEED_MAX) feed.lastElementChild!.remove();
  window.setTimeout(() => li.classList.add('ov-out'), 9000);
  window.setTimeout(() => li.remove(), 9600);
}

function takeAlerts(list: OverlayAlert[]): void {
  const now = Date.now();
  for (const a of list) {
    if (seen.has(a.id)) continue;
    seen.add(a.id);
    // on first load only very recent alerts play (no replay of old ones after an OBS restart)
    if (firstFeed && now - a.at > 8000) continue;
    if (BIG_KINDS.has(a.kind)) bigQueue.push(a);
    else feedLine(a);
  }
  if (bigQueue.length > 6) bigQueue.splice(0, bigQueue.length - 6);
  firstFeed = false;
  playBig();
}

// ---------- rendering ----------

let lastScore = -1;
let siteText = '';

function render(f: OverlayFeed): void {
  const s = f.state;
  const fresh = !!s && Date.now() - s.at < STALE_MS;
  const sh = s?.show;
  $('.ov-name').textContent = f.streamer.name;
  $('.ov-live').hidden = !f.live;
  const rank = $('.ov-rank');
  rank.hidden = !f.rank;
  if (f.rank) $('.ov-rank-n').textContent = `#${f.rank.rank}`;
  show('rank', !!f.rank && (sh?.rank ?? true));

  const run = fresh ? s!.run : null;
  show('stats', !!run && (sh?.stats ?? true));
  if (run) {
    if (run.score !== lastScore) {
      const sc = $('.ov-score');
      sc.textContent = run.score.toLocaleString('en-US');
      if (lastScore >= 0 && run.score > lastScore) {
        sc.classList.remove('ov-bump');
        void sc.offsetWidth;
        sc.classList.add('ov-bump');
      }
      lastScore = run.score;
    }
    $('.ov-tier').textContent = `TIER ${run.tier}`;
    $('.ov-region').textContent = run.region;
    $('.ov-time').textContent = fmtTime(run.seconds);
    const hp = Math.max(0, Math.min(100, run.hp));
    ($('.ov-hp b') as HTMLElement).style.width = `${hp}%`;
    $('.ov-hp').classList.toggle('ov-low', hp <= 30);
    $('.ov-hp-n').textContent = String(Math.round(hp));
  }

  const poll = fresh ? s!.poll : null;
  show('poll', !!poll && (sh?.poll ?? true));
  if (poll) {
    $('.ov-poll-time').textContent = `${poll.secondsLeft}s · ${poll.total} VOTE${poll.total === 1 ? '' : 'S'}`;
    const max = Math.max(1, ...poll.options.map((o) => o.votes));
    pollRows.querySelectorAll<HTMLElement>('.ov-poll-row').forEach((row, i) => {
      const o = poll.options[i];
      row.hidden = !o;
      if (!o) return;
      row.querySelector('.ov-l')!.textContent = o.label;
      row.querySelector('.ov-v')!.textContent = String(o.votes);
      (row.querySelector('.ov-bar i') as HTMLElement).style.width = `${Math.round((o.votes / max) * 100)}%`;
      row.classList.toggle('ov-lead', o.votes === max && o.votes > 0);
    });
  }

  show('alerts', sh?.alerts ?? true);
  if (s && fresh) takeAlerts(s.alerts);

  show('commands', fresh && !!run && (sh?.commands ?? true));
  if (s) {
    const off = !s.chatOn;
    $('.ov-cmds').classList.toggle('ov-paused', off);
    $('.ov-cmds-off').textContent = s.daily ? 'DAILY CHALLENGE · CHAT EFFECTS OFF' : off ? 'CHAT EFFECTS PAUSED' : 'VOTE !1 !2 !3';
    for (const e of ['heal', 'swarm', 'power'] as const) {
      const el = stage.querySelector(`.ov-cmd[data-e="${e}"]`) as HTMLElement;
      const cd = s.cooldowns[e];
      el.classList.toggle('ov-ready', !off && cd <= 0);
      el.querySelector('i')!.textContent = off ? '' : cd > 0 ? `${cd}s` : 'READY';
    }
  }

  const sup = $('.ov-sup-rows');
  show('supporters', f.supporters.length > 0 && (sh?.supporters ?? true));
  const supKey = f.supporters.map((x) => `${x.name}:${x.amount}`).join('|');
  if (sup.dataset.k !== supKey) {
    sup.dataset.k = supKey;
    sup.textContent = '';
    f.supporters.slice(0, 5).forEach((x, i) => {
      const li = document.createElement('li');
      const n = document.createElement('span');
      n.textContent = `${i + 1}. ${x.name}`;
      const a = document.createElement('b');
      a.textContent = x.amount.toLocaleString('en-US');
      li.append(n, a);
      sup.appendChild(li);
    });
  }

  siteText = f.site.replace(/^https?:\/\//, '');
  $('.ov-cta-u').textContent = siteText;
  ctaAllowed = sh?.cta ?? true;
  updateCta();
}

let ctaAllowed = true;
const start = Date.now();
function updateCta(): void {
  const t = (Date.now() - start + CTA_EVERY_MS - 12_000) % CTA_EVERY_MS;
  show('cta', ctaAllowed && !!siteText && t < CTA_SHOW_MS && !(phone && bigBusy));
}
window.setInterval(updateCta, 1000);

// ---------- feeds ----------

async function pollLive(): Promise<void> {
  let wait = POLL_MS;
  try {
    const r = await fetch(`/api/kick/overlay?key=${encodeURIComponent(key)}`, { cache: 'no-store' });
    if (r.status === 404) {
      message('This overlay link was replaced or disconnected. Copy the new link from Streamer Mode in the game.');
      wait = 15_000;
    } else if (r.ok) {
      message(null);
      render((await r.json()) as OverlayFeed);
    } else wait = 5000;
  } catch {
    wait = 5000;
  }
  window.setTimeout(() => void pollLive(), wait);
}

if (mode === 'demo') {
  const d = demoFeed();
  window.setInterval(() => render(d.next()), 1000);
  render(d.next());
} else if (mode === 'sim') {
  if (typeof BroadcastChannel === 'function') new BroadcastChannel(OVERLAY_SIM_CHANNEL).onmessage = (e) => render(e.data as OverlayFeed);
  message('Simulator: open the game with ?kicksim in another tab of this browser.');
  window.setTimeout(() => message(null), 6000);
} else if (!/^[A-Za-z0-9_-]{20,64}$/.test(key)) {
  message(`Add your private overlay link: in the game, open KICK STREAMERS and press COPY OVERLAY LINK. Setup help: ${location.host}/streamers/`);
} else void pollLive();
