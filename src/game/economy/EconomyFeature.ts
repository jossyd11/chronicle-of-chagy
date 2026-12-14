import {
  BY_ID, adOffers, applyRun, buy as buyItem, canBuy, claimAdBonus, equip as equipItem, grantUnlocks, newEconomy, parseEconomy, rankOf, rankProgress, rankUps,
  rollSeason, seasonAt, seasonTier, serializeEconomy, topUpRun, unlockedCardIds, parseSeenCards, serializeSeenCards, unseenCards, type AdBonus, type EconomyState, type RankProgress, type RunGrant, type SeasonInfo, type Slot, type TierReward,
} from '../../core/economy';
import { FEATURES } from '../features';
import { persist } from '../persist';
import { setRewardSsvSource, takeRewardNonce } from '../../ui/ads/ssv';
import { LedgerSync, type LedgerOptions, type SeasonBoard } from './ledgerSync';

const KEY = 'chagy.economy';
const SEEN_KEY = 'chagy.cards.seen';

/** The run's numbers at the moment it ends, as `Game` has them. */
export interface EconomyRunEnd {
  score: number;
  kills: number;
  seconds: number;
  win: boolean;
  daily: boolean;
  rescues: number;
  /** This is a revived run ending a second time. */
  revived: boolean;
}

export interface EndReward {
  grant: RunGrant;
  before: RankProgress;
  after: RankProgress;
  ranks: number[];
  newItems: string[];
  /** Cards this run unlocked (ids). Shown on the end screen; nothing about them reaches play. */
  newCards: string[];
  offers: { double: number; chest: number };
  daily: boolean;
  /** The season track after this run, and the tiers it reached (P8 E4). */
  season: SeasonView & { reached: TierReward[] };
}

export interface SeasonView {
  info: SeasonInfo;
  tier: number;
  into: number;
  need: number;
  fraction: number;
}

/** What the economy asks of the game (implemented in `Game`; absent in tests). */
export interface EconomyHost {
  now(): number;
  /** Put the equipped cosmetics (and a preview over one slot) on the renderer. */
  applyLook(equipped: Readonly<Record<Slot, string>>, preview: Partial<Record<Slot, string>>): void;
  /** Reward presentation in the 3D scene: gold shards, a ring, a light (tier-gated; nothing on a tier without the effect). */
  burst(shards: number, rankUp: boolean): void;
  /** The shop's studio: CHAGY close up, in a fixed light. */
  studio(on: boolean): void;
}

/** What the economy asks of the UI (implemented by `EconomyUi`; absent with the flag off). */
export interface EconomyUiPort {
  refreshTitle(): void;
  showEnd(r: EndReward): void;
  hideEnd(): void;
  rankUp(rank: number): void;
}

/**
 * The economy's single entry point for `Game` (Economy E1). It owns the saved state and the end-of-run
 * payment; `Game` calls it at four points (run start, contract claimed, run end, equip) and reads
 * nothing back that could touch play. With the flag off every method is neutral and nothing is stored.
 *
 * With the server ledger on (P8 E2, `startLedger`), the server is the authority: every payment is
 * still shown at once from the local rules, then queued for the server, whose answer replaces the
 * local copy. Buying needs a connection; everything else waits in the queue when offline.
 */
export class EconomyFeature {
  readonly enabled = FEATURES.economy;
  private s: EconomyState;
  private ui: EconomyUiPort | null = null;
  private runId = 'none';
  private contracts: string[] = [];
  private pre: EconomyState | null = null;
  private paid: RunGrant | null = null;
  private last: EndReward | null = null;
  private preview: Partial<Record<Slot, string>> = {};
  private ledger: LedgerSync | null = null;
  /** Cards the player has been shown. Kept apart from the economy save on purpose: the server may replace that, and this is only about what the player has looked at. */
  private seen: Set<string> | null;
  private ledgerBase = '';
  private ledgerOpt: LedgerOptions | null = null;
  private equips = 0;

  constructor(private readonly host: EconomyHost) {
    this.s = this.enabled ? parseEconomy(persist.getItem(KEY), host.now()) : newEconomy(host.now());
    this.s = grantUnlocks(this.s).state;
    this.seen = this.enabled ? parseSeenCards(persist.getItem(SEEN_KEY)) : null;
    if (this.enabled) this.host.applyLook(this.s.equipped, {});
  }

  attach(ui: EconomyUiPort): void {
    this.ui = ui;
    ui.refreshTitle();
    // a run that ended before the UI arrived still gets its reward shown
    if (this.last) ui.showEnd(this.last);
  }

  get state(): Readonly<EconomyState> {
    return this.s;
  }

  get progress(): RankProgress {
    return rankProgress(this.s.xp);
  }

  get lastEnd(): EndReward | null {
    return this.last;
  }

  /** The season running now and the player's place on its track. */
  get season(): SeasonView {
    const now = this.host.now();
    const s = rollSeason(this.s, now);
    return { info: seasonAt(now), ...seasonTier(s.season.xp) };
  }

