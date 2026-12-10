import type { Activity, CollectionStats } from './me';

/** "just now", "5 min ago", "3 h ago", "2 d ago". Future times (a skewed clock) read as "just now". */
export function timeAgo(nowSec: number, atSec: number): string {
  const d = Math.max(0, nowSec - atSec);
  if (d < 60) return 'just now';
  if (d < 3600) return `${Math.floor(d / 60)} min ago`;
  if (d < 86400) return `${Math.floor(d / 3600)} h ago`;
  return `${Math.floor(d / 86400)} d ago`;
}

export function priceText(sol: number | null): string {
  if (sol === null) return '';
  return `${sol >= 100 ? sol.toFixed(0) : sol >= 10 ? sol.toFixed(1) : sol.toFixed(2)} SOL`;
}

const LABEL = { sale: 'SOLD', list: 'LISTED', delist: 'DELISTED' } as const;

export interface WallRow {
  label: string;
  kind: Activity['kind'];
  detail: string;
  ago: string;
}

export function wallRow(a: Activity, nowSec: number): WallRow {
  const price = priceText(a.priceSol);
  const detail = [price, a.who ? `by ${a.who}` : ''].filter(Boolean).join(' · ');
  return { label: LABEL[a.kind], kind: a.kind, detail, ago: timeAgo(nowSec, a.at) };
}

export function statsLine(s: CollectionStats): string {
  const parts: string[] = [];
  if (s.floorSol !== null) parts.push(`FLOOR ${priceText(s.floorSol)}`);
  parts.push(`${s.listed} LISTED`);
  return parts.join(' · ');
}
