import type { EconomyFeature } from '../../game/economy/EconomyFeature';
import { adBonus, onAdBonusChange } from '../ads/adBonus';
import { button, el } from '../social/dom';
import { gem } from './gem';

/**
 * WATCH AN AD on the menus (the title and the shop): the supply drop and the daily chest.
 * AdMob's rules for rewarded ads, kept here:
 * - opt-in only: an ad plays only after the player taps a button labelled AD that says what it pays;
 * - the reward is paid only when the ad network reports it earned (AdsController, rewardFor);
 * - a button appears only while an ad is loaded, so a tap never leads to an empty wait;
 * - never during a run, and the numbers (caps, spacing) live in core/economy/config.ts.
 * Without an ad provider (the web build) nothing is shown at all.
 */
export class AdRewardsStrip {
  readonly root = el('div', 'eco-adstrip');
  private busy = false;
  private paid = el('span', 'eco-adpaid');
  private timer = 0;

  constructor(private readonly eco: EconomyFeature) {
    this.root.hidden = true;
    onAdBonusChange(() => this.render());
    // a supply drop that was waiting becomes ready without any tap
    this.timer = window.setInterval(() => { if (!this.root.isConnected || this.busy) return; this.render(); }, 30_000);
  }

  render(): void {
    if (this.busy) return;
    const o = this.eco.menuOffers();
    const now = Date.now();
    const parts: HTMLElement[] = [];
    if (o.supply.left > 0 && o.supply.readyAt === 0 && adBonus.available('supply')) parts.push(this.offer('supply', 'SUPPLY DROP', o.supply.shards, `${o.supply.left} LEFT TODAY`));
    if (o.chest > 0 && adBonus.available('chest')) parts.push(this.offer('chest', 'DAILY CHEST', o.chest, 'ONCE A DAY'));
    const waiting = o.supply.left > 0 && o.supply.readyAt > now;
    if (waiting && adBonus.available('supply')) parts.push(el('span', 'eco-adwait', `NEXT SUPPLY DROP IN ${Math.max(1, Math.ceil((o.supply.readyAt - now) / 60_000))} MIN`));
    this.root.replaceChildren(...parts, this.paid);
    this.root.hidden = parts.length === 0 && !this.paid.childElementCount;
  }

  private offer(kind: 'supply' | 'chest', name: string, shards: number, small: string): HTMLButtonElement {
    const b = button('ghost ad-offer eco-ad', '', () => void this.watch(kind, b));
    b.append(el('span', 'ad-tag', 'AD'), el('span', undefined, `WATCH AN AD · ${name} · `), gem(`+${shards}`), el('small', 'eco-adsmall', small));
    b.setAttribute('aria-label', `Watch an ad for the ${name.toLowerCase()}: ${shards} shards`);
    return b;
  }

  private async watch(kind: 'supply' | 'chest', b: HTMLButtonElement): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    for (const x of this.root.querySelectorAll('button')) (x as HTMLButtonElement).disabled = true;
    const ok = await adBonus.watch(kind);
    const shards = ok ? this.eco.claimMenu(kind) : 0;
    this.busy = false;
    this.paid.replaceChildren(...(shards > 0 ? [gem(`+${shards}`)] : []));
    if (shards > 0) window.setTimeout(() => { this.paid.replaceChildren(); this.render(); }, 4000);
    b.disabled = false;
    this.render();
  }

  dispose(): void {
    window.clearInterval(this.timer);
  }
}
