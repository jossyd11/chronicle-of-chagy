import type { CapacitorConfig } from '@capacitor/cli';

/**
 * The Android app for the Solana dApp Store (docs/DAPP_STORE.md) and the iPhone and iPad app,
 * installed outside the App Store (docs/IOS.md).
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
  // Package name confirmed by the owner on 2026-12-09. It can never change after the first store upload.
  appId: 'app.chronicleofchagy',
  appName: 'YAWA ZONE',
  webDir: 'dist',
  android: {
    // the game never needs mixed content or WebView debugging in a release build
    allowMixedContent: false,
    webContentsDebuggingEnabled: false,
  },
  // the iPhone and iPad app (docs/IOS.md): the game draws edge to edge and handles the notch itself
  ios: {
    contentInset: 'never',
    scrollEnabled: false,
    allowsLinkPreview: false,
    backgroundColor: '#05070d',
    webContentsDebuggingEnabled: false,
  },
  ...(live ? { server: { url: live, cleartext: false } } : {}),
};

export default config;
