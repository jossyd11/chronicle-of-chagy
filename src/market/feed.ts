/** The live price, read straight from MagicBlock's oracle accounts on the rollup. */
import { PublicKey } from '@solana/web3.js';
import { dailySignal, dayOf } from '../core/market/days';
import { FEEDS, decodePrice, feedAddress, rollup } from './chain';
import { S } from './strings';
import { $ } from './ui';

export interface Tick {
  address: PublicKey;
  price: number;
  raw: bigint;
  publishedAt: number;
}

const HISTORY = 120;
const listeners: ((t: Tick) => void)[] = [];
let selected: string = FEEDS[0].id;
let last: Tick | null = null;
let history: number[] = [];

export const current = (): Tick | null => last;
export const onTick = (f: (t: Tick) => void): void => void listeners.push(f);

/** The last prices, oldest first: the ground the chase runs on. */
export const getHistory = (): readonly number[] => history;

async function poll(): Promise<void> {
  const id = selected;
  const address = feedAddress(id);
  try {
    const info = await rollup.getAccountInfo(address, 'processed');
    if (id !== selected || !info) return;
    const p = decodePrice(info.data);
    last = { address, ...p };
    history = [...history.slice(1 - HISTORY), p.price];
    $('price').textContent = `$${p.price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const age = Math.max(0, Math.round(Date.now() / 1000 - p.publishedAt));
    $('feed-status').textContent = age > 10 ? S.chase.feedOld(age) : S.chase.feedLive;
    listeners.forEach((f) => f(last!));
  } catch {
    $('feed-status').textContent = S.chase.feedDown;
  }
}

export function initFeed(): void {
  const select = $<HTMLSelectElement>('feed');
  // the Daily Signal: one feed per UTC date, which the page opens on (TM-R9)
  const signal = dailySignal(dayOf(Date.now() / 1000));
  for (const f of FEEDS) select.add(new Option(`${f.name} / USD${f.name === signal ? ` · ${S.chase.today}` : ''}`, f.id));
  const todays = FEEDS.find((f) => f.name === signal);
  if (todays) {
    selected = todays.id;
    select.value = todays.id;
  }
  $('signal-note').textContent = S.chase.dailySignal(signal);
  select.addEventListener('change', () => {
    selected = select.value;
    last = null;
    history = [];
    $('price').textContent = '—';
  });
  const loop = async (): Promise<void> => {
    if (!document.hidden) await poll();
    window.setTimeout(() => void loop(), 600);
  };
  void loop();
}
