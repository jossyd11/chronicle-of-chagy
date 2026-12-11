import { BY_ID, CATALOG, SLOTS, SLOT_NAMES, canBuy, collectionBook, type Cosmetic, type Slot } from '../../core/economy';
import type { EconomyFeature } from '../../game/economy/EconomyFeature';
import { button, el, setText } from '../social/dom';
import { gem } from './gem';
import { AdRewardsStrip } from './adRewardsUi';

/**
 * The shop and the collection book. The shop is a panel on the right with the 3D view of CHAGY
 * left open: tapping an item previews it on him (the game's own light, so what you see is what you
 * get), BUY pays and wears it, EQUIP wears one you own. Text goes in through textContent only.
 */
export class ShopUi {
  private readonly shop = el('section', 'screen eco-screen');
  private readonly book = el('section', 'screen dim eco-screen eco-book');
  private readonly list = el('div', 'eco-list');
  private readonly tabs = el('div', 'eco-tabs');
  private readonly bal = el('span', 'eco-bal');
  private readonly status = el('div', 'eco-status');
  private slot: Slot = 'echo';
  private selected: string | null = null;
  private openNow: 'shop' | 'book' | null = null;

  /** WATCH AN AD in the shop, beside the balance: the same supply drop and chest as the title. */
  private readonly ads: AdRewardsStrip;

  constructor(private readonly eco: EconomyFeature, private readonly host: { openStudio(on: boolean): void }) {
    this.ads = new AdRewardsStrip(eco);
    this.shop.id = 'shop';
    this.book.id = 'book';
    this.shop.hidden = true;
    this.book.hidden = true;
    const panel = el('div', 'eco-panel');
    const head = el('div', 'eco-panel-head');
    head.append(el('h2', undefined, 'SHOP'), this.bal);
    SLOTS.forEach((s) => {
      const t = button('ghost eco-tab', SLOT_NAMES[s], () => { this.slot = s; this.selected = null; this.eco.setPreview(s, null); this.render(); });
      t.dataset.slot = s;
      this.tabs.appendChild(t);
    });
    panel.append(head, this.ads.root, this.tabs, this.list, this.status, button('primary eco-back', 'BACK', () => this.close()));
    this.shop.appendChild(panel);
    const bookPanel = el('div', 'panel wide eco-bookpanel');
    bookPanel.id = 'book-panel';
    this.book.appendChild(bookPanel);
    document.getElementById('app')?.append(this.shop, this.book);
    if (!this.shop.parentElement) document.body.append(this.shop, this.book);
    // starting a run closes the shop (the studio hands the scene back first)
    window.addEventListener('chagy:run-start', () => this.close());
    window.addEventListener('keydown', (e) => { if (e.code === 'Escape' && this.openNow) this.close(); });
  }

  nameOf(id: string): string {
    return BY_ID.get(id)?.name ?? id;
  }

  refresh(): void {
    if (this.openNow === 'shop') this.render();
    if (this.openNow === 'book') this.renderBook();
  }

  openShop(): void {
    this.close();
    this.openNow = 'shop';
    this.selected = null;
    this.shop.hidden = false;
    document.body.classList.add('eco-open');
    this.host.openStudio(true);
    this.render();
  }

  openBook(): void {
    this.close();
    this.openNow = 'book';
    this.book.hidden = false;
    document.body.classList.add('eco-open');
    this.renderBook();
  }

  close(): void {
    if (!this.openNow) return;
    if (this.openNow === 'shop') this.host.openStudio(false);
    this.openNow = null;
    this.shop.hidden = true;
    this.book.hidden = true;
    document.body.classList.remove('eco-open');
  }

  private render(): void {
    const s = this.eco.state;
    this.bal.replaceChildren(gem(s.shards), el('span', undefined, `  ·  RANK ${this.eco.progress.rank}`));
    this.ads.render();
    for (const t of this.tabs.children) (t as HTMLElement).setAttribute('aria-pressed', String((t as HTMLElement).dataset.slot === this.slot));
    this.list.replaceChildren();
    for (const c of CATALOG.filter((x) => x.slot === this.slot && this.shown(x))) this.list.appendChild(this.card(c));
    setText(this.status, '');
  }

  private shown(c: Cosmetic): boolean {
    return this.eco.marketAvailable || c.source.kind !== 'memory' || this.eco.state.owned.includes(c.id);
  }

