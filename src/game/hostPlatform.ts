/**
 * What the page that hosts the game allows. The plain web build and the Android app use the
 * defaults; the Playgama build (Vite mode `playgama`) fills these in from the Playgama Bridge
 * before the game itself is loaded (src/game/playgama.ts).
 */
export interface HostPlatform {
  /** 'web' for our own sites and the app, 'playgama' inside the Playgama Bridge. */
  host: 'web' | 'playgama';
  /** Links that leave the game (share links, outside websites) may be shown. */
  externalLinks: boolean;
  /** The host says this device is a phone or tablet (null: decide from the pointer, as before). */
  touchDevice: boolean | null;
  /** The keys that pause and resume. Playgama keeps Esc for the browser (requirement 1.5.2). */
  pauseKeys: readonly string[];
}

export const HOST: HostPlatform = {
  host: 'web',
  externalLinks: true,
  touchDevice: null,
  pauseKeys: ['Escape', 'KeyP'],
};
