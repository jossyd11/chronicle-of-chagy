/**
 * The card pictures that ship with the game: one WebP per card plus the shared back, bundled with
 * every build (src/assets/cards, made by `npm run cards:gallery`). They are ordinary hashed assets,
 * so the offline worker caches them with the rest and the Cards tab needs no connection.
 * A missing file resolves to null and the tab shows a plain tile instead.
 */
const urls = import.meta.glob('../../assets/cards/*.webp', { query: '?url', import: 'default', eager: true }) as Record<string, string>;

export function cardImage(id: string): string | null {
  return urls[`../../assets/cards/${id}.webp`] ?? null;
}

export const CARD_BACK = 'back';
