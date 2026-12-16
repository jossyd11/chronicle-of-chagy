import { defineConfig } from 'vitest/config';
import pkg from './package.json' with { type: 'json' };
import { serviceWorkerPlugin } from './scripts/vite-sw-plugin.mjs';
import { ANDROID_MODES, adsConfigPlugin } from './scripts/vite-ads-plugin.mjs';
import { playgamaPackagePlugin } from './scripts/vite-playgama-plugin.mjs';
import playgamaBridge from '@playgama/bridge/vite';

export default defineConfig(({ mode }) => ({
  base: './',
  // production builds get dist/sw.js: offline shell and models, a versioned cache per build
  // web and Android (including `--mode fireos`, the Amazon Appstore build, docs/FIRE_OS.md): the
  // offline service worker. Playgama (`--mode playgama`): the Bridge first in <head> (a local
  // copy, nothing loaded from outside), its config, and the zipped archive; no service worker (the
  // portal hosts and caches the files). Ads config per mode: vite-ads-plugin.
  // `--mode cards` is the Card Foundry's capture studio (tools/card-foundry): no service worker, no
  // ads config, built into its own folder, and never part of the web, Android or Playgama builds.
  plugins: mode === 'cards' ? [] : [
    ...(mode === 'playgama'
      ? [playgamaBridge({ mode: 'local' }), playgamaPackagePlugin()]
      : // the Android app never carries the web-only Playgama ad page (/play/) or ads.txt
        [serviceWorkerPlugin({ version: pkg.version, drop: mode in ANDROID_MODES ? ['play', 'ads.txt', 'streamers', 'press', 'vault', 'app', 'relics', 'product.html', 'analytics-switch.json'] : [] })]),
    adsConfigPlugin(mode),
  ],
  // the game version, for the daily challenge seed (its major part) and the run summary
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  build: {
    outDir: mode === 'playgama' ? 'dist-playgama' : mode === 'cards' ? 'tools/card-foundry/.studio' : 'dist',
    target: 'es2022',
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      // the web build also ships the Kick stream overlay for OBS (overlay.html); the Playgama
      // and Android builds do not
      input: mode === 'playgama' || mode === 'cards' || mode in ANDROID_MODES ? undefined : { main: 'index.html', overlay: 'overlay.html' },
      output: {
        // three.js in its own chunk: both chunks stay under the size limit, and a game update
        // does not make returning players download the engine again
        manualChunks: (id: string) => (id.includes('/node_modules/three/') ? 'three' : undefined),
      },
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
}));
