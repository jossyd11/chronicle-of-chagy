/** Stasis Bubbles: hold to charge, pay, MagicBlock VRF rolls, the Memory is minted to you. Practice rolls before deployment. */
import { countCrack } from './log';
import { BubbleAudio } from '../audio/bubbleAudio';
import { PAID_CAP_PER_DAY, dailyReady, dayOf, paidLeft } from '../core/market/days';
import { MEMORIES, PITY_AFTER, memoryFile, rollMemory } from '../core/market/memories';
import { CACHE_PRICE_SOL, DAILY_CACHE_PRICE_SOL, RARITIES, REWARD_CACHE_PRICE_SOL } from '../core/market/rules';
import { FRAGMENTS_PER_BUBBLE, canRedeem } from '../core/market/fragments';
import { completedBy, setProgress } from '../core/market/sets';
import { PROGRAM_ID, base, decodeHunter, decodeRelic, instructions, pda, type Standing } from './chain';
import { createCrack, type Outcome } from './crack';
import { ownedFiles, ownedKnown } from './exchange';
import { FRAGMENTS_KEY, readFragments, spendFragments } from './bridge';
import { standing, onStanding } from './standing';
import { HOSTS, MEMORY_LINES, S } from './strings';
import { initStory, playStory } from './story';
import { $, action, el, say, sleep, toast, wallet as currentWallet } from './ui';
import { leaveFirstVisit } from './visit';
import { airdrop, send } from './wallet';

/** Memories rolled in practice this visit, so a repeat is labelled a duplicate. */
const practiceSeen = new Set<string>();

type Status = (text: string) => void;

const isFirst = (): boolean => document.documentElement.classList.contains('first');

const practiceFire = (status: Status): (() => Promise<Outcome>) => async () => {
  status(S.bubbles.practiceRoll);
  const memory = rollMemory(crypto.getRandomValues(new Uint8Array(32)));
  return { memory, practice: true, note: isFirst() ? S.bubbles.practiceFirst : S.bubbles.practiceNote };
};

/** Pays, waits for the VRF callback and returns once the Memory exists on chain: nothing is revealed before that. */
const onchainFire = (kind: 'paid' | 'reward' | 'daily' | 'fragment', status: Status): (() => Promise<Outcome>) => async () => {
  // paid bubbles stop at 10 a day (TM-R13); the program enforces it too, this just says so before anything is signed
  const h = standing?.hunter;
  // a fragment bubble needs the 6 fragments the game counted, and the program allows one a day
  if (kind === 'fragment' && !canRedeem(readFragments())) throw new Error(S.bubbles.noFragments);
  if ((kind === 'paid' || kind === 'reward') && h && paidLeft(h.paidDay, h.paidToday, dayOf(Date.now() / 1000)) === 0) throw new Error(S.bubbles.capReached);
  const wallet = currentWallet();
  status(S.bubbles.signature);
  const seed = crypto.getRandomValues(new Uint8Array(1))[0];
  await send(wallet, [instructions.openCache(wallet.publicKey, seed, kind)]);
  if (kind === 'fragment') spendFragments(); // only once the bubble is paid for
  status(S.bubbles.rolling);
  const hunter = await base.getAccountInfo(pda.hunter(wallet.publicKey));
  if (!hunter) throw new Error(S.bubbles.noHunter);
  const asset = pda.relic(wallet.publicKey, decodeHunter(hunter.data).serial);
  for (let tries = 0; tries < 40; tries++) {
    const info = await base.getAccountInfo(asset);
    if (info) {
      const file = decodeRelic(asset, info.data).slug;
      const memory = MEMORIES.findIndex((m) => memoryFile(m) === file);
      if (memory < 0) throw new Error(S.bubbles.unknownMemory);
      return { memory, practice: false, note: S.bubbles.minted };
    }
    await sleep(750);
  }
  throw new Error(S.bubbles.slow);
};

/** Where the new Memory sits in its set: "THE LAB 3/6" and one tick per slot, the new one lit. */
function progressLine(file: string, before: ReadonlySet<string>): HTMLElement | null {
  const memory = MEMORIES.find((m) => memoryFile(m) === file);
  if (!memory) return null;
  if (!memory.set) return el('div', 'progress', S.sets.knotTitle);
  const p = setProgress(new Set(before).add(file)).find((s) => s.set === memory.set);
  if (!p) return null;
  const line = el('div', 'progress');
  line.append(el('span', '', S.bubbles.progress(p.name, p.have, p.total)));
  const ticks = el('span', 'ticks');
  for (const slot of p.slots) ticks.append(el('i', slot.file === file ? 'tick new' : slot.owned ? 'tick on' : 'tick'));
  line.append(ticks);
  return line;
}

function fillReveal(box: HTMLElement, out: Outcome, wasOwned: boolean | null, before: ReadonlySet<string>): void {
  const memory = MEMORIES[out.memory];
  const file = memoryFile(memory);
  const img = el('img');
  img.src = `relics/${file}.svg`;
  img.alt = memory.name;
  const tag = wasOwned === null ? [] : [el('span', wasOwned ? 'tag dup' : 'tag new', wasOwned ? S.bubbles.dupTag : S.bubbles.newTag)];
  const progress = wasOwned === false ? progressLine(file, before) : null;
  box.replaceChildren(img, ...tag, ...(progress ? [progress] : []), el('strong', '', memory.name), el('em', '', MEMORY_LINES[file] ?? ''), el('span', '', out.note));
  if (memory.set === 'garage') say('host-bubbles', 'pako', HOSTS.pako.garage);
}

