/** Stasis Bubbles: pay, MagicBlock VRF rolls, the Memory is minted to you. Practice rolls before deployment. */
import { MEMORIES, memoryByFile, memoryFile, rollMemory } from '../core/market/memories';
import { CACHE_PRICE_SOL, RARITIES, REWARD_CACHE_PRICE_SOL } from '../core/market/rules';
import { PROGRAM_ID, base, decodeHunter, decodeRelic, instructions, pda } from './chain';
import { HOSTS, MEMORY_LINES, S } from './strings';
import { $, action, el, say, sleep, toast, wallet as currentWallet } from './ui';
import { leaveFirstVisit } from './visit';
import { airdrop, send } from './wallet';

function reveal(slug: string, title: string, note: string): void {
  if (memoryByFile(slug)?.set === 'garage') say('host-bubbles', 'pako', HOSTS.pako.garage);
  const rarity = RARITIES[memoryByFile(slug)?.rarity ?? 0].slug;
  const stage = $('cache-stage');
  stage.className = `stage open ${rarity}`;
  const img = el('img');
  img.src = `relics/${slug}.svg`;
  img.alt = title;
  stage.replaceChildren(img, el('strong', '', title), el('em', '', MEMORY_LINES[slug] ?? ''), el('span', '', note));
}

const shaking = (label: string): void => {
  const stage = $('cache-stage');
  stage.className = 'stage shaking';
  stage.replaceChildren(el('div', 'cache'), el('span', '', label));
};

async function practice(note: string): Promise<void> {
  shaking(S.bubbles.practiceRoll);
  await sleep(1100);
  const memory = MEMORIES[rollMemory(crypto.getRandomValues(new Uint8Array(32)))];
  reveal(memoryFile(memory), memory.name, note);
}

async function onchain(reward: boolean): Promise<void> {
  const wallet = currentWallet();
  shaking(S.bubbles.signature);
  try {
    const seed = crypto.getRandomValues(new Uint8Array(1))[0];
    await send(wallet, [instructions.openCache(wallet.publicKey, seed, reward)]);
    shaking(S.bubbles.rolling);
    const hunter = await base.getAccountInfo(pda.hunter(wallet.publicKey));
    if (!hunter) throw new Error(S.bubbles.noHunter);
    const asset = pda.relic(wallet.publicKey, decodeHunter(hunter.data).serial);
    for (let tries = 0; tries < 40; tries++) {
      const info = await base.getAccountInfo(asset);
      if (info) {
        const relic = decodeRelic(asset, info.data);
        reveal(relic.slug, relic.name, S.bubbles.minted);
        window.dispatchEvent(new Event('relics-changed'));
        return;
      }
      await sleep(750);
    }
    toast(S.bubbles.slow, true);
  } finally {
    const stage = $('cache-stage');
    if (stage.classList.contains('shaking')) {
      stage.className = 'stage';
      stage.replaceChildren(el('div', 'cache'));
    }
  }
}

/** First visit: the floating bubble is the only control. One practice roll, then "keep the next one" makes the guest wallet. */
function initFirstBubble(): void {
  const keepRow = $('keep-row');
  $('bubble').addEventListener(
    'click',
    () => {
      $('blurb-first').hidden = true;
      void practice(S.bubbles.practiceFirst).then(() => {
        if (PROGRAM_ID) keepRow.hidden = false;
        else leaveFirstVisit();
      });
    },
    { once: true },
  );
  action($<HTMLButtonElement>('keep'), async () => {
    currentWallet();
    leaveFirstVisit();
    keepRow.hidden = true;
    window.dispatchEvent(new Event('relics-changed'));
    try {
      await airdrop(currentWallet());
    } catch {
      await navigator.clipboard?.writeText(currentWallet().publicKey.toBase58()).catch(() => undefined);
      toast(S.wallet.airdropLimited, true);
    }
    window.dispatchEvent(new Event('relics-changed'));
  });
}

export function initCaches(first: boolean): void {
  const open = $<HTMLButtonElement>('cache-open');
  const reward = $<HTMLButtonElement>('cache-reward');
  open.textContent = PROGRAM_ID ? S.bubbles.crack(CACHE_PRICE_SOL) : S.bubbles.crackPractice;
  reward.textContent = S.bubbles.streak(REWARD_CACHE_PRICE_SOL);
  say('host-bubbles', 'pako', HOSTS.pako.idle);
  reward.hidden = !PROGRAM_ID;
  action(open, () => (PROGRAM_ID ? onchain(false) : practice(S.bubbles.practiceNote)));
  action(reward, () => onchain(true));
  if (first) initFirstBubble();
  else $('bubble').replaceWith(el('div', 'cache'));
  const odds = $('odds');
  for (const r of RARITIES) {
    const li = el('li', '', `${r.name} ${r.chance}%`);
    li.style.color = r.color;
    odds.append(li);
  }
}