  /** The season board, from the server ledger (null without it or offline). */
  seasonBoard(): Promise<SeasonBoard | null> {
    return this.ledger ? this.ledger.seasonBoard() : Promise.resolve(null);
  }

  private commit(next: EconomyState): void {
    this.s = next;
    if (this.enabled) persist.setItem(KEY, serializeEconomy(next));
    this.ui?.refreshTitle();
  }

  /** Turn on the server ledger for this build (our website or the Android app). Never throws. */
  async startLedger(opt: LedgerOptions): Promise<boolean> {
    if (!this.enabled || this.ledger) return false;
    this.ledgerOpt = opt;
    const l = new LedgerSync(opt);
    this.ledgerBase = opt.base;
    if (!(await l.available())) return false;
    const st = await l.start(this.s);
    if (!st) return false;
    this.ledger = l;
    // rewarded ads carry the player id and a one-time nonce, so Google can confirm them to the server
    setRewardSsvSource(() => (l.playerId ? { userId: l.playerId, customData: `n${Math.random().toString(36).slice(2, 12)}${Date.now().toString(36)}` } : null));
    this.adopt(st);
    window.addEventListener('online', () => void this.sync());
    return true;
  }

  /** This build uses the server ledger (our website, the Android app), whether or not it is reachable now. */
  get ledgerWanted(): boolean {
    return !!this.ledgerOpt;
  }

  /** Try the server ledger again (after it could not be reached). */
  retryLedger(): Promise<boolean> {
    return this.ledgerOpt && !this.ledger ? this.startLedger(this.ledgerOpt) : Promise.resolve(!!this.ledger);
  }

  /** The server ledger is on for this player. */
  get serverLedger(): boolean {
    return !!this.ledger;
  }

  /** Why buying is not possible right now (null: it is). */
  buyBlocked(): string | null {
    if (this.ledger && (!this.ledger.online || (typeof navigator !== 'undefined' && navigator.onLine === false))) return 'CONNECT TO THE INTERNET TO BUY';
    return null;
  }

  /** Take the server's state as the truth (unless local payments are still on their way). */
  private adopt(st: EconomyState): void {
    if (!this.ledger || this.ledger.unsent > 0) return;
    const next: EconomyState = { ...st, seenRank: Math.max(st.seenRank, this.s.seenRank) };
    this.commit(next);
    this.host.applyLook(this.s.equipped, this.preview);
  }

  private async sync(): Promise<void> {
    if (!this.ledger) return;
    const st = await this.ledger.flush();
    if (st) this.adopt(st);
  }

  /** Where the site's files are (Relic art): the site in the app, this origin on the web. */
  get siteBase(): string {
    return this.ledgerBase;
  }

  /** The server ledger's account view and wallet actions (P8 E3), for the BOOK's account section. */
  get account(): LedgerSync | null {
    return this.ledger;
  }

  /** After a wallet restore: show the restored player's progress. */
  adoptRestored(st: EconomyState): void {
    this.last = null;
    this.commit({ ...st, seenRank: Math.max(st.seenRank, 1) });
    this.host.applyLook(this.s.equipped, {});
  }

  /** Erase this player's progress: on the server (if the ledger is on) and on this device. */
  async deleteProgress(): Promise<boolean> {
    if (this.ledger && !(await this.ledger.deleteAccount())) return false;
    this.ledger = null;
    setRewardSsvSource(null);
    this.last = null;
    this.seen = null;
    persist.removeItem(SEEN_KEY);
    this.commit(grantUnlocks(newEconomy(this.host.now())).state);
    this.host.applyLook(this.s.equipped, {});
    return true;
  }

  /** Cards unlocked but not yet shown in the Cards tab. */
  unseenCards(): string[] {
    return this.enabled ? unseenCards(unlockedCardIds(this.s), this.seen) : [];
  }

  /** True until the Cards tab has been opened once (the intro for a player who already has cards). */
  get cardsNeverOpened(): boolean {
    return this.enabled && this.seen === null;
  }

  /** The Cards tab has been shown: everything unlocked so far counts as seen. */
  markCardsSeen(): void {
    if (!this.enabled) return;
    this.seen = new Set([...(this.seen ?? []), ...unlockedCardIds(this.s)]);
    persist.setItem(SEEN_KEY, serializeSeenCards(this.seen));
    this.ui?.refreshTitle();
  }

