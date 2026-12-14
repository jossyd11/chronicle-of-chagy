import { BY_ID, CATALOG, ECONOMY, SLOTS, SLOT_NAMES, canBuy, cardBook, collectionBook, seasonTrack, tierCost, type Cosmetic, type Slot } from '../../core/economy';
import type { EconomyFeature } from '../../game/economy/EconomyFeature';
import { button, el, setText } from '../social/dom';
import { CardsTab } from './CardsTab';
import { gem } from './gem';
import { persist } from '../../game/persist';

/**
 * The shop and the collection book. The shop is a panel on the right with the 3D view of CHAGY
 * left open: tapping an item previews it on him (the game's own light, so what you see is what you
 * get), BUY pays and wears it, EQUIP wears one you own. Text goes in through textContent only.
 */
export class ShopUi {
  private readonly shop = el('section', 'screen eco-screen');
  private readonly book = el('section', 'screen dim eco-screen eco-book');
  private readonly seasonScreen = el('section', 'screen dim eco-screen eco-book eco-seasonscreen');
  private readonly list = el('div', 'eco-list');
  private readonly tabs = el('div', 'eco-tabs');
  private readonly bal = el('span', 'eco-bal');
  private readonly status = el('div', 'eco-status');
  private slot: Slot = 'echo';
  private selected: string | null = null;
  private openNow: 'shop' | 'book' | 'season' | null = null;
  private bookTab: 'items' | 'cards' = 'items';
  private pendingFocus: string | null = null;
  private readonly cards = new CardsTab((focusKey) => { this.pendingFocus = focusKey ?? null; this.renderBook(); });

