import {
  BY_ID, adOffers, applyRun, buy as buyItem, canBuy, chestOffer, claimAdBonus, claimSupply, supplyOffer, equip as equipItem, grantMemoryRewards, grantUnlocks, newEconomy, parseEconomy, rankOf, rankProgress, rankUps,
  serializeEconomy, topUpRun, type AdBonus, type SupplyOffer, type EconomyState, type RankProgress, type RunGrant, type Slot,
} from '../../core/economy';
import { FEATURES } from '../features';
import { persist } from '../persist';

const KEY = 'chagy.economy';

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
  offers: { double: number; chest: number };
  daily: boolean;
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
  /** The sets the player has finished in the Debt Exchange (web only; absent elsewhere). Their rewards are cosmetic. */
  marketSets?(): readonly string[];
  /** How far each Debt Exchange set has come, for the Collection Book (web only; absent elsewhere). */
  marketProgress?(): readonly { name: string; have: number; total: number }[];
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

  /** False on builds without the Debt Exchange (Android, Playgama): its rewards cannot be earned there. */
  get marketAvailable(): boolean {
    return !!this.host.marketSets;
  }

  /** The Debt Exchange sets and how far each has come, or null where there is no market. */
  marketProgress(): readonly { name: string; have: number; total: number }[] | null {
    return this.host.marketProgress ? this.host.marketProgress() : null;
  }

  constructor(private readonly host: EconomyHost) {
    this.s = this.enabled ? parseEconomy(persist.getItem(KEY), host.now()) : newEconomy(host.now());
    this.s = grantUnlocks(this.s).state;
    if (this.enabled && host.marketSets) {
      // saved at once: a reward earned stays earned even if the Memories behind it are sold later
      const granted = grantMemoryRewards(this.s, host.marketSets());
      this.s = granted.state;
      if (granted.granted.length) persist.setItem(KEY, serializeEconomy(this.s));
      // the market page is another tab: it tells this one when the Memories change, and a hidden tab catches up when shown
      window.addEventListener('storage', (e) => {
        if (e.key === 'chagy.memories') this.syncMarket();
      });
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) this.syncMarket();
      });
    }
    if (this.enabled) this.host.applyLook(this.s.equipped, {});
  }

  /** Grants what the finished Debt Exchange sets earn: cosmetics only, added to what is owned. Returns the new ids. */
  syncMarket(): string[] {
    if (!this.enabled || !this.host.marketSets) return [];
    const r = grantMemoryRewards(this.s, this.host.marketSets());
    if (r.granted.length) this.commit(r.state);
    return r.granted;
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

  private commit(next: EconomyState): void {
    this.s = next;
    if (this.enabled) persist.setItem(KEY, serializeEconomy(next));
    this.ui?.refreshTitle();
  }

  beginRun(): void {
    if (!this.enabled) return;
    this.runId = `${this.host.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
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
    const ranks = rankUps(beforeXp, this.s.xp);
    const reward: EndReward = {
      grant: applied.grant, before: rankProgress(beforeXp), after: rankProgress(this.s.xp), ranks, newItems: unlocked.granted,
      offers: adOffers(this.s, applied.grant, r.daily, now), daily: r.daily,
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
    const c = claimAdBonus(this.s, kind, this.last.grant, this.last.daily, this.host.now());
    if (!c.ok) return 0;
    this.commit(c.state);
    this.last = { ...this.last, offers: adOffers(this.s, this.last.grant, this.last.daily, this.host.now()) };
    this.host.burst(c.shards, false);
    this.ui?.showEnd(this.last);
    return c.shards;
  }

  /** What WATCH AN AD offers on the title and shop screens right now. */
  menuOffers(): { supply: SupplyOffer; chest: number } {
    const now = this.host.now();
    if (!this.enabled) return { supply: { shards: 0, left: 0, readyAt: 0 }, chest: 0 };
    return { supply: supplyOffer(this.s, now), chest: chestOffer(this.s, now) };
  }

  /** After a menu rewarded ad completed: pay the supply drop or the daily chest. Returns the shards paid (0 if refused). */
  claimMenu(kind: 'supply' | 'chest'): number {
    if (!this.enabled) return 0;
    const now = this.host.now();
    const c = kind === 'supply' ? claimSupply(this.s, now) : claimAdBonus(this.s, 'chest', null, false, now);
    if (!c.ok) return 0;
    this.commit(c.state);
    // the end screen may show the same chest: it follows
    if (this.last) {
      this.last = { ...this.last, offers: adOffers(this.s, this.last.grant, this.last.daily, now) };
      this.ui?.showEnd(this.last);
    }
    this.host.burst(c.shards, false);
    return c.shards;
  }

  buy(id: string): boolean {
    if (!canBuy(this.s, id).ok) return false;
    const next = buyItem(this.s, id, this.host.now());
    if (next === this.s) return false;
    // what you buy you wear: the preview becomes the equipped item
    this.commit(equipItem(next, id));
    this.preview = {};
    this.host.applyLook(this.s.equipped, this.preview);
    return true;
  }

  equip(id: string): void {
    this.commit(equipItem(this.s, id));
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
