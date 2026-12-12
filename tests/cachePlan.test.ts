import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { CACHE_PREFIX, cacheName, precacheList, routeFor, scopedPath, shouldPrecache, staleCaches } from '../src/core/offline/cachePlan';

describe('service worker cache plan', () => {
  it('names one cache per build and cleans odd characters', () => {
    expect(cacheName('1.0.0', 'ab12cd')).toBe('chagy-1.0.0-ab12cd');
    expect(cacheName('1.0.0 beta/2', '')).toBe('chagy-1.0.0beta2-0');
    fc.assert(fc.property(fc.string(), fc.string(), (v, b) => /^chagy-[A-Za-z0-9._-]+-[A-Za-z0-9._-]+$/.test(cacheName(v, b))));
  });

  it('precaches the shell and the models, never the worker, maps, 404 page or social image', () => {
    for (const p of ['index.html', 'assets/index-abc.js', 'assets/index-abc.css', 'assets/chagy-x1.glb', 'assets/orbitron-latin-700.woff2', 'manifest.webmanifest', 'icon-192.png', 'icon.svg', 'assets/ally-pako-9f2c1.webp']) expect(shouldPrecache(p)).toBe(true);
    for (const p of ['sw.js', '404.html', 'og.png', 'assets/index-abc.js.map', 'vault/cards/ally-pako-800.webp', 'vault/index.html', 'vault/vault.js', 'vault/vault.css', '', 'README.md']) expect(shouldPrecache(p)).toBe(false);
  });

  it('builds a sorted, de-duplicated list relative to the scope', () => {
    expect(precacheList(['./index.html', 'assets\\a.js', 'index.html', 'sw.js', '/assets/b.glb'])).toEqual(['assets/a.js', 'assets/b.glb', 'index.html']);
  });

  it('deletes only older chagy caches on activate', () => {
    const cur = cacheName('1.0.0', 'new');
    expect(staleCaches([cur, cacheName('1.0.0', 'old'), 'other-app', `${CACHE_PREFIX}0.9.0-x`], cur)).toEqual([cacheName('1.0.0', 'old'), `${CACHE_PREFIX}0.9.0-x`]);
    fc.assert(fc.property(fc.array(fc.string()), (names) => !staleCaches(names, cur).includes(cur) && staleCaches(names, cur).every((n) => n.startsWith(CACHE_PREFIX))));
  });

  it('routes navigations to the shell, precached files cache-first, and leaves the rest alone', () => {
    const precached = new Set(['assets/a.js']);
    const r = (o: Partial<Parameters<typeof routeFor>[0]>) => routeFor({ method: 'GET', mode: 'no-cors', sameOrigin: true, scopedPath: 'x', precached, ...o });
    expect(r({ mode: 'navigate', scopedPath: '' })).toBe('shell');
    expect(r({ mode: 'navigate', scopedPath: 'index.html' })).toBe('shell');
    // other pages are never answered with the game
    expect(r({ mode: 'navigate', scopedPath: 'assets/a.js' })).toBe('cache-first');
    for (const p of ['about.html', 'play/', 'play/index.html', 'game/index.html', 'ads.txt']) expect(r({ mode: 'navigate', scopedPath: p })).toBe('network-then-cache');
    expect(r({ scopedPath: 'assets/a.js' })).toBe('cache-first');
    expect(r({ scopedPath: 'assets/other.png' })).toBe('network-then-cache');
    expect(r({ method: 'POST', scopedPath: 'assets/a.js' })).toBe('passthrough');
    expect(r({ sameOrigin: false, mode: 'navigate' })).toBe('passthrough');
    expect(r({ scopedPath: null })).toBe('passthrough');
  });

  it('resolves paths inside the scope only, without the query', () => {
    const scope = 'https://x.github.io/chronicle-of-chagy/';
    expect(scopedPath('https://x.github.io/chronicle-of-chagy/assets/a.js?v=1#h', scope)).toBe('assets/a.js');
    expect(scopedPath('https://x.github.io/chronicle-of-chagy/?debug', scope)).toBe('');
    expect(scopedPath('https://x.github.io/other/a.js', scope)).toBeNull();
    expect(scopedPath('https://evil.example/chronicle-of-chagy/a.js', scope)).toBeNull();
    expect(scopedPath('not a url', scope)).toBeNull();
  });
});
