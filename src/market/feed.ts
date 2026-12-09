/** The live price, read straight from MagicBlock's oracle accounts on the rollup, with a sparkline. */
import { PublicKey } from '@solana/web3.js';
import { FEEDS, decodePrice, feedAddress, rollup } from './chain';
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

function draw(): void {
  const canvas = $<HTMLCanvasElement>('spark');
  const g = canvas.getContext('2d');
  if (!g || history.length < 2) return;
  const { width: w, height: h } = canvas;
  const lo = Math.min(...history);
  const span = Math.max(...history) - lo || 1;
  g.clearRect(0, 0, w, h);
  g.beginPath();
  history.forEach((p, i) => {
    const x = (i / (HISTORY - 1)) * w;
    const y = h - 6 - ((p - lo) / span) * (h - 12);
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  });
  g.strokeStyle = history[history.length - 1] >= history[0] ? '#6dff9c' : '#ff3b5c';
  g.lineWidth = 3;
  g.stroke();
}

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
    $('feed-status').textContent = age > 10 ? `Price is ${age}s old` : 'Live from the MagicBlock oracle';
    draw();
    listeners.forEach((f) => f(last!));
  } catch {
    $('feed-status').textContent = 'Cannot reach the MagicBlock rollup. Retrying…';
  }
}

export function initFeed(): void {
  const select = $<HTMLSelectElement>('feed');
  for (const f of FEEDS) select.add(new Option(`${f.name} / USD`, f.id));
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