  beginRun(): void {
    if (!this.enabled) return;
    this.runId = `${this.host.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    void this.ledger?.runStart(this.runId);
    this.contracts = [];
    this.pre = null;
    this.paid = null;
    this.last = null;
    this.ui?.hideEnd();
  }

  /** A contract was completed: its reward rule id, for the end-of-run payment. */
  noteContract(ruleId: string): void {
    if (this.enabled) this.contracts.push(ruleId);
  }

  /** Pay the run (or, after a revive, what the extra minutes earned) and show it. */
  onRunEnd(r: EconomyRunEnd): EndReward | null {
    if (!this.enabled) return null;
    const now = this.host.now();
    const summary = { runId: this.runId, score: r.score, kills: r.kills, seconds: r.seconds, win: r.win, daily: r.daily, contracts: this.contracts, rescues: r.rescues, now };
    const beforeXp = this.s.xp;
    const cardsBefore = new Set(unlockedCardIds(this.s));
    let applied;
    if (r.revived && this.pre && this.paid) {
      applied = topUpRun(this.pre, this.s, summary, this.paid);
    } else {
      this.pre = this.s;
      applied = applyRun(this.s, summary);
      this.paid = applied.grant;
    }
    const unlocked = grantUnlocks(applied.state);
    this.commit(unlocked.state);
    if (this.ledger) {
      this.ledger.enqueue({
        id: `run-${this.runId}${r.revived ? '-r' : ''}`, type: 'run', runToken: this.ledger.runToken(this.runId), clientRunId: this.runId, at: now,
        claim: { score: r.score, kills: r.kills, seconds: r.seconds, win: r.win, daily: r.daily, contracts: [...this.contracts], rescues: r.rescues }, revived: r.revived,
      });
      void this.sync();
    }
    const ranks = rankUps(beforeXp, this.s.xp);
    const reward: EndReward = {
      grant: applied.grant, before: rankProgress(beforeXp), after: rankProgress(this.s.xp), ranks, newItems: unlocked.granted, newCards: unlockedCardIds(unlocked.state).filter((id) => !cardsBefore.has(id)),
      offers: adOffers(this.s, applied.grant, r.daily, now), daily: r.daily,
      season: { ...this.season, reached: applied.season },
    };
    this.last = reward;
    if (ranks.length) this.commit({ ...this.s, seenRank: rankOf(this.s.xp) });
    this.ui?.showEnd(reward);
    if (applied.grant.shards > 0 || ranks.length) this.host.burst(applied.grant.shards, ranks.length > 0);
    if (ranks.length) this.ui?.rankUp(ranks[ranks.length - 1]);
    return reward;
  }

  /** A shard bonus or the daily chest could be offered now (read by the ad layer to decide whether to show its button). */
  bonusOffered(): boolean {
    const o = this.last?.offers;
    return this.enabled && !!o && (o.double > 0 || o.chest > 0);
  }

  /** After a rewarded ad completed: pay the bonus. Returns the shards paid (0 if refused). */
  claimBonus(kind: AdBonus): number {
    if (!this.enabled || !this.last) return 0;
    // with the server ledger, a bonus is paid only for an ad Google can confirm
    const nonce = this.ledger ? takeRewardNonce() : null;
    if (this.ledger && !nonce) return 0;
    const c = claimAdBonus(this.s, kind, this.last.grant, this.last.daily, this.host.now());
    if (!c.ok) return 0;
    this.commit(c.state);
    if (this.ledger && nonce) {
      this.ledger.enqueue({ id: `ad-${kind}-${this.runId}`, type: 'ad', kind, nonce, runToken: this.ledger.runToken(this.runId), clientRunId: this.runId, at: this.host.now() });
      void this.sync();
    }
    this.last = { ...this.last, offers: adOffers(this.s, this.last.grant, this.last.daily, this.host.now()) };
    this.host.burst(c.shards, false);
    this.ui?.showEnd(this.last);
    return c.shards;
  }

  buy(id: string): boolean {
    if (this.buyBlocked() || !canBuy(this.s, id).ok) return false;
    const next = buyItem(this.s, id, this.host.now());
    if (next === this.s) return false;
    // what you buy you wear: the preview becomes the equipped item
    this.commit(equipItem(next, id));
    if (this.ledger) {
      this.ledger.enqueue({ id: `buy-${id}`, type: 'buy', item: id, at: this.host.now() });
      void this.sync();
    }
    this.preview = {};
    this.host.applyLook(this.s.equipped, this.preview);
    return true;
  }

  equip(id: string): void {
    this.commit(equipItem(this.s, id));
    if (this.ledger && this.s.owned.includes(id)) {
      this.ledger.enqueue({ id: `eq-${id}-${Date.now().toString(36)}${++this.equips}`, type: 'equip', item: id, at: this.host.now() });
      void this.sync();
    }
    this.preview = {};
    this.host.applyLook(this.s.equipped, this.preview);
  }

  /** Show an item on CHAGY without owning it (the shop's live preview); null clears it. */
  setPreview(slot: Slot, id: string | null): void {
    if (id && BY_ID.get(id)?.slot !== slot) return;
    if (id) this.preview = { ...this.preview, [slot]: id };
    else { const { [slot]: _gone, ...rest } = this.preview; void _gone; this.preview = rest; }
    this.host.applyLook(this.s.equipped, this.preview);
  }

  clearPreview(): void {
    this.preview = {};
    this.host.applyLook(this.s.equipped, this.preview);
  }

  studio(on: boolean): void {
    this.host.studio(on);
    if (!on) this.clearPreview();
  }

  get previewing(): Readonly<Partial<Record<Slot, string>>> {
    return this.preview;
  }
}
