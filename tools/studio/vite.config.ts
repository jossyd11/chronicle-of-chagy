import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// The admin UI. In dev it proxies /api and /files to the studio server (server/index.ts).
// Only VITE_STUDIO_* variables reach the client, and none of them may hold a secret
// (scripts/check-client-secrets.ts scans the built bundle).
export default defineConfig({
  root: 'app',
  envPrefix: 'VITE_STUDIO_',
  plugins: [react()],
  server: {
    port: 5180,
    proxy: { '/api': 'http://127.0.0.1:5181', '/files': 'http://127.0.0.1:5181', '/game': 'http://127.0.0.1:5181' },
  },
  build: { outDir: '../data/app-build', emptyOutDir: true },
  test: { root: '.', include: ['tests/**/*.test.ts'], environment: 'node', testTimeout: 20000 },
});
