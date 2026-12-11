import type { Plugin } from 'vite';

/** Provides `virtual:chagy-ads` for the build mode (see vite-ads-plugin.mjs). */
export function adsConfigPlugin(mode: string): Plugin;
export const ANDROID_MODES: Record<string, 'release' | 'staging'>;
export const IOS_MODES: Record<string, 'release' | 'staging'>;
export const APP_MODES: Record<string, 'release' | 'staging'>;
