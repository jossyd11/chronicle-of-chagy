/** Small DOM helpers and the page's shared state. Text is always set as text, never as HTML. */
import { HOSTS, lookup } from './strings';
import type { Wallet } from './wallet';
import { guestWallet, hasStoredGuest } from './wallet';

/** No wallet exists on a first visit: the guest key is created only when the player keeps a bubble. */
export const state: { wallet: Wallet | null } = { wallet: hasStoredGuest() ? guestWallet() : null };

/** The wallet for an action that needs one; creates the guest wallet if there is none yet. */
export const wallet = (): Wallet => state.wallet ?? (state.wallet = guestWallet());

export const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

export function toast(message: string, bad = false): void {
  const t = $('toast');
  t.textContent = message;
  t.className = bad ? 'show bad' : 'show';
  window.setTimeout(() => (t.className = ''), 4200);
}

/** Runs a click handler with the button disabled and errors shown. */
export function action(button: HTMLButtonElement, run: () => Promise<void>): void {
  button.addEventListener('click', () => {
    button.disabled = true;
    run()
      .catch((e: unknown) => toast(e instanceof Error ? e.message : String(e), true))
      .finally(() => (button.disabled = false));
  });
}

export const short = (key: { toBase58(): string }): string => {
  const s = key.toBase58();
  return `${s.slice(0, 4)}…${s.slice(-4)}`;
};

/**
 * Runs a read. The public RPC rate-limits now and then, so a failure is tried once more after 3 s,
 * and the player is told only if that fails too.
 */
export async function readTwice(read: () => Promise<unknown>, message: string): Promise<void> {
  try {
    await read();
  } catch {
    await sleep(3000);
    try {
      await read();
    } catch {
      toast(message, true);
    }
  }
}

export const sleep = (ms: number): Promise<void> => new Promise((r) => window.setTimeout(r, ms));

/** Fills every `data-s` (text) and `data-s-aria` (aria-label) element from `strings.ts`. */
export function applyStrings(): void {
  document.title = lookup('page.title') ?? document.title;
  for (const node of document.querySelectorAll<HTMLElement>('[data-s]')) node.textContent = lookup(node.dataset.s ?? '') ?? node.textContent;
  for (const node of document.querySelectorAll<HTMLElement>('[data-s-aria]')) node.ariaLabel = lookup(node.dataset.sAria ?? '') ?? null;
}

/** A host speaks in the `.host` line of a section. */
export function say(id: string, host: keyof typeof HOSTS, line: string): void {
  $(id).textContent = `${HOSTS[host].name}: “${line}”`;
}
