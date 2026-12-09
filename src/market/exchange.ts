/** The Relic Exchange: your collection, and relics other hunters are selling for SOL. */
import { LAMPORTS_PER_SOL } from '@solana/web3.js';
import { PROGRAM_ID, fetchListings, fetchRelics, instructions, type Listing, type Relic } from './chain';
import { $, action, el, short, state, toast } from './ui';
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
  const box = card(relic, 'View on Explorer');
  const price = el('input');
  price.type = 'number';
  price.min = '0.001';
  price.step = '0.001';
  price.value = '0.05';
  price.ariaLabel = `Price in SOL for ${relic.name}`;
  const sell = el('button', '', 'SELL');
  action(sell, async () => {
    const lamports = Math.round(Number(price.value) * LAMPORTS_PER_SOL);
    if (!(lamports > 0)) throw new Error('Enter a price in SOL.');
    await send(state.wallet, [instructions.listRelic(state.wallet.publicKey, relic.address, BigInt(lamports))]);
    toast(`${relic.name} is on sale.`);
    await refreshExchange();
  });
  box.append(price, sell);
  return box;
}

function offer(l: Listing): HTMLElement {
  const own = l.seller.equals(state.wallet.publicKey);
  const box = card(l.relic, own ? 'Your listing' : `Seller ${short(l.seller)}`);
  const button = el('button', '', own ? 'WITHDRAW' : `BUY · ${Number(l.price) / LAMPORTS_PER_SOL} SOL`);
  action(button, async () => {
    const wallet = state.wallet.publicKey;
    const instruction = own
      ? instructions.cancelListing(wallet, l.relic.address)
      : instructions.buyRelic(wallet, l.seller, l.relic.address, l.price);
    await send(state.wallet, [instruction]);
    toast(own ? 'Listing withdrawn.' : `${l.relic.name} is yours.`);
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
    collection.replaceChildren(empty('Opens when the program is deployed to devnet.'));
    market.replaceChildren(empty('Nothing for sale yet.'));
    return;
  }
  const [relics, listings] = await Promise.all([fetchRelics(state.wallet.publicKey), fetchListings()]);
  collection.replaceChildren(...(relics.length ? relics.map(mine) : [empty('No relics yet. Rip a Time Cache.')]));
  market.replaceChildren(...(listings.length ? listings.map(offer) : [empty('Nothing for sale yet.')]));
}
