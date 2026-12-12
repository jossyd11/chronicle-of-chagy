import type { StreamEvent } from '../../core/kick/kickTypes';
import { buildBoard, mergeBest, weekId, type BoardEntry, type Presence, type RunReport } from '../../core/kick/leaderboard';
import { OVERLAY_SIM_CHANNEL, type OverlayFeed, type OverlayState } from '../../core/kick/overlayState';
import { KICK_REWARDS } from '../../core/kick/rewards';
import type { ChatKind, KickBackend, KickCategory, KickChannelInfo, KickMe, RunResult, StreamIngest } from './backend';

/**
 * A pretend Kick channel for trying Streamer Mode without a Kick app or a stream (?kicksim):
 * a busy chat, follows, subs, Kicks and reward redemptions, a leaderboard of made-up streamers,
 * and the OBS overlay fed over a BroadcastChannel (open overlay.html?sim in another tab).
 */

const VIEWERS = ['NeonFox', 'Glitchy', 'TealTiger', 'ByteMe', 'Squirrelly', 'MaruFan', 'EchoKid', 'Riftwalker', 'Zappy', 'ChronoCat', 'OldCampus', 'PizzaHunter'];
const STREAMERS = ['ZoneQueen', 'RiftRunner', 'TealStorm', 'GlitchGod', 'MaruMain', 'EchoEcho', 'HoverHero', 'DebtDodger'];
const SIM_CATEGORIES = [
  { id: 1, name: 'Chronicle of CHAGY' },
  { id: 2, name: 'Action Games' },
  { id: 3, name: 'Indie Games' },
  { id: 4, name: 'Just Chatting' },
];
const ME = { id: 1, name: 'YOU_SIM', slug: 'you_sim', avatar: '' };

export class SimBackend implements KickBackend {
  readonly sim = true;
  private connected = false;
  private n = 0;
  private queue: StreamEvent[] = [];
  private nextAt = 0;
  private rewardsOn = false;
  private streamingOn = false;
  private entries: BoardEntry[];
  private presences: Presence[];
  private rank: RunResult | null = null;
  private readonly bc: BroadcastChannel | null = typeof BroadcastChannel === 'function' ? new BroadcastChannel(OVERLAY_SIM_CHANNEL) : null;

  constructor() {
    const now = Date.now();
    this.entries = STREAMERS.map((name, i) => ({ userId: 100 + i, name, slug: name.toLowerCase(), avatar: '', best: 90_000 - i * 9_700 + ((i * 1337) % 4000), tier: 9 - i, region: ['CITY', 'OLD CAMPUS', 'THE DOME', 'WATERFRONT'][i % 4], runs: 3 + i, at: now - i * 3_600_000 }));
    this.presences = STREAMERS.slice(0, 5).map((name, i) => ({ userId: 100 + i, name, slug: name.toLowerCase(), avatar: '', lastSeen: now, live: i !== 3, playing: i % 2 === 0, score: 4_000 + i * 2_100, tier: 2 + i, region: 'CITY' }));
  }

  async status(): Promise<{ configured: boolean }> {
    return { configured: true };
  }

  async me(): Promise<KickMe> {
    if (!this.connected) return { connected: false };
    return { connected: true, user: ME, live: true, rewardsInstalled: this.rewardsOn, streaming: this.streamingOn, overlayUrl: new URL('overlay.html?sim', location.href).href, rank: this.rank && this.rank.rank ? { rank: this.rank.rank, best: this.rank.best, of: this.rank.of } : null };
  }

  login(streaming = false): void {
    this.connected = true;
    if (streaming) this.streamingOn = true;
    window.dispatchEvent(new Event('chagy:kick-sim-login'));
  }

  async logout(): Promise<void> {
    this.connected = false;
    this.streamingOn = false;
  }

  /** A made-up ingest: OBS will try to connect to it and fail, which is fine for a rehearsal. */
  async streamKey(): Promise<StreamIngest | 'needs_streaming'> {
    if (!this.streamingOn) return 'needs_streaming';
    return { url: 'rtmps://sim.invalid:443/app/', key: 'sk_sim_REHEARSAL_ONLY' };
  }

  private chan: KickChannelInfo = { title: 'YAWA ZONE GENESIS · chat controls the zone', category: { id: 1, name: 'Chronicle of CHAGY' }, canWrite: true };

  async channel(): Promise<KickChannelInfo> {
    return { ...this.chan, canWrite: this.streamingOn };
  }

  async setChannel(c: { title?: string; categoryId?: number }): Promise<'ok' | 'needs_streaming'> {
    if (!this.streamingOn) return 'needs_streaming';
    if (c.title) this.chan.title = c.title;
    if (c.categoryId) this.chan.category = SIM_CATEGORIES.find((x) => x.id === c.categoryId) ?? this.chan.category;
    return 'ok';
  }

