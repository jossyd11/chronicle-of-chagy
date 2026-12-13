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
