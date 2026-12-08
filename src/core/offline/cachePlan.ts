/**
 * The service worker's rules, kept pure so they are tested here and inlined into the generated
 * `sw.js` at build time (vite.config.ts, `serviceWorkerPlugin`). No imports: the build pastes
 * this file into a classic worker script.
 *
 * - One cache per build, `chagy-<version>-<build>`. Installing a build precaches its app shell
 *   and models; activating it deletes every older `chagy-` cache.
 * - Navigations to the game's page are answered from the cached shell, so the game opens
 *   offline; other pages are served as themselves (cached when precached). A new build
 *   installs in the background and takes over on the next launch (no skipWaiting), so a running
 *   game never switches files under itself.
 * - Precached files are cache-first; other same-origin GETs go to the network and fall back to
 *   the cache; other origins and non-GET requests are never touched.
 */

export const CACHE_PREFIX = 'chagy-';

export function cacheName(version: string, build: string): string {
  const clean = (s: string): string => s.replace(/[^A-Za-z0-9._-]/g, '').slice(0, 40) || '0';
  return `${CACHE_PREFIX}${clean(version)}-${clean(build)}`;
}

/** Files of a build to precache: the shell (HTML, scripts, styles, fonts, icons, manifest) and the GLB models. */
const PRECACHE_EXT = /\.(html|js|css|glb|woff2?|webmanifest|png|svg)$/i;
/** Never precached: the worker itself, source maps, the static-host 404 page and the social card image. */
const PRECACHE_SKIP = /(^|\/)(sw\.js|404\.html|og\.png)$|\.map$/i;

export function shouldPrecache(path: string): boolean {
  const p = path.replace(/^\.?\//, '');
  return p.length > 0 && PRECACHE_EXT.test(p) && !PRECACHE_SKIP.test(p);
}

/** The precache list for a build, relative to the worker's scope, sorted and without duplicates. */
export function precacheList(files: readonly string[]): string[] {
  const out = new Set<string>();
  for (const f of files) {
    const p = f.replace(/\\/g, '/').replace(/^\.?\//, '');
    if (shouldPrecache(p)) out.add(p);
  }
  return [...out].sort();
}

/** Older builds' caches, to delete on activate. Caches of other apps on the origin are left alone. */
export function staleCaches(names: readonly string[], current: string): string[] {
  return names.filter((n) => n.startsWith(CACHE_PREFIX) && n !== current);
}

/**
 * - `root`: the site's address itself. On Netlify it is rewritten to the /play/ ad page, so it is
 *   always fetched; offline, the cached game opens instead (without ads).
 * - `shell`: the game's own page (index.html), answered from the cache.
 */
export type Route = 'root' | 'shell' | 'cache-first' | 'network-then-cache' | 'passthrough';

export interface RouteRequest {
  method: string;
  /** `Request.mode`. */
  mode: string;
  sameOrigin: boolean;
  /** The request path relative to the worker's scope (no query), or null when outside it. */
  scopedPath: string | null;
  precached: ReadonlySet<string>;
}

export function routeFor(r: RouteRequest): Route {
  if (r.method !== 'GET' || !r.sameOrigin || r.scopedPath === null) return 'passthrough';
  // only the game's own page is answered with the cached game; other pages (About, Terms,
  // Privacy, the /play/ ad host, the /game/ build in it) are served as themselves
  if (r.mode === 'navigate' && r.scopedPath === '') return 'root';
  if (r.mode === 'navigate' && r.scopedPath === 'index.html') return 'shell';
  if (r.precached.has(r.scopedPath)) return 'cache-first';
  return 'network-then-cache';
}

/** `url` relative to `scope` without its query or hash, or null when it is outside the scope. */
export function scopedPath(url: string, scope: string): string | null {
  let u: URL;
  let s: URL;
  try {
    u = new URL(url);
    s = new URL(scope);
  } catch {
    return null;
  }
  if (u.origin !== s.origin || !u.pathname.startsWith(s.pathname)) return null;
  return decodeURIComponent(u.pathname.slice(s.pathname.length));
}

/** Shown when the game has never been cached and there is no connection. */
export const OFFLINE_HTML =
  '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<title>Chronicle of Chagy · offline</title><style>html,body{height:100%;margin:0;background:#05070d;color:#d8f6f8;font:16px/1.5 system-ui,sans-serif}' +
  'main{height:100%;display:grid;place-content:center;gap:12px;text-align:center;padding:24px}h1{font-size:20px;letter-spacing:.2em;margin:0}' +
  'button{justify-self:center;padding:10px 22px;font:inherit;color:#05070d;background:#6ff7ff;border:0;cursor:pointer}</style></head>' +
  '<body><main><h1>CHRONICLE OF CHAGY</h1><p>You are offline, and the game has not been saved to this device yet.<br>Connect once to play; after that it opens offline.</p>' +
  '<button onclick="location.reload()">TRY AGAIN</button></main></body></html>';
