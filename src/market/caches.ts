/** Time Caches: pay, MagicBlock VRF rolls, the relic is minted to you. Practice rolls before deployment. */
import { CACHE_PRICE_SOL, KINDS, RARITIES, REWARD_CACHE_PRICE_SOL, rollRelic } from '../core/market/rules';
import { PROGRAM_ID, base, decodeHunter, decodeRelic, instructions, pda } from './chain';
import { $, action, el, sleep, state, toast } from './ui';
import { send } from './wallet';

function reveal(slug: string, title: string, note: string): void {
  const rarity = slug.split('-')[1];
  const stage = $('cache-stage');
  stage.className = `stage open ${rarity}`;
  const img = el('img');
  img.src = `relics/${slug}.svg`;
  img.alt = title;
  stage.replaceChildren(img, el('strong', '', title), el('span', '', note));
}

const shaking = (label: string): void => {
  const stage = $('cache-stage');
  stage.className = 'stage shaking';
  stage.replaceChildren(el('div', 'cache'), el('span', '', label));
};

async function practice(): Promise<void> {
  shaking('Practice roll…');
  await sleep(1100);
  const [a, b] = crypto.getRandomValues(new Uint32Array(2));
  const r = rollRelic(a, b);
  const kind = KINDS[r.kind];
  const rarity = RARITIES[r.rarity];
  reveal(`${kind.slug}-${rarity.slug}`, `${rarity.name} ${kind.name}`, 'Practice roll: made in your browser, nothing minted.');
}

async function onchain(reward: boolean): Promise<void> {
  const wallet = state.wallet;
  shaking('Waiting for your signature…');
  try {
    const seed = crypto.getRandomValues(new Uint8Array(1))[0];
    await send(wallet, [instructions.openCache(wallet.publicKey, seed, reward)]);
    shaking('MagicBlock VRF is rolling…');
    const hunter = await base.getAccountInfo(pda.hunter(wallet.publicKey));
    if (!hunter) throw new Error('Hunter account not found.');
    const asset = pda.relic(wallet.publicKey, decodeHunter(hunter.data).serial);
    for (let tries = 0; tries < 40; tries++) {
      const info = await base.getAccountInfo(asset);
      if (info) {
        const relic = decodeRelic(asset, info.data);
        reveal(relic.slug, relic.name, 'Rolled by VRF and minted to your wallet.');
        window.dispatchEvent(new Event('relics-changed'));
        return;
      }
      await sleep(750);
    }
    toast('The VRF answer is taking long. The relic will appear in your collection.', true);
  } finally {
    const stage = $('cache-stage');
    if (stage.classList.contains('shaking')) {
      stage.className = 'stage';
      stage.replaceChildren(el('div', 'cache'));
    }
  }
}

export function initCaches(): void {
  const open = $<HTMLButtonElement>('cache-open');
  const reward = $<HTMLButtonElement>('cache-reward');
  open.textContent = PROGRAM_ID ? `RIP A TIME CACHE · ${CACHE_PRICE_SOL} SOL` : 'RIP A PRACTICE CACHE';
  reward.textContent = `STREAK CACHE · ${REWARD_CACHE_PRICE_SOL} SOL`;
  reward.hidden = !PROGRAM_ID;
  action(open, () => (PROGRAM_ID ? onchain(false) : practice()));
  action(reward, () => onchain(true));
  const odds = $('odds');
  for (const r of RARITIES) {
    const li = el('li', '', `${r.name} ${r.chance}%`);
    li.style.color = r.color;
    odds.append(li);
  }
}
