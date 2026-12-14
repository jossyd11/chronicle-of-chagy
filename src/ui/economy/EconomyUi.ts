import './economy.css';
import { BY_ID, RANK_NAMES } from '../../core/economy';
import type { EconomyFeature, EconomyUiPort, EndReward } from '../../game/economy/EconomyFeature';
import { adBonus, onAdBonusChange, type BonusKind } from '../ads/adBonus';
import { button, el, setText } from '../social/dom';
import { gem } from './gem';
import { CARD_VIEWS } from './cardsData';
import { ShopUi } from './ShopUi';

/**
 * Mounts the economy into the existing screens, with textContent only: a shards and rank row on
 * the title screen (with SHOP and BOOK), the reward block on the end screen, and the rank-up moment.
 * The shop and the collection book are `ShopUi`. Only built when the feature flag is on.
 */
export class EconomyUi implements EconomyUiPort {
  private readonly row = el('div', 'eco-row');
  private readonly rank = el('span', 'eco-rank');
  private readonly shards = el('span', 'eco-shards');
  private readonly titleText = el('span', 'eco-title');
  private readonly bar = el('span', 'eco-bar');
  private readonly barFill = el('i');
  private readonly seasonText = el('span', 'eco-season');
  private readonly end = el('div', 'eco-end');
  private readonly banner = el('div', 'eco-rankup');
  private readonly shop: ShopUi;
  private readonly bookBtn: HTMLButtonElement;
  private readonly bookDot = el('i', 'eco-dot');
  private current: EndReward | null = null;
  private busy = false;
  private bannerTimer = 0;
  private note = el('div', 'eco-note');

  constructor(private readonly eco: EconomyFeature, host: { openStudio(on: boolean): void }) {
    this.shop = new ShopUi(eco, host);
    this.bookBtn = button('ghost eco-btn', 'BOOK', () => this.shop.openBook());
    this.bookDot.hidden = true;
    this.bookBtn.appendChild(this.bookDot);
    // title: shards, rank, SHOP, BOOK
    this.bar.appendChild(this.barFill);
    const info = el('div', 'eco-info');
    info.append(this.rank, this.titleText, this.bar, this.seasonText);
    this.row.append(this.shards, info, button('ghost eco-btn', 'SHOP', () => this.shop.openShop()), button('ghost eco-btn', 'SEASON', () => this.shop.openSeason()), this.bookBtn);
    // the wallet (Seed Vault on a Seeker) and Relics live in the BOOK; this goes straight there
    this.row.appendChild(button('ghost eco-btn eco-wallet', 'WALLET', () => this.shop.openWallet()));
    const menu = document.querySelector('#title .menu');
    menu?.insertBefore(this.row, menu.querySelector('.row'));
    // end screen: the reward block right under the verdict, above the long list of stats
    const stats = document.getElementById('end-stats');
    stats?.parentElement?.insertBefore(this.end, stats);
    this.end.hidden = true;
    this.banner.hidden = true;
    this.banner.setAttribute('role', 'status');
    document.body.appendChild(this.banner);
    onAdBonusChange(() => { if (this.current) this.showEnd(this.current); });
  }

  refreshTitle(): void {
    const s = this.eco.state;
    const p = this.eco.progress;
    this.shards.replaceChildren(gem(s.shards));
    setText(this.rank, `RANK ${p.rank} · ${p.name}`);
    setText(this.titleText, BY_ID.get(s.equipped.title)?.text ?? '');
    this.barFill.style.width = `${Math.round(p.fraction * 100)}%`;
    const se = this.eco.season;
    setText(this.seasonText, se.info.id > 0 ? `SEASON ${se.info.id} · TIER ${se.tier} · ${se.info.daysLeft} DAY${se.info.daysLeft === 1 ? '' : 'S'} LEFT` : `SEASON 1 STARTS IN ${se.info.daysLeft} DAY${se.info.daysLeft === 1 ? '' : 'S'}`);
    // a quiet dot on BOOK while there are cards the player has not been shown
    const fresh = this.eco.unseenCards().length;
    this.bookDot.hidden = fresh === 0;
    this.bookBtn.setAttribute('aria-label', fresh > 0 ? `BOOK, ${fresh} new card${fresh === 1 ? '' : 's'}` : 'BOOK');
    this.shop.refresh();
  }

  hideEnd(): void {
    this.current = null;
    this.end.hidden = true;
    this.end.replaceChildren();
  }

