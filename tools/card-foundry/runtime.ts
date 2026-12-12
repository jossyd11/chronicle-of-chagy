/**
 * Browser and file plumbing for the Foundry's CLI. Playwright is not a project dependency (see
 * docs/PERF_BUDGET.md): point PLAYWRIGHT_DIR at a folder whose node_modules has playwright-core or
 * playwright, and optionally CHROMIUM_PATH at a Chromium binary. Nothing here talks to the network;
 * the only server is a loopback one for the studio build.
 */
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';

/** The CLI runs from the repo root (npm scripts do). */
export const ROOT = process.cwd();
export const OUT = path.join(ROOT, 'cards', 'out');
export const STUDIO_DIR = path.join(ROOT, 'tools', 'card-foundry', '.studio');

interface PwBrowser { newPage(opts?: unknown): Promise<PwPage>; close(): Promise<void> }
export interface PwPage {
  goto(url: string): Promise<unknown>;
  evaluate<T, A = unknown>(fn: (a: A) => T | Promise<T>, arg?: A): Promise<T>;
  waitForFunction(fn: () => unknown, arg?: unknown, opts?: unknown): Promise<unknown>;
  screenshot(opts?: unknown): Promise<Buffer>;
  pdf(opts?: unknown): Promise<Buffer>;
  setViewportSize(s: { width: number; height: number }): Promise<void>;
  on(ev: string, fn: (x: unknown) => void): void;
  close(): Promise<void>;
}

export async function launchBrowser(): Promise<PwBrowser> {
  const dir = process.env.PLAYWRIGHT_DIR;
  if (!dir) throw new Error('Set PLAYWRIGHT_DIR to a folder whose node_modules contains playwright-core (it is not a project dependency).');
  const req = createRequire(path.join(path.resolve(dir), 'noop.js'));
  let pw: { chromium: { launch(o: unknown): Promise<PwBrowser> } };
  try { pw = req('playwright-core'); } catch { pw = req('playwright'); }
  return pw.chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--disable-crash-reporter', '--disable-breakpad'],
  });
}

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };

/** Serves a folder on loopback only. */
export async function serve(dir: string): Promise<{ url: string; close(): void }> {
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent((req.url ?? '/').split('?')[0]);
    const file = path.join(dir, rel === '/' ? 'index.html' : rel);
    if (!(file === dir || file.startsWith(dir + path.sep)) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as { port: number }).port;
  return { url: `http://127.0.0.1:${port}/`, close: () => server.close() };
}

export function readFonts(): string {
  const font = (pkg: string, file: string, family: string, weight: number, style = 'normal'): string => {
    const b64 = fs.readFileSync(path.join(ROOT, 'node_modules', '@fontsource', pkg, 'files', file)).toString('base64');
    return `@font-face{font-family:'${family}';font-weight:${weight};font-style:${style};src:url(data:font/woff2;base64,${b64}) format('woff2')}`;
  };
  return [
    font('orbitron', 'orbitron-latin-700-normal.woff2', 'Orbitron', 700),
    font('orbitron', 'orbitron-latin-900-normal.woff2', 'Orbitron', 900),
    font('rajdhani', 'rajdhani-latin-500-normal.woff2', 'Rajdhani', 500),
    font('rajdhani', 'rajdhani-latin-600-normal.woff2', 'Rajdhani', 600),
  ].join('\n');
}

export const mkdirs = (...dirs: string[]): void => { for (const d of dirs) fs.mkdirSync(d, { recursive: true }); };
