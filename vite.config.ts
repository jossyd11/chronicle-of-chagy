import { defineConfig } from 'vitest/config';
import pkg from './package.json' with { type: 'json' };
import { serviceWorkerPlugin } from './scripts/vite-sw-plugin.mjs';
import { adsConfigPlugin } from './scripts/vite-ads-plugin.mjs';

export default defineConfig(({ mode }) => ({
  base: './',
  // production builds get dist/sw.js: offline shell and models, a versioned cache per build
  // ads config only in the android build modes (scripts/vite-ads-plugin.mjs); none on the web
  plugins: [serviceWorkerPlugin({ version: pkg.version }), adsConfigPlugin(mode)],
  // the game version, for the daily challenge seed (its major part) and the run summary
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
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
