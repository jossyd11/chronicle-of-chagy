/**
 * Brand-wide addresses for YAWA ZONE surfaces (game, Streamer Mode, overlay, store pages).
 */

/** The official site: the web game, Streamer Mode's server, the overlay and the streamer guide. */
export const SITE_URL = 'https://yawazoneera.netlify.app';

/**
 * The Android app's store page. Null until the listing is public: the game then says the app is
 * coming soon instead of linking. Set it in one place when the app is published.
 */
export const ANDROID_APP_URL: string | null = `${SITE_URL}/app/`;

/** The beginner streamer guide. */
export const STREAMER_GUIDE_URL = `${SITE_URL}/streamers/`;

/** The streamer kit: command cheat sheet, copy-ready text, clips, screenshots and logos. */
export const STREAMER_KIT_URL = `${SITE_URL}/streamers/kit/`;

/** The press kit: pitch, fact sheet, screenshots and logos. */
export const PRESS_URL = `${SITE_URL}/press/`;

/** The public Card Vault: a web-only gallery of the Series 1 cards. Dropped from the Android and Playgama builds (docs/CARDS_FOUNDRY.md). */
export const CARD_VAULT_URL = `${SITE_URL}/vault/`;

/** The studio's own Kick channel: streamers are invited to follow it while they set up (never required). */
export const KICK_STUDIO = { name: 'PARDESCO SYNC', slug: 'pardescosync', url: 'https://kick.com/pardescosync' } as const;
