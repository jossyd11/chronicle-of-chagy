import type { Plugin } from 'vite';

/** Writes dist/sw.js after a production build (see vite-sw-plugin.mjs). */
export function serviceWorkerPlugin(opts: { version: string; planPath?: string; drop?: string[] }): Plugin;
