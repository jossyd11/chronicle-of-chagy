/** Small DOM helpers and the page's shared state. Text is always set as text, never as HTML. */
import type { Wallet } from './wallet';
import { guestWallet } from './wallet';

export const state: { wallet: Wallet } = { wallet: guestWallet() };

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

export const sleep = (ms: number): Promise<void> => new Promise((r) => window.setTimeout(r, ms));
