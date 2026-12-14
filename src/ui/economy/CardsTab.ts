import { CARD_SERIES_SIZE, PILOT_SET_SIZE, cardBook, type CardBookEntry, type EconomyState } from '../../core/economy';
import { CARD_VAULT_URL } from '../../config/brand';
import { HOST } from '../../game/hostPlatform';
import { button, el } from '../social/dom';
import { CARD_BACK, cardImage } from './cardImages';
import { CARD_VIEWS } from './cardsData';

/**
 * The Cards tab of the Collection Book: the Series 1 pilot cards, unlocked by play. A card you have
 * shows its art; one you have not is a silhouette with how to get it. Everything is built from the
 * player's saved numbers (core/economy/cards.ts) and bundled pictures, so it works offline. Cards
 * are cosmetic: nothing here reads or changes anything that touches play. Text goes in through
 * textContent only.
 */
export class CardsTab {
  private openId: string | null = null;
  private back = false;
  /** Cards unlocked since the tab was last shown, for this visit only (a NEW pill each). */
  private fresh = new Set<string>();
  /** How many cards an existing player already holds, for the one-time welcome (0: no welcome). */
  private intro = 0;

  /** `changed` re-draws the book; `focusKey` names the control that should keep keyboard focus afterwards. */
  constructor(private readonly changed: (focusKey?: string) => void) {}

  /** The tab is being shown: remember what is new, for this visit. */
  enter(fresh: readonly string[], intro: number): void {
    this.fresh = new Set(fresh);
    this.intro = intro;
  }

  /** The tab is left (or the book closed): the NEW pills and the welcome go. */
  leave(): void {
    this.fresh.clear();
    this.intro = 0;
    this.stepBack();
  }

  /** True if a card was open (and is now closed), so Escape can step back before closing the book. */
  stepBack(): boolean {
    const was = this.openId !== null;
    this.openId = null;
    this.back = false;
    return was;
  }

  render(host: HTMLElement, state: EconomyState): void {
    const book = cardBook(state);
    if (this.openId && !book.entries.find((e) => e.card.id === this.openId)?.unlocked) this.openId = null;
    host.appendChild(this.openId ? this.detail(book.entries.find((e) => e.card.id === this.openId)!) : this.grid(book));
  }

  private picture(id: string, cls: string, alt: string): HTMLElement {
    const src = cardImage(id);
    if (!src) return el('div', `${cls} eco-cardblank`);
    const img = el('img', cls);
    img.src = src;
    img.alt = alt;
    img.width = 520;
    img.height = 728;
    img.loading = 'lazy';
    img.decoding = 'async';
    return img;
  }

  private grid(book: ReturnType<typeof cardBook>): HTMLElement {
    const root = el('div', 'eco-cards');
    const head = el('div', 'eco-cardhead');
    head.append(el('h3', undefined, `SERIES 1  ${book.unlocked}/${book.total}`));
    if (this.intro > 0) head.appendChild(el('p', 'eco-cardintro', `Trading cards are here. Your progress has already unlocked ${this.intro} of the ${book.total}. Play to find the rest.`));
    const bar = el('span', 'eco-bar wide');
    const fill = el('i');
    fill.style.width = `${Math.round((book.unlocked / book.total) * 100)}%`;
    bar.appendChild(fill);
    head.appendChild(bar);
    const pilot = book.entries.filter((e) => e.card.number <= PILOT_SET_SIZE);
    const pilotHave = pilot.filter((e) => e.unlocked).length;
    head.appendChild(el('p', 'eco-cardnote', pilotHave === PILOT_SET_SIZE
      ? `PILOT SET COMPLETE · CHRONICLER TITLE EARNED. Wear it in the shop.${book.complete ? ' Every card found.' : ' More cards are still out there.'}`
      : `Unlock cards 1 to ${PILOT_SET_SIZE} (the pilot set, ${pilotHave}/${PILOT_SET_SIZE} so far) to earn the CHRONICLER title. Cards are collectibles: they never change how the game plays. The full series is planned at ${CARD_SERIES_SIZE}.`));
    // the public Card Vault is a web-only gallery of the same cards; never on a host that blocks external links
    if (HOST.externalLinks) {
      const a = el('a', 'eco-cardvault', 'VIEW IN THE CARD VAULT');
      a.href = CARD_VAULT_URL;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      head.appendChild(a);
    }
    root.appendChild(head);
    const grid = el('div', 'eco-cardgrid');
    for (const e of book.entries) grid.appendChild(this.cell(e));
    root.appendChild(grid);
    return root;
  }

