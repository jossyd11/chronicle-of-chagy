import { el } from '../social/dom';

/** A shard amount with its icon. The icon is drawn in CSS (`.gem::before`): the display font has no diamond glyph. */
export function gem(n: number | string): HTMLSpanElement {
  return el('span', 'gem', String(n));
}