  async categories(q: string): Promise<KickCategory[]> {
    const t = q.trim().toLowerCase();
    return t.length < 2 ? [] : SIM_CATEGORIES.filter((c) => c.name.toLowerCase().includes(t)).map((c) => ({ ...c, thumbnail: '' }));
  }

  private ev(type: StreamEvent['type'], extra: Partial<StreamEvent> = {}): StreamEvent {
    const name = VIEWERS[Math.floor(Math.random() * VIEWERS.length)];
    return { id: `sim${++this.n}`, type, at: Date.now(), user: { id: 1000 + VIEWERS.indexOf(name), name }, ...extra };
  }

  /** A believable mix: mostly chat commands and votes, now and then a follow, sub, Kicks or redemption. */
  private generate(): void {
    const now = Date.now();
    if (now < this.nextAt) return;
    this.nextAt = now + 700 + Math.random() * 1800;
    const r = Math.random();
    if (r < 0.32) this.queue.push(this.ev('chat', { text: `!${1 + Math.floor(Math.random() * 3)}` }));
    else if (r < 0.58) this.queue.push(this.ev('chat', { text: ['!heal', '!swarm', '!power'][Math.floor(Math.random() * 3)] }));
    else if (r < 0.7) this.queue.push(this.ev('follow'));
    else if (r < 0.78) this.queue.push(this.ev('sub', { count: 1 + Math.floor(Math.random() * 6) }));
    else if (r < 0.83) this.queue.push(this.ev('gift_subs', { count: 1 + Math.floor(Math.random() * 5) }));
    else if (r < 0.9) this.queue.push(this.ev('kicks', { amount: [50, 100, 500][Math.floor(Math.random() * 3)], text: 'Rage Quit' }));
    else if (this.rewardsOn) {
      const def = KICK_REWARDS[Math.floor(Math.random() * KICK_REWARDS.length)];
      this.queue.push(this.ev('redemption', { redemptionId: `simr${this.n}`, rewardId: def.effect, rewardTitle: def.title, status: 'pending' }));
    }
  }

  async events(cursor: string): Promise<{ events: StreamEvent[]; cursor: string }> {
    if (this.connected) this.generate();
    const out = this.queue;
    this.queue = [];
    return { events: out, cursor: out.length ? out[out.length - 1].id : cursor || 'sim0' };
  }

  async state(s: OverlayState): Promise<void> {
    const board = buildBoard(this.entries, this.presences, Date.now());
    const mine = board.find((r) => r.userId === ME.id && r.best > 0);
    const feed: OverlayFeed = {
      state: s,
      streamer: { name: ME.name, slug: ME.slug, avatar: '' },
      live: true,
      rank: mine ? { rank: mine.rank, best: mine.best, of: board.filter((r) => r.best > 0).length } : null,
      supporters: [
        { name: 'BigGifter', amount: 2400 },
        { name: 'NeonFox', amount: 900 },
        { name: 'Zappy', amount: 500 },
      ],
      site: location.origin,
    };
    this.bc?.postMessage(feed);
    const me: Presence = { userId: ME.id, ...ME, lastSeen: Date.now(), live: true, playing: !!s.run?.playing, score: s.run?.score ?? 0, tier: s.run?.tier ?? 0, region: s.run?.region ?? '' };
    this.presences = [...this.presences.filter((p) => p.userId !== ME.id), me];
  }

  async run(r: RunReport): Promise<RunResult> {
    const prev = this.entries.find((e) => e.userId === ME.id) ?? null;
    const { entry, improved } = mergeBest(prev, r, { userId: ME.id, ...ME }, Date.now());
    this.entries = [...this.entries.filter((e) => e.userId !== ME.id), entry];
    const board = buildBoard(this.entries, this.presences, Date.now());
    const row = board.find((x) => x.userId === ME.id)!;
    this.rank = { best: entry.best, improved, rank: row.rank, of: board.filter((x) => x.best > 0).length };
    return this.rank;
  }

  async chat(kind: ChatKind, data: Record<string, unknown> = {}): Promise<boolean> {
    console.info('[kick sim] chat message', kind, data);
    return true;
  }

  async rewards(action: 'install' | 'remove'): Promise<boolean> {
    this.rewardsOn = action === 'install';
    return this.rewardsOn;
  }

  async redemptions(accept: string[], reject: string[]): Promise<void> {
    if (accept.length || reject.length) console.info('[kick sim] redemptions', { accept, reject });
  }

  async resetOverlay(): Promise<string> {
    return new URL('overlay.html?sim', location.href).href;
  }

  async leaderboard(scope: 'live' | 'week' | 'season'): Promise<{ week: string; rows: ReturnType<typeof buildBoard>; season?: { id: number; daysLeft: number } }> {
    return { week: weekId(Date.now()), rows: buildBoard(this.entries, this.presences, Date.now(), { liveOnly: scope === 'live' }), ...(scope === 'season' ? { season: { id: 1, daysLeft: 30 } } : {}) };
  }
}
