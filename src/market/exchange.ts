/** The Back Room: your Memories, and Memories other hunters are selling for SOL. */
import { LAMPORTS_PER_SOL } from '@solana/web3.js';
import { PROGRAM_ID, fetchListings, fetchRelics, instructions, type Listing, type Relic } from './chain';
import { memoryByFile } from '../core/market/memories';
import { SPARE_PRICE_SOL, spareIds } from '../core/market/sets';
import { publishMemories } from './bridge';
import { renderSets } from './setsView';
import { HOSTS, S } from './strings';
import { playStory } from './story';
import { $, action, el, readTwice, say, short, state, toast, wallet as currentWallet } from './ui';
import { send } from './wallet';

function card(relic: Relic, note: string): HTMLElement {
  const box = el('article', 'relic');
  // art exists only for the 19 Memories: anything else (an old devnet relic) gets a plain frame, with no request that would fail
  const known = !!memoryByFile(relic.slug);
  const img = known ? el('img') : el('div', 'art-missing', '?');
  if (img instanceof HTMLImageElement) {
    img.src = `relics/${relic.slug}.svg`;
    img.alt = relic.name;
  }
  const link = el('a', '', note);
  link.href = `https://explorer.solana.com/address/${relic.address.toBase58()}?cluster=devnet`;
  link.target = '_blank';
  link.rel = 'noopener';
  box.append(img, el('strong', '', relic.name), link);
  return box;
}

/** A spare copy: one tap lists it at a standard price for its rarity. */
function spareCard(relic: Relic): HTMLElement {
  const box = card(relic, S.backRoom.explorer);
  const sol = SPARE_PRICE_SOL[memoryByFile(relic.slug)?.rarity ?? 0];
  const sell = el('button', 'primary', S.backRoom.sellSpare(sol));
  action(sell, async () => {
    const me = currentWallet();
    await send(me, [instructions.listRelic(me.publicKey, relic.address, BigInt(Math.round(sol * LAMPORTS_PER_SOL)))]);
    toast(S.backRoom.onShelf(relic.name));
    say('host-back-room', 'squirrel', HOSTS.squirrel.spare);
    refreshSoon();
  });
  box.append(el('span', 'tag dup', S.backRoom.spare), sell);
  return box;
}

function mine(relic: Relic): HTMLElement {
  const box = card(relic, S.backRoom.explorer);
  const price = el('input');
  price.type = 'number';
  price.min = '0.001';
  price.step = '0.001';
  price.value = '0.05';
  price.ariaLabel = S.backRoom.priceLabel(relic.name);
  const sell = el('button', '', S.backRoom.sell);
  action(sell, async () => {
    const lamports = Math.round(Number(price.value) * LAMPORTS_PER_SOL);
    if (!(lamports > 0)) throw new Error(S.backRoom.enterPrice);
    const me = currentWallet();
    await send(me, [instructions.listRelic(me.publicKey, relic.address, BigInt(lamports))]);
    toast(S.backRoom.onShelf(relic.name));
    say('host-back-room', 'squirrel', HOSTS.squirrel.selling);
    refreshSoon();
  });
  box.append(price, sell);
  return box;
}

function offer(l: Listing): HTMLElement {
  const own = state.wallet ? l.seller.equals(state.wallet.publicKey) : false;
  const box = card(l.relic, own ? S.backRoom.yourListing : S.backRoom.seller(short(l.seller)));
  const button = el('button', '', own ? S.backRoom.withdraw : S.backRoom.buy(Number(l.price) / LAMPORTS_PER_SOL));
  action(button, async () => {
    const me = currentWallet();
    const instruction = own
      ? instructions.cancelListing(me.publicKey, l.relic.address)
      : instructions.buyRelic(me.publicKey, l.seller, l.relic.address, l.price);
    await send(me, [instruction]);
    toast(own ? S.backRoom.withdrawn : S.backRoom.bought(l.relic.name));
    refreshSoon();
  });
  box.append(button);
  return box;
}

/** The file stems of the Memories the player owns, from the last refresh. */
export const ownedFiles = new Set<string>();
let known = false;
export const ownedKnown = (): boolean => known;

const empty = (text: string): HTMLElement => el('p', 'empty', text);

export async function refreshExchange(): Promise<void> {
  const collection = $('collection');
  const market = $('listings');
  $('sets').hidden = $('sets-heading').hidden = !PROGRAM_ID;
  if (!PROGRAM_ID) {
    collection.replaceChildren(empty(S.backRoom.offline));
    market.replaceChildren(empty(S.backRoom.emptyShelf));
    say('host-back-room', 'squirrel', HOSTS.squirrel.terms);
    return;
  }
  const [relics, listings] = await Promise.all([state.wallet ? fetchRelics(state.wallet.publicKey) : Promise.resolve([]), fetchListings()]);
  ownedFiles.clear();
  for (const r of relics) ownedFiles.add(r.slug);
  known = !!state.wallet;
  if (known) publishMemories(ownedFiles); // the game's Collection Book grants the rewards of finished sets
  const spare = spareIds(relics.map((r) => ({ id: r.address.toBase58(), file: r.slug })));
  renderSets($('sets'), ownedFiles, (set) => playStory(set, false));
  collection.replaceChildren(...(relics.length ? relics.map((r) => (spare.has(r.address.toBase58()) ? spareCard(r) : mine(r))) : [empty(S.backRoom.noneYet)]));
  market.replaceChildren(...(listings.length ? listings.map(offer) : [empty(S.backRoom.emptyShelf)]));
  if (!listings.length) say('host-back-room', 'squirrel', HOSTS.squirrel.empty);
  else say('host-back-room', 'squirrel', HOSTS.squirrel.terms);
}

/**
 * The public RPC can lag a few seconds behind a confirmed transaction, so a read straight after an
 * action may still show the old state. Look now, then again twice. The first look of a page load has
 * nothing stale to wait out, so it passes `again = false` and does not add to the RPC's load.
 */
export function refreshSoon(again = true): void {
  void readTwice(refreshExchange, S.errors.loadFailed);
  if (again) for (const ms of [2500, 6000]) window.setTimeout(() => void refreshExchange().catch(() => undefined), ms);
}
