/**
 * The Director: films the real game. It serves the capture build (data/game-build, built with
 * VITE_CAPTURE=1), opens it in headless Chromium on a virtual clock, stages a shot through the
 * in-game capture bridge, and steps frames one by one, saving each frame plus measurements of
 * where the cast is on screen. Everything it writes carries the game commit and settings.
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import sharp from 'sharp';
import type { Shot } from '../core/types.ts';
import { CAPTURES, GAME_BUILD, readJson, safeId, writeJson } from '../server/paths.ts';
import { VIRTUAL_TIME_SCRIPT } from './virtualTime.ts';

const TYPES: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2',
  '.woff': 'font/woff', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.txt': 'text/plain',
};

export interface GameBuildInfo { commit: string; builtAt: string; bridge: boolean }

export function gameBuildInfo(): GameBuildInfo | null {
  const f = path.join(GAME_BUILD, '.studio-build.json');
  return fs.existsSync(f) ? readJson<GameBuildInfo>(f) : null;
}

export interface CaptureOptions {
  width: number;
  height: number;
  fps?: number;
  /** Frames as JPEG (video work) or PNG (stills, logo). */
  format?: 'jpg' | 'png';
  /** Also save a white-on-black mask per frame for these cast ids. */
  masks?: string[];
  /** Override the shot's HUD setting. */
  hud?: boolean;
  /** Only keep these output times (seconds) as stills; otherwise every frame is kept. */
  stillsAt?: number[];
  /** Extra sizes to re-render each still at, from the same moment (no upscaling). */
  extraSizes?: { width: number; height: number }[];
  /** Override shot duration (seconds of output). */
  durationSec?: number;
  label?: string;
  onProgress?: (p: number, msg: string) => void;
}

export interface FrameMeta {
  i: number;
  /** Output time (s). */
  t: number;
  /** Game time since the shot started rolling (s). */
  gameT: number;
  file: string;
  mask?: Record<string, string>;
  cast: Record<string, { x0: number; y0: number; x1: number; y1: number; area: number; inFrame: boolean; maskArea?: number } | null>;
  enemiesOnScreen: number;
  rig?: { aim: number; yaw0: number; player: number[]; cam: number[] };
}

export interface CaptureMeta {
  id: string;
  shotId: string;
  shot: Shot;
  label?: string;
  width: number;
  height: number;
  fps: number;
  format: 'jpg' | 'png';
  hud: boolean;
  deterministic: true;
  frames: FrameMeta[];
  extra: { width: number; height: number; files: string[] }[];
  notes: string[];
  game: { commit: string | null; builtAt: string | null };
  startedAt: string;
  renderMs: number;
  msPerFrame: number;
  consoleErrors: string[];
  gpu: boolean;
}

function scaleAt(keys: { t: number; s: number }[] | undefined, t: number): number {
  if (!keys?.length) return 1;
  if (t <= keys[0].t) return keys[0].s;
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1];
    if (t <= b.t) {
      const k = (t - a.t) / Math.max(1e-6, b.t - a.t);
      const e = k * k * (3 - 2 * k);
      return a.s + (b.s - a.s) * e;
    }
  }
  return keys[keys.length - 1].s;
}

export class Director {
  private browser: Browser | null = null;
  private server: http.Server | null = null;
  private port = 0;

