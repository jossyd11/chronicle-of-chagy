/** The Back Room: your Memories, and Memories other hunters are selling for SOL. */
import { LAMPORTS_PER_SOL } from '@solana/web3.js';
import { PROGRAM_ID, fetchListings, fetchRelics, instructions, type Listing, type Relic } from './chain';
import { HOSTS, S } from './strings';
import { $, action, el, say, short, state, toast } from './ui';
import { send } from './wallet';

function card(relic: Relic, note: string): HTMLElement {
  const box = el('article', 'relic');
  const img = el('img');
  img.src = `relics/${relic.slug}.svg`;
  img.alt = relic.name;
  const link = el('a', '', note);
  link.href = `https://explorer.solana.com/address/${relic.address.toBase58()}?cluster=devnet`;
  link.target = '_blank';
  link.rel = 'noopener';
  box.append(img, el('strong', '', relic.name), link);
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
    await send(state.wallet, [instructions.listRelic(state.wallet.publicKey, relic.address, BigInt(lamports))]);
    toast(S.backRoom.onShelf(relic.name));
    say('host-back-room', 'squirrel', HOSTS.squirrel.selling);
    await refreshExchange();
  });
  box.append(price, sell);
  return box;
}

function offer(l: Listing): HTMLElement {
  const own = l.seller.equals(state.wallet.publicKey);
  const box = card(l.relic, own ? S.backRoom.yourListing : S.backRoom.seller(short(l.seller)));
  const button = el('button', '', own ? S.backRoom.withdraw : S.backRoom.buy(Number(l.price) / LAMPORTS_PER_SOL));
  action(button, async () => {
    const wallet = state.wallet.publicKey;
    const instruction = own
      ? instructions.cancelListing(wallet, l.relic.address)
      : instructions.buyRelic(wallet, l.seller, l.relic.address, l.price);
    await send(state.wallet, [instruction]);
    toast(own ? S.backRoom.withdrawn : S.backRoom.bought(l.relic.name));
    await refreshExchange();
  });
  box.append(button);
  return box;
}

const empty = (text: string): HTMLElement => el('p', 'empty', text);

export async function refreshExchange(): Promise<void> {
  const collection = $('collection');
  const market = $('listings');
  if (!PROGRAM_ID) {
    collection.replaceChildren(empty(S.backRoom.offline));
    market.replaceChildren(empty(S.backRoom.emptyShelf));
    say('host-back-room', 'squirrel', HOSTS.squirrel.terms);
    return;
  }
  const [relics, listings] = await Promise.all([fetchRelics(state.wallet.publicKey), fetchListings()]);
  collection.replaceChildren(...(relics.length ? relics.map(mine) : [empty(S.backRoom.noneYet)]));
  market.replaceChildren(...(listings.length ? listings.map(offer) : [empty(S.backRoom.emptyShelf)]));
  if (!listings.length) say('host-back-room', 'squirrel', HOSTS.squirrel.empty);
  else say('host-back-room', 'squirrel', HOSTS.squirrel.terms);
}
