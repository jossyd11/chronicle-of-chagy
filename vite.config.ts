import { defineConfig } from 'vitest/config';
import pkg from './package.json' with { type: 'json' };
import { serviceWorkerPlugin } from './scripts/vite-sw-plugin.mjs';
import { APP_MODES, adsConfigPlugin } from './scripts/vite-ads-plugin.mjs';
import { playgamaPackagePlugin } from './scripts/vite-playgama-plugin.mjs';
import playgamaBridge from '@playgama/bridge/vite';

export default defineConfig(({ mode }) => ({
  base: './',
  // production builds get dist/sw.js: offline shell and models, a versioned cache per build
  // web and Android: the offline service worker. Playgama (`--mode playgama`): the Bridge first in
  // <head> (a local copy, nothing loaded from outside), its config, and the zipped archive; no
  // service worker (the portal hosts and caches the files). Ads config per mode: vite-ads-plugin.
  plugins: [
    ...(mode === 'playgama'
      ? [playgamaBridge({ mode: 'local' }), playgamaPackagePlugin()]
      : // the Android and iOS apps never carry the web-only pages (Playgama ads, ads.txt, the Debt Exchange)
        [serviceWorkerPlugin({ version: pkg.version, drop: mode in APP_MODES ? ['play', 'ads.txt', 'streamers', 'relics', 'market'] : [] })]),
    adsConfigPlugin(mode),
  ],
  // the game version, for the daily challenge seed (its major part) and the run summary
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  build: {
    outDir: mode === 'playgama' ? 'dist-playgama' : 'dist',
    target: 'es2022',
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      // the web build also ships the Kick stream overlay for OBS (overlay.html); the Playgama
      // and Android builds do not
      input: mode === 'playgama' || mode in APP_MODES ? undefined : { main: 'index.html', overlay: 'overlay.html', market: 'market.html' },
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
