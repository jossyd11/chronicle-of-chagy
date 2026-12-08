import type { CapacitorConfig } from '@capacitor/cli';

/**
 * The Android app for the Solana dApp Store (docs/DAPP_STORE.md).
 *
 * By default the APK carries the built game (`dist`), so it starts offline and never depends on
 * a web host. To make the app load the live site instead, set CHAGY_LIVE_URL when syncing:
 *
 *   CHAGY_LIVE_URL=https://example.netlify.app npx cap sync android
 *
 * The bundled build is the recommended store build; the live option is for quick device testing
 * of a deployed version, and needs a connection on every launch.
 */
const live = process.env.CHAGY_LIVE_URL?.trim();

const config: CapacitorConfig = {
  // placeholder: confirm the final package name before the first store upload (it can never change after)
  appId: 'app.chronicleofchagy',
  appName: 'Chronicle of Chagy',
  webDir: 'dist',
  android: {
    // the game never needs mixed content or WebView debugging in a release build
    allowMixedContent: false,
    webContentsDebuggingEnabled: false,
  },
  ...(live ? { server: { url: live, cleartext: false } } : {}),
};

export default config;