  constructor(private readonly eco: EconomyFeature, private readonly host: { openStudio(on: boolean): void }) {
    this.shop.id = 'shop';
    this.book.id = 'book';
    this.shop.hidden = true;
    this.book.hidden = true;
    this.seasonScreen.id = 'season';
    this.seasonScreen.hidden = true;
    const seasonPanel = el('div', 'panel wide eco-bookpanel');
    seasonPanel.id = 'season-panel';
    this.seasonScreen.appendChild(seasonPanel);
    const panel = el('div', 'eco-panel');
    const head = el('div', 'eco-panel-head');
    head.append(el('h2', undefined, 'SHOP'), this.bal);
    SLOTS.forEach((s) => {
      const t = button('ghost eco-tab', SLOT_NAMES[s], () => { this.slot = s; this.selected = null; this.eco.setPreview(s, null); this.render(); });
      t.dataset.slot = s;
      this.tabs.appendChild(t);
    });
    panel.append(head, this.tabs, this.list, this.status, button('primary eco-back', 'BACK', () => this.close()));
    this.shop.appendChild(panel);
    const bookPanel = el('div', 'panel wide eco-bookpanel');
    bookPanel.id = 'book-panel';
    this.book.appendChild(bookPanel);
    document.getElementById('app')?.append(this.shop, this.book, this.seasonScreen);
    if (!this.shop.parentElement) document.body.append(this.shop, this.book, this.seasonScreen);
    // starting a run closes the shop (the studio hands the scene back first)
    window.addEventListener('chagy:run-start', () => this.close());
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'Escape' || !this.openNow) return;
      if (this.openNow === 'book' && this.bookTab === 'cards' && this.cards.stepBack()) { this.renderBook(); return; }
      this.close();
    });
  }

  nameOf(id: string): string {
    return BY_ID.get(id)?.name ?? id;
  }

  refresh(): void {
    if (this.openNow === 'shop') this.render();
    if (this.openNow === 'book') this.renderBook();
    if (this.openNow === 'season') this.renderSeason();
  }

  openSeason(): void {
    this.close();
    this.openNow = 'season';
    this.seasonScreen.hidden = false;
    document.body.classList.add('eco-open');
    this.renderSeason();
    void this.loadBoard();
  }

  private renderSeason(): void {
    const panel = this.seasonScreen.querySelector('#season-panel') as HTMLElement;
    panel.replaceChildren();
    const se = this.eco.season;
    if (se.info.id === 0) {
      panel.append(el('div', 'kicker', 'SEASONS'), el('h2', undefined, `SEASON 1 STARTS IN ${se.info.daysLeft} DAY${se.info.daysLeft === 1 ? '' : 'S'}`), el('p', 'eco-blurb', 'A free track of 30 tiers, filled by the Legion XP your runs earn. Season cosmetics and titles are earned, never sold. Your rank, shards and items never reset.'));
    } else {
      panel.append(el('div', 'kicker', `SEASON ${se.info.id} · ${se.info.daysLeft} DAY${se.info.daysLeft === 1 ? '' : 'S'} LEFT`), el('h2', undefined, se.tier >= ECONOMY.season.tiers ? 'TRACK COMPLETE' : `TIER ${se.tier} OF ${ECONOMY.season.tiers}`));
      const bar = el('span', 'eco-bar wide');
      const fill = el('i');
      fill.style.width = `${Math.round(se.fraction * 100)}%`;
      bar.appendChild(fill);
      panel.append(bar);
      if (se.need > 0) panel.appendChild(el('small', 'eco-dim', `${se.into} / ${se.need} XP TO TIER ${se.tier + 1}`));
    }
    const grid = el('div', 'eco-grid eco-track');
    for (const t of seasonTrack(Math.max(1, se.info.id))) {
      const got = se.info.id > 0 && t.tier <= se.tier;
      const cell = el('div', `eco-cell${got ? ' own' : ''}${t.item ? ' item' : ''}`);
      if (t.item?.color) {
        const sw = el('i', 'eco-swatch');
        const m = Math.max(1, ...t.item.color);
        sw.style.background = `rgb(${t.item.color.map((v) => Math.round(Math.pow(v / m, 1 / 2.2) * 255)).join(',')})`;
        cell.appendChild(sw);
      }
      cell.append(el('b', undefined, `TIER ${t.tier}`), el('span', undefined, t.item ? t.item.name : `+${t.shards} SHARDS`), el('small', undefined, got ? 'EARNED' : `${tierCost(t.tier)} XP`));
      grid.appendChild(cell);
    }
    panel.appendChild(grid);
    const board = el('div', 'eco-board');
    board.id = 'season-board';
    board.appendChild(el('h3', undefined, 'SEASON BOARD'));
    board.appendChild(el('p', 'eco-dim', this.eco.serverLedger ? 'Loading…' : 'The season board is kept on our server: it appears when your progress is saved there.'));
    panel.appendChild(board);
    panel.appendChild(button('primary eco-back', 'BACK', () => this.close()));
  }

  private async loadBoard(): Promise<void> {
    const b = await this.eco.seasonBoard();
    const box = this.seasonScreen.querySelector('#season-board');
    if (!box || this.openNow !== 'season' || !this.eco.serverLedger) return;
    box.replaceChildren(el('h3', undefined, 'SEASON BOARD'));
    if (!b) { box.appendChild(el('p', 'eco-dim', 'Could not reach the season board. Try again later.')); return; }
    if (!b.rows.length) box.appendChild(el('p', 'eco-dim', 'No one on the board yet. Finish a run to be first.'));
    const ol = el('ol', 'eco-boardrows');
    for (const r of b.rows.slice(0, 20)) {
      const li = el('li', r.me ? 'me' : undefined);
      li.append(el('span', undefined, `${r.rank}. ${r.sign}`), el('b', undefined, `TIER ${r.tier}`));
      ol.appendChild(li);
    }
    box.appendChild(ol);
    if (b.me) box.appendChild(el('p', 'eco-dim', b.me.rank ? `YOU ARE ${b.me.sign} · #${b.me.rank}` : `YOU ARE ${b.me.sign} · NOT ON THE BOARD YET`));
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

  /** The BOOK, scrolled to YOUR PLAYER: the wallet and the Relics. */
  openWallet(): void {
    this.openBook();
    this.scrollToAccount();
  }

  private scrollToAccount(): void {
    requestAnimationFrame(() => this.book.querySelector('#eco-account')?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
  }

  openBook(): void {
    this.close();
    this.openNow = 'book';
    this.book.hidden = false;
    document.body.classList.add('eco-open');
    if (this.bookTab === 'cards') this.enterCards();
    else this.renderBook();
  }

  close(): void {
    if (!this.openNow) return;
    if (this.openNow === 'shop') this.host.openStudio(false);
    this.openNow = null;
    this.cards.leave();
    this.shop.hidden = true;
    this.book.hidden = true;
    this.seasonScreen.hidden = true;
    document.body.classList.remove('eco-open');
  }

  private render(): void {
    const s = this.eco.state;
    this.bal.replaceChildren(gem(s.shards), el('span', undefined, `  ·  RANK ${this.eco.progress.rank}`));
    for (const t of this.tabs.children) (t as HTMLElement).setAttribute('aria-pressed', String((t as HTMLElement).dataset.slot === this.slot));
    this.list.replaceChildren();
    for (const c of CATALOG.filter((x) => x.slot === this.slot)) this.list.appendChild(this.card(c));
    setText(this.status, '');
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
          const blocked = this.eco.buyBlocked();
          if (blocked) setText(this.status, blocked);
          else if (this.eco.buy(c.id)) { this.selected = null; this.render(); setText(this.status, `${c.name} IS YOURS`); }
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

  /** The Cards tab is opened: show what is new for this visit, then count it all as seen. */
  private enterCards(): void {
    const unseen = this.eco.unseenCards();
    // a player who already has cards gets one welcome instead of a pill on every card
    const welcome = this.eco.cardsNeverOpened;
    this.cards.enter(welcome ? [] : unseen, welcome ? unseen.length : 0);
    this.eco.markCardsSeen();
    this.renderBook();
  }

  private renderBook(): void {
    const panel = this.book.querySelector('#book-panel') as HTMLElement;
    // the panel is rebuilt on every change, so remember which control had focus and give it back
    const focusKey = this.pendingFocus ?? (document.activeElement as HTMLElement | null)?.dataset?.fk ?? null;
    this.pendingFocus = null;
    panel.replaceChildren();
    const total = CATALOG.length;
    const owned = this.eco.state.owned.length;
    const cardBookView = cardBook(this.eco.state);
    panel.append(el('div', 'kicker', 'COLLECTION BOOK'), el('h2', undefined, this.bookTab === 'cards' ? `${cardBookView.unlocked} / ${cardBookView.total} CARDS` : `${owned} / ${total} COLLECTED`));
    const tabs = el('div', 'eco-tabs eco-booktabs');
    const unseen = this.eco.unseenCards().length;
    for (const [id, label] of [['items', 'COSMETICS'], ['cards', 'CARDS']] as const) {
      const t = button('ghost eco-tab', label, () => {
        const was = this.bookTab;
        this.bookTab = id;
        if (id === 'cards' && was !== 'cards') this.enterCards();
        else { if (was === 'cards') this.cards.leave(); this.renderBook(); }
      });
      t.setAttribute('aria-pressed', String(this.bookTab === id));
      t.dataset.fk = `tab-${id}`;
      if (id === 'cards' && unseen > 0 && this.bookTab !== 'cards') {
        t.appendChild(el('i', 'eco-dot'));
        t.setAttribute('aria-label', `CARDS, ${unseen} new`);
      }
      tabs.appendChild(t);
    }
    panel.appendChild(tabs);
    if (this.bookTab === 'cards') this.cards.render(panel, this.eco.state);
    else for (const set of collectionBook(this.eco.state)) {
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
    panel.appendChild(button('primary eco-back', 'BACK', () => this.close()));
    if (!this.eco.serverLedger && this.eco.ledgerWanted) {
      const off = el('div', 'eco-account');
      off.id = 'eco-account';
      off.append(el('h3', undefined, 'YOUR PLAYER · WALLET · RELICS'), el('p', 'eco-dim', 'Your wallet and Relics need your progress saved on our server, which could not be reached just now. Check your connection.'));
      off.appendChild(button('ghost eco-btn', 'TRY AGAIN', async () => {
        off.querySelector('.eco-status')?.remove();
        const on = await this.eco.retryLedger();
        if (on) { this.renderBook(); this.scrollToAccount(); } else off.appendChild(el('p', 'eco-status', 'Still not reachable. Try again in a minute.'));
      }));
      panel.appendChild(off);
    }
    if (!this.eco.serverLedger && !this.eco.ledgerWanted) {
      const elsewhere = el('div', 'eco-account');
      elsewhere.id = 'eco-account';
      elsewhere.append(el('h3', undefined, 'WALLET · RELICS'), el('p', 'eco-dim', 'Linking a Solana wallet and minting Relics work in the YAWA ZONE app and at yawazoneera.netlify.app.'));
      panel.appendChild(elsewhere);
    }
    if (this.eco.serverLedger) {
      const acct = el('div', 'eco-account');
      acct.id = 'eco-account';
      panel.appendChild(acct);
      void this.renderAccount(acct);
      const relics = el('div', 'eco-account eco-relics');
      panel.appendChild(relics);
      void this.renderRelics(relics);
    }
    // the store's rule, and the player's right: erase everything the game keeps about them
    const del = button('ghost eco-delete', 'DELETE MY PROGRESS', () => void this.deleteProgress(del));
    panel.appendChild(del);
    if (focusKey) panel.querySelector<HTMLElement>(`[data-fk="${focusKey}"]`)?.focus({ preventScroll: true });
  }

  /** Your player and its wallet (P8 E3): link one to restore your progress on another device. */
  private async renderAccount(box: HTMLElement, msg = ''): Promise<void> {
    const l = this.eco.account;
    if (!l) return;
    box.replaceChildren(el('h3', undefined, 'YOUR PLAYER'), el('p', 'eco-dim', 'Loading…'));
    const a = await l.account();
    box.replaceChildren(el('h3', undefined, 'YOUR PLAYER'));
    if (!a) { box.appendChild(el('p', 'eco-dim', 'Could not reach the server.')); return; }
    box.appendChild(el('p', 'eco-blurb', `${a.sign} · progress saved on our server`));
    if (a.wallet) {
      box.appendChild(el('p', 'eco-dim', `WALLET ${a.wallet.slice(0, 4)}…${a.wallet.slice(-4)} · restores this progress on another device`));
      box.appendChild(button('ghost eco-btn', 'UNLINK WALLET', async () => { await l.unlinkWallet(); void this.renderAccount(box, 'Wallet unlinked.'); }));
    } else {
      box.appendChild(el('p', 'eco-dim', 'Link a Solana wallet to keep this progress if you change device. It only signs a message: no transaction, no fee.'));
      const row = el('div', 'eco-actions');
      row.append(button('ghost eco-btn', 'LINK WALLET', () => void this.walletFlow(box, 'link')), button('ghost eco-btn', 'RESTORE WITH WALLET', () => void this.walletFlow(box, 'restore')));
      box.appendChild(row);
    }
    if (msg) box.appendChild(el('p', 'eco-status', msg));
  }

  /** RELICS: achievements as on-chain collectibles, minted free to the linked wallet. */
  private async renderRelics(box: HTMLElement, msg = ''): Promise<void> {
    const l = this.eco.account;
    if (!l) return;
    box.replaceChildren(el('h3', undefined, 'RELICS'), el('p', 'eco-dim', 'Loading…'));
    const v = await l.relics();
    box.replaceChildren(el('h3', undefined, 'RELICS'));
    if (!v) { box.appendChild(el('p', 'eco-dim', 'Could not reach the server.')); return; }
    box.appendChild(el('p', 'eco-dim', `Achievements as collectibles on Solana${v.network === 'devnet' ? ' (devnet, the test network, for now)' : ''}, minted free to your linked wallet: no fee, nothing to approve.${v.wallet ? '' : ' Link a wallet above to mint.'}`));
    const grid = el('div', 'eco-grid eco-track');
    const cluster = v.network === 'devnet' ? '?cluster=devnet' : '';
    for (const r of v.relics) {
      const cell = el('div', `eco-cell${r.minted ? ' own' : ''}${r.earned ? ' item' : ''}`);
      const img = el('img', 'eco-relic');
      img.src = `${this.eco.siteBase}/relics/art/${r.id}.png`;
      img.alt = '';
      img.loading = 'lazy';
      cell.append(img, el('b', undefined, r.name));
      if (r.minted) {
        const a = el('a', 'eco-blurb', 'MINTED · VIEW ON SOLANA');
        a.href = `https://explorer.solana.com/address/${r.minted.asset}${cluster}`;
        a.target = '_blank';
        a.rel = 'noopener';
        cell.appendChild(a);
      } else if (r.earned && v.wallet) {
        const b = button('ghost eco-btn', 'MINT', async () => {
          b.disabled = true;
          b.textContent = 'MINTING…';
          const res = await l.mintRelic(r.id);
          void this.renderRelics(box, typeof res === 'string' ? res : `${r.name} is in your wallet.`);
        });
        cell.appendChild(b);
      } else cell.appendChild(el('small', undefined, r.earned ? 'EARNED · LINK A WALLET' : r.how));
      grid.appendChild(cell);
    }
    box.appendChild(grid);
    if (msg) box.appendChild(el('p', 'eco-status', msg));
  }

  /**
   * What the player is about to see, before the wallet opens: a sign-in, not a payment. Shown
   * once per device, so a wallet's own screen is never a surprise.
   */
  private walletIntro(box: HTMLElement, purpose: 'link' | 'restore'): Promise<boolean> {
    const seen = persist.getItem('chagy.wallet.intro') === '1';
    if (seen) return Promise.resolve(true);
    return new Promise((done) => {
      box.querySelector('.eco-intro')?.remove();
      const card = el('div', 'eco-intro');
      card.append(
        el('b', undefined, purpose === 'link' ? 'LINK YOUR WALLET IN 3 TAPS' : 'RESTORE IN 3 TAPS'),
        el('ol', undefined),
      );
      const ol = card.querySelector('ol')!;
      for (const t of [
        'Your wallet app opens (on a Seeker: the Seed Vault Wallet).',
        'Tap CONNECT for YAWA ZONE.',
        'Tap SIGN IN for yawazoneera.netlify.app, the game\'s site. It is a signature only: no transaction, no fee, nothing leaves your wallet.',
      ]) ol.appendChild(el('li', undefined, t));
      card.appendChild(el('p', 'eco-dim', 'Some wallets show a general note for new apps. YAWA ZONE never asks you to send funds or approve a transaction to link or mint.'));
      const row = el('div', 'eco-actions');
      row.append(
        button('primary eco-btn', 'OPEN MY WALLET', () => { persist.setItem('chagy.wallet.intro', '1'); card.remove(); done(true); }),
        button('ghost eco-btn', 'NOT NOW', () => { card.remove(); done(false); }),
      );
      card.appendChild(row);
      box.appendChild(card);
    });
  }

  private async walletFlow(box: HTMLElement, purpose: 'link' | 'restore'): Promise<void> {
    const l = this.eco.account;
    if (!l) return;
    const say = (t: string): void => { box.querySelector('.eco-status')?.remove(); box.appendChild(el('p', 'eco-status', t)); };
    if (purpose === 'restore' && !window.confirm('Restore the progress linked to your wallet? This device then shows that progress instead of what it has now.')) return;
    if (!(await this.walletIntro(box, purpose))) return;
    const { isNativeApp, SolanaWallet, walletFailure } = await import('./nativeWallet');
    const { siwsTemplate } = await import('../../core/solana/siws');
    const native = isNativeApp();
    let picked: import('./walletConnect').StdWallet | null = null;
    // one wallet visit per tap: a second tap while the wallet is open is ignored
    const buttons = [...box.querySelectorAll<HTMLButtonElement>('.eco-actions button')];
    const sign = async (ask: { siws: import('../../core/solana/siws').SiwsInput }, name: string): Promise<{ address: string; signature: string; signedMessage: string }> => {
      say(`Opening ${name}: tap CONNECT, then SIGN IN…`);
      // Sign In With Solana: the wallet shows a sign-in for our site, not an unknown message
      if (native) return SolanaWallet.signIn({ template: siwsTemplate(ask.siws) });
      return (await import('./walletConnect')).signInWithWallet(picked!, ask.siws);
    };
    const finish = async (name: string): Promise<void> => {
      let step = 'nonce';
      buttons.forEach((b) => (b.disabled = true));
      try {
        const ask = await l.walletMessage(purpose);
        if (!ask) return say('Could not reach the server. Check your connection and try again.');
        step = 'wallet';
        const { address, signature, signedMessage } = await sign(ask, name);
        step = 'server';
        say('Signed. Saving…');
        if (purpose === 'link') {
          const err = await l.linkWallet(address, signature, signedMessage);
          if (err) walletReport(purpose, step, 'SERVER', err);
          if (!err) this.renderBook();
          return void this.renderAccount(box, err ?? 'Wallet linked.');
        }
        const st = await l.restoreWithWallet(address, signature, signedMessage);
        if (typeof st === 'string') {
          walletReport(purpose, step, 'SERVER', st);
          return say(st);
        }
        this.eco.adoptRestored(st);
        this.renderBook();
      } catch (err) {
        const f = native ? walletFailure(err) : { code: 'WEB', text: err instanceof Error && err.message ? err.message : 'The wallet did not sign in.' };
        walletReport(purpose, step, f.code, err instanceof Error ? err.message : String(err));
        say(f.text);
      } finally {
        buttons.forEach((b) => (b.disabled = false));
      }
    };
    // in the Android app: the phone's wallet app (Seed Vault on a Seeker) through Mobile Wallet Adapter
    if (native) {
      const ok = await SolanaWallet.available().then((r) => r.available).catch(() => false);
      if (!ok) return say('No Solana wallet app found on this phone. On a Seeker, set up the Seed Vault Wallet; elsewhere install Phantom or Solflare.');
      return finish('your wallet');
    }
    const { findWallets } = await import('./walletConnect');
    const wallets = await findWallets(location.origin);
    if (!wallets.length) return say('No Solana wallet found. Install Phantom or Solflare in this browser, or open the game in your phone\'s browser.');
    const go = async (w: (typeof wallets)[number]): Promise<void> => {
      picked = w;
      await finish(w.name);
    };
    if (wallets.length === 1) return go(wallets[0]);
    const pick = el('div', 'eco-actions');
    for (const w of wallets) pick.appendChild(button('ghost eco-btn', w.name.toUpperCase(), () => { pick.remove(); void go(w); }));
    box.appendChild(pick);
  }

  private async deleteProgress(b: HTMLButtonElement): Promise<void> {
    const where = this.eco.serverLedger ? 'on this device and on our server' : 'on this device';
    if (!window.confirm(`Delete all your shards, rank, items and titles ${where}? This cannot be undone.`)) return;
    b.disabled = true;
    const ok = await this.eco.deleteProgress();
    b.disabled = false;
    b.textContent = ok ? 'PROGRESS DELETED' : 'COULD NOT REACH THE SERVER · TRY AGAIN';
    if (ok) this.renderBook();
  }
}

/**
 * Test builds only: a failed wallet sign-in goes to the developer's crash reports (/api/diag,
 * kept 3 days), so a problem with one wallet app can be fixed without guessing. The step and the
 * wallet's error only: no address, signature or player id.
 */
function walletReport(purpose: string, step: string, code: string, detail: string): void {
  if (import.meta.env.MODE !== 'android-staging') return;
  const text = `WALLET ${purpose.toUpperCase()} FAILED\nstep: ${step}\ncode: ${code}\ndetail: ${detail.replace(/[1-9A-HJ-NP-Za-km-z]{32,44}/g, '<address>').slice(0, 600)}\nwhen: ${new Date().toISOString()}\nua: ${navigator.userAgent}`;
  void fetch('https://yawazoneera.netlify.app/api/diag/report', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ pkg: 'app.chronicleofchagy.staging', device: navigator.userAgent.slice(0, 120), text }),
  }).catch(() => undefined);
}