  private card(c: Cosmetic): HTMLElement {
    const s = this.eco.state;
    const owned = s.owned.includes(c.id);
    const worn = s.equipped[c.slot] === c.id;
    const card = el('div', `eco-card${this.selected === c.id ? ' sel' : ''}${worn ? ' worn' : ''}`);
    if (c.color) {
      const sw = el('i', 'eco-swatch');
      const m = Math.max(1, ...c.color);
      sw.style.background = `rgb(${c.color.map((v) => Math.round(Math.pow(v / m, 1 / 2.2) * 255)).join(',')})`;
      card.appendChild(sw);
    }
    const body = el('div', 'eco-card-body');
    body.append(el('b', undefined, c.name), el('span', 'eco-blurb', c.blurb));
    card.appendChild(body);
    const act = el('div', 'eco-card-act');
    if (worn) act.appendChild(el('span', 'eco-tag', 'WORN'));
    else if (owned) act.appendChild(button('ghost eco-btn', 'EQUIP', () => { this.eco.equip(c.id); this.selected = null; this.render(); }));
    else {
      const verdict = canBuy(s, c.id);
      const src = c.source;
      if (src.kind === 'shop') {
        const b = button('ghost eco-btn eco-buy', '', () => {
          if (this.eco.buy(c.id)) { this.selected = null; this.render(); setText(this.status, `${c.name} IS YOURS`); }
        });
        b.appendChild(gem(src.price));
        b.disabled = !verdict.ok;
        card.classList.toggle('locked', !verdict.ok);
        act.appendChild(b);
        if (!verdict.ok) act.appendChild(el('span', 'eco-why', verdict.reason === 'not enough shards' ? `NEED ${src.price - s.shards} MORE` : verdict.reason.toUpperCase()));
      } else act.appendChild(el('span', 'eco-why', c.blurb.toUpperCase()));
    }
    card.appendChild(act);
    // tapping a card shows it on CHAGY (a title has nothing to show)
    card.addEventListener('click', () => {
      if (c.slot === 'title') return;
      this.selected = this.selected === c.id ? null : c.id;
      this.eco.setPreview(c.slot, this.selected);
      this.render();
    });
    return card;
  }

  private renderBook(): void {
    const panel = this.book.querySelector('#book-panel') as HTMLElement;
    panel.replaceChildren();
    const total = CATALOG.filter((x) => this.shown(x)).length;
    const owned = this.eco.state.owned.length;
    panel.append(el('div', 'kicker', 'COLLECTION BOOK'), el('h2', undefined, `${owned} / ${total} COLLECTED`));
    for (const set of collectionBook(this.eco.state, this.eco.marketAvailable)) {
      const sec = el('div', 'eco-set');
      sec.appendChild(el('h3', undefined, `${SLOT_NAMES[set.slot]}  ${set.owned}/${set.entries.length}`));
      const grid = el('div', 'eco-grid');
      for (const e of set.entries) {
        const cell = el('div', `eco-cell${e.owned ? ' own' : ''}${e.equipped ? ' worn' : ''}`);
        if (e.item.color) {
          const sw = el('i', 'eco-swatch');
          const m = Math.max(1, ...e.item.color);
          sw.style.background = e.owned ? `rgb(${e.item.color.map((v) => Math.round(Math.pow(v / m, 1 / 2.2) * 255)).join(',')})` : '#1b2630';
          cell.appendChild(sw);
        }
        cell.append(el('b', undefined, e.owned ? e.item.name : '???'), el('span', undefined, e.owned ? (e.equipped ? 'WORN' : 'OWNED') : e.how));
        grid.appendChild(cell);
      }
      sec.appendChild(grid);
      panel.appendChild(sec);
    }
    const memories = this.eco.marketProgress();
    if (memories) {
      // the Debt Exchange's own sets: shown here as progress, and as the way to the page. Rewards for finished sets are in the grids above.
      const sec = el('div', 'eco-set');
      const have = memories.reduce((n, s) => n + s.have, 0);
      const all = memories.reduce((n, s) => n + s.total, 0);
      sec.appendChild(el('h3', undefined, `DEBT EXCHANGE MEMORIES  ${have}/${all}`));
      const grid = el('div', 'eco-grid');
      for (const s of memories) grid.appendChild(el('div', `eco-cell${s.have === s.total ? ' own' : ''}`)).append(el('b', undefined, s.name.toUpperCase()), el('span', undefined, `${s.have} / ${s.total}`));
      sec.appendChild(grid);
      const link = el('a', 'market-link', '⧗ OPEN THE DEBT EXCHANGE · NEW TAB');
      link.href = 'market.html';
      link.target = '_blank';
      link.rel = 'noopener';
      sec.appendChild(link);
      panel.appendChild(sec);
    }
    panel.appendChild(button('primary eco-back', 'BACK', () => this.close()));
  }
}