  async origin(): Promise<string> {
    if (!this.server) {
      if (!fs.existsSync(path.join(GAME_BUILD, 'index.html'))) {
        throw new Error('No capture build found. Run "npm run game" in tools/studio (builds the game with the capture bridge).');
      }
      this.server = http.createServer((req, res) => {
        const u = decodeURIComponent((req.url ?? '/').split('?')[0]);
        const f = path.normalize(path.join(GAME_BUILD, u === '/' ? 'index.html' : u));
        if (!f.startsWith(GAME_BUILD) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
        res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' });
        fs.createReadStream(f).pipe(res);
      });
      await new Promise<void>((r) => this.server!.listen(0, '127.0.0.1', () => r()));
      this.port = (this.server.address() as { port: number }).port;
    }
    return `http://127.0.0.1:${this.port}`;
  }

  private async launch(): Promise<Browser> {
    if (this.browser?.isConnected()) return this.browser;
    const gpu = process.env.CAPTURE_GPU === '1';
    const args = ['--no-sandbox', '--ignore-gpu-blocklist', '--disable-gpu-watchdog', '--disable-features=GpuWatchdog', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'];
    if (!gpu) args.push('--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader');
    else args.push('--use-angle=default', '--enable-gpu');
    this.browser = await chromium.launch({ args, headless: true });
    return this.browser;
  }

  async close(): Promise<void> {
    await this.browser?.close().catch(() => undefined);
    this.browser = null;
    await new Promise<void>((r) => (this.server ? this.server.close(() => r()) : r()));
    this.server = null;
  }

  /** Opens the game on the virtual clock and waits until the title screen and every model are in. */
  private async openGame(width: number, height: number, errors: string[]): Promise<{ ctx: BrowserContext; page: Page }> {
    const browser = await this.launch();
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: 'no-preference' });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
    await page.addInitScript(VIRTUAL_TIME_SCRIPT);
    await page.goto(`${await this.origin()}/index.html?capture=1&nosw`, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForFunction(() => {
      const w = window as unknown as { __capture?: { ready(): boolean } };
      return !!w.__capture && w.__capture.ready();
    }, null, { timeout: 300000, polling: 250 });
    await page.waitForLoadState('networkidle', { timeout: 120000 }).catch(() => undefined);
    // hand the clock to the Director: from here on nothing moves unless we step it
    await page.evaluate(() => { (window as unknown as { __vt: { pump: boolean } }).__vt.pump = false; });
    return { ctx, page };
  }

  private static step(page: Page, n: number, dtMs: number): Promise<number> {
    return page.evaluate(([k, d]) => (window as unknown as { __vt: { step(n: number, dt: number): number } }).__vt.step(k, d), [n, dtMs] as const);
  }

  /** Films a shot. Returns the capture metadata (also written to data/captures/<id>/meta.json). */
  async capture(shot: Shot, opts: CaptureOptions): Promise<CaptureMeta> {
    const fps = opts.fps ?? 30;
    const format = opts.format ?? 'jpg';
    const id = safeId(`${shot.id}-${opts.width}x${opts.height}-${Date.now().toString(36)}`);
    const dir = path.join(CAPTURES, id);
    fs.mkdirSync(dir, { recursive: true });
    const errors: string[] = [];
    const notes: string[] = [];
    const started = Date.now();
    const progress = opts.onProgress ?? (() => undefined);
    progress(0.02, 'loading the game');
    // load, settle and warm up at quarter size (same aspect): the simulation does not depend on
    // resolution, so only the filmed frames pay for full-size rendering
    const small = { width: Math.max(160, Math.round(opts.width / 4)), height: Math.max(90, Math.round(opts.height / 4)) };
    const { ctx, page } = await this.openGame(small.width, small.height, errors);
    try {
      const hud = opts.hud ?? shot.hud ?? false;
      const staged = await page.evaluate(([s, seed]) => {
        const w = window as unknown as { __vt: { reseed(n: number): void }; __capture: { stage(s: unknown): { notes: string[] } } };
        w.__vt.reseed(seed);
        return w.__capture.stage(s);
      }, [{ ...shot, hud }, (shot.seed ?? 1) ^ 0x9e3779b9] as const);
      notes.push(...staged.notes);
      // models that spawn with the shot (squirrels, PAKO) load over the network: let them arrive
      for (let i = 0; i < 40; i++) {
        await Director.step(page, 1, 1000 / fps);
        if (i % 10 === 9) await page.waitForLoadState('networkidle', { timeout: 60000 }).catch(() => undefined);
      }
      progress(0.08, 'warming up');
      const warm = Math.round((shot.warmupSec ?? 1) * fps);
      for (let i = 0; i < warm; i += 5) await Director.step(page, Math.min(5, warm - i), 1000 / fps);
      await page.setViewportSize({ width: opts.width, height: opts.height });
      await page.evaluate(() => (window as unknown as { __capture: { resize(): void } }).__capture.resize());
      await Director.step(page, 1, 0.0001);
      await page.evaluate(() => (window as unknown as { __capture: { roll(): void } }).__capture.roll());

      const duration = opts.durationSec ?? shot.durationSec;
      const total = Math.max(1, Math.round(duration * fps));
      const keep = opts.stillsAt?.length ? new Set(opts.stillsAt.map((t) => Math.min(total - 1, Math.max(0, Math.round(t * fps))))) : null;
      const lastKept = keep ? Math.max(...keep) : total - 1;
      const frames: FrameMeta[] = [];
      const extra: CaptureMeta['extra'] = (opts.extraSizes ?? []).map((s) => ({ ...s, files: [] }));
      let gameT = 0;
      for (let i = 0; i <= lastKept; i++) {
        const t = i / fps;
        const dt = (1000 / fps) * scaleAt(shot.timeScale, t);
        gameT += dt / 1000;
        await Director.step(page, 1, dt);
        if (keep && !keep.has(i)) continue;
        const base = await page.evaluate(([fmt, wantImg]) => {
          const c = (window as unknown as { __capture: { grab(t: string, q: number): string; measure(): unknown } }).__capture;
          const img = wantImg ? c.grab(fmt === 'png' ? 'image/png' : 'image/jpeg', 0.94) : '';
          return { img, m: c.measure() };
        }, [format, !hud] as const);
        const file = `frame_${String(i).padStart(5, '0')}.${format}`;
        if (hud) {
          // HUD-on: the DOM is part of the picture, so take a real page screenshot of this frame.
          // Must happen BEFORE masks: mask() redraws the same canvas with the silhouette.
          const buf = await page.screenshot({ type: format === 'png' ? 'png' : 'jpeg', quality: format === 'png' ? undefined : 94, timeout: 120000, animations: 'allow', caret: 'initial' });
          fs.writeFileSync(path.join(dir, file), buf);
        } else fs.writeFileSync(path.join(dir, file), Buffer.from(base.img.split(',')[1], 'base64'));
        const mkData = (opts.masks ?? []).length
          ? await page.evaluate((masks) => {
              const c = (window as unknown as { __capture: { mask(w: string): string } }).__capture;
              const mk: Record<string, string> = {};
              for (const w of masks) mk[w] = c.mask(w);
              return mk;
            }, opts.masks ?? [])
          : {};
        const shotData = { m: base.m, mk: mkData };
        const mask: Record<string, string> = {};
        const m = shotData.m as { cast: FrameMeta['cast']; enemiesOnScreen: number; rig?: FrameMeta['rig'] };
        for (const [who, url] of Object.entries(shotData.mk)) {
          const mf = `mask_${who}_${String(i).padStart(5, '0')}.png`;
          const buf = Buffer.from(url.split(',')[1], 'base64');
          fs.writeFileSync(path.join(dir, mf), buf);
          mask[who] = mf;
          // exact visible share of the frame from the game's own mask (boxes overstate)
          const st = await sharp(buf).greyscale().stats();
          const visible = st.channels[0].mean / 255;
          if (m.cast[who]) m.cast[who] = { ...m.cast[who]!, maskArea: +visible.toFixed(4), inFrame: m.cast[who]!.inFrame && visible > 0.0005 };
        }
        frames.push({ i, t, gameT: +gameT.toFixed(4), file, mask: Object.keys(mask).length ? mask : undefined, cast: m.cast, enemiesOnScreen: m.enemiesOnScreen, rig: m.rig });
        // the same instant at other sizes: resize, re-render without advancing time
        for (const ex of extra) {
          await page.setViewportSize({ width: ex.width, height: ex.height });
          await page.evaluate(() => (window as unknown as { __capture: { resize(): void } }).__capture.resize());
          await Director.step(page, 1, 0.0001);
          const url = await page.evaluate(([fmt]) => (window as unknown as { __capture: { grab(t: string, q: number): string } }).__capture.grab(fmt === 'png' ? 'image/png' : 'image/jpeg', 0.95), [format] as const);
          const ef = `frame_${String(i).padStart(5, '0')}_${ex.width}x${ex.height}.${format}`;
          fs.writeFileSync(path.join(dir, ef), Buffer.from(url.split(',')[1], 'base64'));
          ex.files.push(ef);
        }
        if (extra.length) {
          await page.setViewportSize({ width: opts.width, height: opts.height });
          await page.evaluate(() => (window as unknown as { __capture: { resize(): void } }).__capture.resize());
        }
        progress(0.1 + 0.88 * (i / Math.max(1, lastKept)), `frame ${i + 1} of ${lastKept + 1}`);
      }
      const build = gameBuildInfo();
      const renderMs = Date.now() - started;
      const meta: CaptureMeta = {
        id, shotId: shot.id, shot, label: opts.label, width: opts.width, height: opts.height, fps, format, hud, deterministic: true,
        frames, extra, notes, game: { commit: build?.commit ?? null, builtAt: build?.builtAt ?? null },
        startedAt: new Date(started).toISOString(), renderMs, msPerFrame: Math.round(renderMs / Math.max(1, lastKept + 1)),
        consoleErrors: [...new Set(errors)].slice(0, 20), gpu: process.env.CAPTURE_GPU === '1',
      };
      writeJson(path.join(dir, 'meta.json'), meta);
      progress(1, 'done');
      return meta;
    } finally {
      await ctx.close().catch(() => undefined);
    }
  }
}

let shared: Director | null = null;
export const director = (): Director => (shared ??= new Director());

export function loadCapture(id: string): CaptureMeta {
  return readJson<CaptureMeta>(path.join(CAPTURES, safeId(id), 'meta.json'));
}

export function listCaptures(): CaptureMeta[] {
  if (!fs.existsSync(CAPTURES)) return [];
  return fs.readdirSync(CAPTURES)
    .filter((d) => fs.existsSync(path.join(CAPTURES, d, 'meta.json')))
    .map((d) => readJson<CaptureMeta>(path.join(CAPTURES, d, 'meta.json')))
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}
