import { asCollectionStats, type Activity, type Attribution } from '../../core/solana/me';
import { featureOn, parseSolanaSwitch, type SolanaPlatform } from '../../core/solana/solanaSwitch';
import { statsLine, wallRow } from '../../core/solana/wall';
import './legionWall.css';

/**
 * The Legion Wall ticker (W1 of docs/SOLANA_INTEGRATION_SPEC.md): the community's recent sales and listings and the
 * floor price, on the title screen. Read-only, no wallet, and only when the site's `solana-switch.json` says so
 * (SOL-R12). Never built on Playgama (app.ts does not start it there, and `featureOn` refuses it again).
 * Magic Eden is credited and linked (SOL-R7). Everything is set with `textContent`; the server has already shortened
 * addresses and limited images to https, and this shows no images at all (that would tell a third party who is looking).
 */

export interface WallOptions {
  platform: SolanaPlatform;
  /** `''` for the site's own origin; the full site URL inside the Android app. */
  base: string;
  /** May the attribution link open a new tab? (`HOST.externalLinks`) */
  externalLinks: boolean;
}

const REFRESH_MS = 60_000;
const SWITCH_RECHECK_MS = 5 * 60_000;
const FAILS_BEFORE_HIDING = 3;

interface ActivitiesBody { ok: boolean; items: Activity[]; attribution: Attribution }
interface StatsBody { ok: boolean; stats: unknown }

async function getJson(url: string, ms = 6000): Promise<unknown> {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms), credentials: 'omit', cache: 'no-cache' });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

export async function startLegionWall(opt: WallOptions): Promise<(() => void) | null> {
  const readSwitch = async () => {
    try {
      return parseSolanaSwitch(await getJson(`${opt.base}/solana-switch.json`));
    } catch {
      return parseSolanaSwitch(null); // unreadable means off
    }
  };
  if (!featureOn(await readSwitch(), 'ticker', opt.platform)) return null;
  const title = document.getElementById('title');
  if (!title) return null;

  const root = document.createElement('section');
  root.className = 'legion-wall';
  root.setAttribute('aria-label', 'Legion Wall: recent community activity');
  root.hidden = true;
  const head = document.createElement('div');
  head.className = 'lw-head';
  const heading = document.createElement('span');
  heading.className = 'lw-title';
  heading.textContent = 'LEGION WALL';
  head.append(heading);
  const stats = document.createElement('div');
  stats.className = 'lw-stats';
  const list = document.createElement('ul');
  const foot = document.createElement('div');
  foot.className = 'lw-foot';
  root.append(head, stats, list, foot);
  title.append(root);

  let timer = 0;
  let fails = 0;
  let lastSwitchCheck = Date.now();
  let stopped = false;

  const stop = (): void => {
    stopped = true;
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('resize', onResize);
    root.remove();
  };

  const refresh = async (): Promise<void> => {
    if (stopped || document.hidden || title.classList.contains('hidden') || title.hidden) return;
    if (Date.now() - lastSwitchCheck > SWITCH_RECHECK_MS) {
      lastSwitchCheck = Date.now();
      if (!featureOn(await readSwitch(), 'ticker', opt.platform)) { stop(); return; }
    }
    try {
      const [a, s] = await Promise.all([getJson(`${opt.base}/api/solana/activities?limit=6`) as Promise<ActivitiesBody>, getJson(`${opt.base}/api/solana/stats`).catch(() => null) as Promise<StatsBody | null>]);
      if (!a.ok || !Array.isArray(a.items)) throw new Error('bad body');
      fails = 0;
      const now = Math.floor(Date.now() / 1000);
      list.replaceChildren(...a.items.slice(0, 6).map((it) => {
        const r = wallRow(it, now);
        const li = document.createElement('li');
        li.className = r.kind;
        const k = document.createElement('span');
        k.className = 'lw-k';
        k.textContent = r.label;
        const d = document.createElement('span');
        d.textContent = r.detail;
        const t = document.createElement('span');
        t.className = 'lw-t';
        t.textContent = r.ago;
        li.append(k, d, t);
        return li;
      }));
      const st = s && s.ok ? asCollectionStats(s.stats) : null;
      stats.textContent = st ? statsLine(st) : '';
      foot.replaceChildren();
      const link = document.createElement('a');
      link.textContent = a.attribution.text;
      // only a Magic Eden marketplace address, whatever the server says
      link.href = /^https:\/\/magiceden\.io(\/|$)/.test(a.attribution.url) ? a.attribution.url : 'https://magiceden.io';
      if (opt.externalLinks) { link.target = '_blank'; link.rel = 'noopener noreferrer'; }
      foot.append(link);
      root.classList.remove('stale');
      root.hidden = a.items.length === 0;
      root.classList.remove('no-room');
      onResize();
    } catch {
      fails++;
      root.classList.add('stale');
      if (fails >= FAILS_BEFORE_HIDING) root.hidden = true; // the game is the same without it
    }
  };

  /** The wall is a guest on the title screen: if it would cover the menu or the daily panel (a very small window), it hides. */
  const fits = (): boolean => {
    if (root.hidden) return true;
    const r = root.getBoundingClientRect();
    // the menu's own box is wider than its buttons, so test the buttons and links, not the container
    const others = [...title.querySelectorAll('.menu button, .menu a, .menu .eco-row, .daily-panel')];
    return !others.some((e) => {
      const o = e.getBoundingClientRect();
      return o.width > 0 && o.height > 0 && r.left < o.right && r.right > o.left && r.top < o.bottom && r.bottom > o.top;
    });
  };
  const onResize = (): void => {
    root.classList.remove('no-room'); // measure it as if shown
    if (!fits()) root.classList.add('no-room');
  };
  window.addEventListener('resize', onResize);

  const onVisible = (): void => { if (!document.hidden) void refresh(); };
  document.addEventListener('visibilitychange', onVisible);
  timer = window.setInterval(() => void refresh(), REFRESH_MS);
  void refresh();
  return stop;
}
