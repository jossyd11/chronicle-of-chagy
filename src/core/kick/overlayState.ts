import type { EffectKind } from './kickTypes';
import { cleanLabel, cleanText } from './names';

/**
 * What the OBS overlay (overlay.html) shows. The streamer's game sends it to the server every
 * couple of seconds; the overlay polls it with its private key. The server cleans it with
 * sanitizeOverlayState() before storing, so the overlay can trust its shape.
 */

/** The BroadcastChannel that carries the simulator's overlay feed (?kicksim → overlay.html?sim). */
export const OVERLAY_SIM_CHANNEL = 'yzg-kick-sim';

export type AlertKind = 'follow' | 'sub' | 'gift' | 'kicks' | 'reward' | 'effect' | 'vote' | 'rank' | 'refund';

export interface OverlayAlert {
  id: string;
  kind: AlertKind;
  /** Main line, e.g. "NEW FOLLOWER". */
  title: string;
  /** Second line, e.g. "@name joined the zone". */
  sub: string;
  at: number;
}

export interface OverlayPoll {
  options: { label: string; votes: number }[];
  secondsLeft: number;
  total: number;
}

export interface OverlayRun {
  playing: boolean;
  score: number;
  tier: number;
  region: string;
  hp: number;
  seconds: number;
}

/** Which overlay parts the streamer shows (panel toggles). */
export interface OverlayShow {
  alerts: boolean;
  poll: boolean;
  stats: boolean;
  commands: boolean;
  supporters: boolean;
  rank: boolean;
  cta: boolean;
}

export const DEFAULT_SHOW: OverlayShow = { alerts: true, poll: true, stats: true, commands: true, supporters: true, rank: true, cta: true };

export interface OverlayState {
  v: 1;
  at: number;
  chatOn: boolean;
  daily: boolean;
  run: OverlayRun | null;
  poll: OverlayPoll | null;
  /** Seconds until each chat command is ready again. */
  cooldowns: Record<EffectKind, number>;
  alerts: OverlayAlert[];
  show: OverlayShow;
}

/** What the overlay endpoint returns: the game's state plus server-side extras. */
export interface OverlayFeed {
  state: OverlayState | null;
  streamer: { name: string; slug: string; avatar: string };
  live: boolean;
  rank: { rank: number; best: number; of: number } | null;
  supporters: { name: string; amount: number }[];
  site: string;
}

const ALERT_KINDS: readonly AlertKind[] = ['follow', 'sub', 'gift', 'kicks', 'reward', 'effect', 'vote', 'rank', 'refund'];
const MAX_ALERTS = 8;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' ? (v as Obj) : {});
const n = (v: unknown, max: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.round(v))) : 0);
const b = (v: unknown, dflt: boolean): boolean => (typeof v === 'boolean' ? v : dflt);

/** Keeps only known fields, in range, as plain text. */
export function sanitizeOverlayState(x: unknown, now: number): OverlayState {
  const o = obj(x);
  const r = o.run ? obj(o.run) : null;
  const p = o.poll ? obj(o.poll) : null;
  const cd = obj(o.cooldowns);
  const sh = obj(o.show);
  const alerts = Array.isArray(o.alerts) ? o.alerts.slice(-MAX_ALERTS) : [];
  return {
    v: 1,
    at: now,
    chatOn: b(o.chatOn, false),
    daily: b(o.daily, false),
    run: r ? { playing: b(r.playing, false), score: n(r.score, 1e9), tier: n(r.tier, 99), region: cleanLabel(r.region), hp: n(r.hp, 100), seconds: n(r.seconds, 86_400) } : null,
    poll: p
      ? {
          options: (Array.isArray(p.options) ? p.options.slice(0, 3) : []).map((q) => ({ label: cleanLabel(obj(q).label, 20), votes: n(obj(q).votes, 1e6) })),
          secondsLeft: n(p.secondsLeft, 120),
          total: n(p.total, 1e6),
        }
      : null,
    cooldowns: { heal: n(cd.heal, 600), swarm: n(cd.swarm, 600), power: n(cd.power, 600) },
    alerts: alerts
      .map((a) => obj(a))
      .filter((a) => ALERT_KINDS.includes(a.kind as AlertKind))
      .map((a) => ({ id: cleanText(a.id, 40), kind: a.kind as AlertKind, title: cleanText(a.title, 40), sub: cleanText(a.sub, 80), at: n(a.at, 1e13) })),
    show: {
      alerts: b(sh.alerts, true),
      poll: b(sh.poll, true),
      stats: b(sh.stats, true),
      commands: b(sh.commands, true),
      supporters: b(sh.supporters, true),
      rank: b(sh.rank, true),
      cta: b(sh.cta, true),
    },
  };
}