  private cell(e: CardBookEntry): HTMLElement {
    const v = CARD_VIEWS[e.card.id];
    const num = String(e.card.number).padStart(3, '0');
    const wrap = el('div', `eco-cardcell ${e.unlocked ? 'own' : 'locked'}`);
    wrap.style.setProperty('--glow', v?.glow ?? '#6ff7ff');
    const face = e.unlocked
      ? button('eco-cardface', '', () => { this.openId = e.card.id; this.back = false; this.changed('flip'); })
      : el('div', 'eco-cardface');
    const isNew = e.unlocked && this.fresh.has(e.card.id);
    if (e.unlocked) face.setAttribute('aria-label', `${isNew ? 'New. ' : ''}${v?.name ?? e.card.id}, ${v?.rarityLabel.toLowerCase()} ${v?.typeLabel.toLowerCase()} card. Open it.`);
    else face.setAttribute('role', 'img'), face.setAttribute('aria-label', `Card ${num}, locked. ${e.how}.`);
    if (e.unlocked) {
      face.dataset.fk = `card-${e.card.id}`;
      face.appendChild(this.picture(e.card.id, 'eco-cardimg', v?.alt ?? ''));
    } else {
      // a locked card is a plain tile: its picture is never loaded or shown
      face.appendChild(el('div', 'eco-cardimg eco-cardblank', num));
    }
    wrap.appendChild(face);
    if (isNew) wrap.appendChild(el('i', 'eco-cardnew', 'NEW'));
    wrap.append(
      el('b', undefined, e.unlocked ? (v?.name ?? e.card.id) : '???'),
      el('span', undefined, e.unlocked ? (v?.rarityLabel ?? '') : `${e.how} · ${e.have}/${e.need}`),
    );
    // Addendum A: a locked card can point to where it can be found. Empty until real listings exist, and never on a host that blocks links.
    if (!e.unlocked && e.find && HOST.externalLinks) {
      const a = el('a', 'eco-cardfind', 'FIND THIS CARD');
      a.href = e.find;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      wrap.appendChild(a);
    }
    return wrap;
  }

  private detail(e: CardBookEntry): HTMLElement {
    const v = CARD_VIEWS[e.card.id];
    const root = el('div', 'eco-carddetail');
    root.style.setProperty('--glow', v?.glow ?? '#6ff7ff');
    const flip = el('div', `eco-flip${this.back ? ' back' : ''}`);
    flip.append(this.picture(e.card.id, 'eco-cardimg front', v?.alt ?? ''), this.picture(CARD_BACK, 'eco-cardimg rear', 'The back of every card: the YAWA ZONE rift emblem.'));
    const info = el('div', 'eco-cardinfo');
    info.append(el('h3', undefined, v?.name ?? e.card.id));
    if (v?.subtitle) info.appendChild(el('p', 'eco-cardsub', v.subtitle));
    info.appendChild(el('p', 'eco-cardtags', `${v?.rarityLabel ?? ''} · ${v?.typeLabel ?? ''} · ${v?.mark ?? ''}`));
    const stats = el('div', 'eco-cardstats');
    for (const s of v?.stats ?? []) {
      const c = el('div');
      c.append(el('span', undefined, s.label), el('b', undefined, s.value));
      stats.appendChild(c);
    }
    info.appendChild(stats);
    if (v?.flavour) info.appendChild(el('p', 'eco-cardquote', `“${v.flavour}”`));
    const row = el('div', 'eco-cardrow');
    // the flip changes a class on the card that is already on screen, so the turn animates and focus stays on the button
    const flipBtn = button('ghost', this.back ? 'SHOW FRONT' : 'SHOW BACK', () => {
      this.back = !this.back;
      flip.classList.toggle('back', this.back);
      flipBtn.textContent = this.back ? 'SHOW FRONT' : 'SHOW BACK';
    });
    flipBtn.dataset.fk = 'flip';
    const all = button('ghost', 'ALL CARDS', () => { const id = this.openId; this.openId = null; this.back = false; this.changed(id ? `card-${id}` : undefined); });
    all.dataset.fk = 'all';
    row.append(flipBtn, all);
    info.appendChild(row);
    root.append(flip, info);
    return root;
  }
}