export function initCaches(first: boolean): void {
  const open = $<HTMLButtonElement>('cache-open');
  const reward = $<HTMLButtonElement>('cache-reward');
  const daily = $<HTMLButtonElement>('cache-daily');
  const fragments = $<HTMLButtonElement>('cache-fragments');
  const bubble = $<HTMLButtonElement>('bubble');
  const keepRow = $('keep-row');
  const status: Status = (text) => crack.setStatus(text);
  open.textContent = PROGRAM_ID ? S.bubbles.crack(CACHE_PRICE_SOL) : S.bubbles.crackPractice;
  reward.textContent = S.bubbles.streak(REWARD_CACHE_PRICE_SOL);
  reward.hidden = true; // shown only while a reward bubble is owed
  bubble.ariaLabel = first ? S.bubbles.tapLabel : S.bubbles.holdLabel;
  say('host-bubbles', 'pako', HOSTS.pako.idle);

  // what the player owned when this crack started, so a repeat is a duplicate
  let before = new Set<string>();
  let beforeKnown = false;
  const fire = (make: () => Promise<Outcome>): (() => Promise<Outcome>) => () => {
    before = new Set(PROGRAM_ID ? ownedFiles : practiceSeen);
    beforeKnown = PROGRAM_ID ? ownedKnown() : true;
    return make();
  };
  const audio = new BubbleAudio();
  initStory(audio);
  const practice = fire(practiceFire(status));
  const real = fire(onchainFire('paid', status));

  const crack = createCrack({
    stage: $('cache-stage'),
    bubble,
    reveal: $('reveal'),
    status: $('crack-status'),
    audio,
    tap: isFirst,
    triggers: [
      // the bubble itself is a practice roll until the first visit is over
      { el: bubble, fire: () => (PROGRAM_ID && !isFirst() ? real() : practice()) },
      { el: open, fire: PROGRAM_ID ? real : practice },
      { el: daily, fire: fire(onchainFire('daily', status)) },
      { el: fragments, fire: fire(onchainFire('fragment', status)) },
      { el: reward, fire: fire(onchainFire('reward', status)) },
    ],
    onReveal: (out) => {
      countCrack(out.practice);
      const file = memoryFile(MEMORIES[out.memory]);
      const wasOwned = out.practice && isFirst() ? null : beforeKnown ? before.has(file) : null;
      fillReveal($('reveal'), out, wasOwned, before);
      // finishing a set plays its story card once the Memory has risen
      const finished = wasOwned === false ? completedBy(before, file) : null;
      if (finished) window.setTimeout(() => playStory(finished, out.practice), 1600);
      if (out.practice) practiceSeen.add(file);
      if (isFirst()) {
        if (PROGRAM_ID) keepRow.hidden = false;
        else leaveFirstVisit();
        $('blurb-first').hidden = true;
      } else if (!out.practice) {
        window.dispatchEvent(new Event('relics-changed'));
      }
    },
    onError: (e) => toast(e instanceof Error ? e.message : String(e), true),
  });
  status('');

  // what the player's own records say: the reward bubble owed, the daily bubble, today's count of paid bubbles, the dry-spell counter
  daily.textContent = S.bubbles.daily(DAILY_CACHE_PRICE_SOL);
  fragments.textContent = S.bubbles.fragment(DAILY_CACHE_PRICE_SOL);
  const showLimits = (s: Standing | null): void => {
    const today = dayOf(Date.now() / 1000);
    const h = s?.hunter ?? null;
    reward.hidden = !s || s.rewardsLeft <= 0;
    const dailyOpen = !!PROGRAM_ID && !!s && dailyReady(h?.freeDay ?? 0, today);
    daily.hidden = !dailyOpen;
    const owned = readFragments();
    fragments.hidden = !(PROGRAM_ID && s && canRedeem(owned) && (h?.fragmentDay ?? 0) !== today);
    const lines: string[] = [];
    if (PROGRAM_ID && s) {
      lines.push(S.bubbles.paidToday(PAID_CAP_PER_DAY - paidLeft(h?.paidDay ?? 0, h?.paidToday ?? 0, today), PAID_CAP_PER_DAY));
      lines.push((h?.dry ?? 0) >= PITY_AFTER ? S.bubbles.pityNow : S.bubbles.pity(h?.dry ?? 0, PITY_AFTER));
      if (!dailyOpen) lines.push(S.bubbles.dailyUsed);
      lines.push(S.bubbles.fragments(owned.balance, FRAGMENTS_PER_BUBBLE));
    }
    $('limits').replaceChildren(...lines.map((l) => el('span', '', l)));
  };
  onStanding(showLimits);
  showLimits(standing);
  // the game is another tab: it adds fragments while this page is open
  window.addEventListener('storage', (e) => {
    if (e.key === FRAGMENTS_KEY) showLimits(standing);
  });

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

  const odds = $('odds');
  for (const r of RARITIES) {
    const li = el('li', '', `${r.name} ${r.chance}%`);
    li.style.color = r.color;
    odds.append(li);
  }
}