  showEnd(r: EndReward): void {
    this.current = r;
    const g = r.grant;
    const box = this.end;
    box.hidden = false;
    box.replaceChildren();
    const head = el('div', 'eco-head');
    const total = el('span', 'eco-total');
    total.appendChild(gem(`+${g.shards}`));
    head.append(el('span', 'eco-kicker', 'REWARD'), total, el('span', 'eco-xp', `+${g.xp} XP`));
    box.appendChild(head);
    const lines = el('div', 'eco-lines');
    for (const l of g.lines) {
      const row = el('div', 'eco-line');
      const amt = el('b');
      if (l.shards > 0) amt.appendChild(gem(`+${l.shards}`));
      if (l.xp > 0) amt.appendChild(el('span', 'eco-linexp', `+${l.xp} XP`));
      row.append(el('span', undefined, l.label), amt);
      lines.appendChild(row);
    }
    if (g.capped) lines.appendChild(el('div', 'eco-line eco-dim', 'DAILY LIMIT REACHED'));
    box.appendChild(lines);
    // rank bar: where it was, where it is now
    const rb = el('div', 'eco-rankbar');
    rb.append(el('span', undefined, `RANK ${r.after.rank} · ${r.after.name}`));
    const bar = el('span', 'eco-bar wide');
    const fill = el('i');
    bar.appendChild(fill);
    rb.appendChild(bar);
    if (r.after.need > 0) rb.appendChild(el('small', undefined, `${r.after.into} / ${r.after.need} XP`));
    box.appendChild(rb);
    fill.style.width = `${Math.round((r.ranks.length ? 0 : r.before.fraction) * 100)}%`;
    requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.width = `${Math.round(r.after.fraction * 100)}%`; }));
    if (r.newCards.length) {
      box.appendChild(el('div', 'eco-new', `NEW CARD: ${r.newCards.map((id) => CARD_VIEWS[id]?.name ?? id).join(' · ')}`));
    }
    if (r.newItems.length) {
      box.appendChild(el('div', 'eco-new', `NEW: ${r.newItems.map((id) => this.shop.nameOf(id)).join(' · ')}`));
    }
    // the season track: the tier now, and anything this run reached on it
    if (r.season.info.id > 0) {
      const items = r.season.reached.filter((t) => t.item).map((t) => t.item!.name);
      const shards = r.season.reached.reduce((a, t) => a + t.shards, 0);
      const parts = [`SEASON ${r.season.info.id} · TIER ${r.season.tier}`];
      if (r.season.reached.length) parts.push(`${r.season.reached.length} NEW TIER${r.season.reached.length > 1 ? 'S' : ''}`);
      if (items.length) parts.push(items.join(' · '));
      if (shards) parts.push(`+${shards} SHARDS`);
      box.appendChild(el('div', `eco-seasonline${r.season.reached.length ? ' up' : ''}`, parts.join('  ·  ')));
    }
    // ads (only where a provider is ready and the policy allows it: never in a Daily Challenge)
    const actions = el('div', 'eco-actions');
    if (r.offers.double > 0 && adBonus.available('double')) actions.appendChild(this.adButton('double', 'DOUBLE', r.offers.double));
    if (r.offers.chest > 0 && adBonus.available('chest')) actions.appendChild(this.adButton('chest', 'DAILY CHEST', r.offers.chest));
    actions.appendChild(button('ghost eco-btn', 'SHOP', () => this.shop.openShop()));
    box.append(actions, this.note);
  }

  private adButton(kind: BonusKind, text: string, amount: number): HTMLButtonElement {
    const b = button('ghost ad-offer eco-ad', '', () => void this.watch(kind, b));
    b.append(el('span', 'ad-tag', 'AD'), el('span', undefined, `${text} · `), gem(`+${amount}`));
    return b;
  }

  private async watch(kind: BonusKind, b: HTMLButtonElement): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    b.disabled = true;
    const ok = await adBonus.watch(kind);
    this.busy = false;
    if (ok) {
      const paid = this.eco.claimBonus(kind);
      this.note.replaceChildren(...(paid > 0 ? [gem(`+${paid}`)] : []));
    } else b.disabled = false;
  }

  rankUp(rank: number): void {
    const b = this.banner;
    b.replaceChildren(el('small', undefined, 'RANK UP'), el('b', undefined, `RANK ${rank}`), el('span', undefined, RANK_NAMES[Math.min(rank, RANK_NAMES.length) - 1] ?? `RANK ${rank}`));
    b.hidden = false;
    b.classList.remove('show');
    void b.offsetWidth; // restart the animation
    b.classList.add('show');
    window.clearTimeout(this.bannerTimer);
    this.bannerTimer = window.setTimeout(() => { b.hidden = true; b.classList.remove('show'); }, 2800);
  }
}
