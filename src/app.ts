/** The game's boot: loads the world, then wires the shells around it (main.ts starts it). */
import { DefaultLoadingManager } from 'three';
import { Game } from './game/Game';
import { FpsMeter } from './ui/FpsMeter';
import { PlatformShell } from './game/platformShell';
import { registerServiceWorker } from './game/serviceWorker';
import { DocPages } from './ui/DocPages';
import { AdsController } from './ui/ads/AdsController';
import { AnalyticsController } from './ui/analytics/AnalyticsController';
import { SITE_URL } from './config/brand';
import { HOST } from './game/hostPlatform';

const canvas = document.getElementById('scene') as HTMLCanvasElement;
const loading = document.getElementById('loading')!;
const loadingText = document.getElementById('loading-text')!;

/** After this long the loading line says the connection is slow, so it never looks frozen (ms). */
const SLOW_HINT_MS = 12_000;

function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') ?? c.getContext('webgl'));
  } catch {
    return false;
  }
}

/**
 * Resolves after the browser has painted, so a status line shows before a long synchronous step.
 * Capped by a timeout: hidden tabs pause animation frames, and loading must not wait on them.
 */
function nextPaint(): Promise<void> {
  return new Promise((r) => {
    const t = setTimeout(r, 150);
    requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(t); r(); }));
  });
}

/** Shows how many files have arrived (every GLTFLoader uses the default manager, which also counts embedded textures). */
function trackProgress(report?: (percent: number) => void): () => void {
  const t0 = performance.now();
  let line = 'Rewinding the lab…';
  const show = (): void => {
    loadingText.textContent = performance.now() - t0 > SLOW_HINT_MS ? `${line} Slow connection, still loading.` : line;
  };
  DefaultLoadingManager.onProgress = (_url, loaded, total) => {
    line = `Rewinding the lab… files ${loaded}/${total}`;
    show();
    // the files are about 90% of the wait; building the world is the rest
    if (total > 0) report?.(Math.min(90, Math.round((loaded / total) * 90)));
  };
  const timer = setInterval(show, 1000);
  return () => {
    clearInterval(timer);
    DefaultLoadingManager.onProgress = () => {};
  };
}

/** Hooks a host shell (the Playgama Bridge) wants around the boot; all optional. */
export interface BootHooks {
  /** Loading progress, 0-100. */
  progress?(percent: number): void;
  /** The title screen is up and playable. */
  ready?(game: Game): void;
}

/** Start-up steps in the console: the Android test builds put them in their crash reports. */
const mark = (step: string): void => console.info(`[boot] ${step}`);

export async function boot(hooks: BootHooks = {}): Promise<void> {
  mark('boot');
  // About / Terms / Privacy work from the first paint, even while the game loads
  new DocPages();
  if (!webglAvailable()) {
    mark('no WebGL');
    loading.classList.add('done');
    document.getElementById('nowebgl')!.hidden = false;
    return;
  }
  hooks.progress?.(0);
  const stopProgress = trackProgress(hooks.progress);
  let game: Game;
  try {
    mark('loading assets');
    game = await Game.create(canvas, async () => {
      stopProgress();
      mark('assets loaded, building the world');
      loadingText.textContent = 'Building the world…';
      await nextPaint();
    });
    game.setReady();
    mark('world ready');
    // back button, backgrounding, WebGL context loss and the platform flag
    const shell = new PlatformShell(game.shellHooks(), canvas);
    // offline play: production web builds cache the shell and models (dist/sw.js)
    registerServiceWorker(shell.info);
    // ads: the Android app (AdMob) and the Playgama build (Bridge); none in the plain web build
    new AdsController(game.adHooks(), shell.info);
    // Kick Streamer Mode: the web build on our own site, and the Android app (which streams
    // directly); never in the Playgama build. Its server is the Netlify site.
    const androidApp = import.meta.env.MODE.startsWith('android') && shell.info.native;
    const ourWeb = import.meta.env.MODE !== 'playgama' && !import.meta.env.MODE.startsWith('android') && !shell.info.native;
    // optional anonymous usage counts: the plain web build only, off until the player says yes (docs/ANALYTICS.md)
    void new AnalyticsController({ mode: import.meta.env.MODE, native: shell.info.native, host: HOST.host, platform: shell.info.platform, base: '' })
      .start()
      .catch(() => undefined);
    if (ourWeb || androidApp) {
      void import('./ui/kick/StreamerController')
        .then((m) => m.startStreamerMode(game.streamHooks(), HOST.externalLinks, androidApp))
        .catch((err) => console.info('[kick] Streamer Mode not started', err));
    }
    // the economy's server ledger: the same builds, and only if economy-switch.json says on
    if (ourWeb || androidApp) {
      void game.startLedger({ base: androidApp ? SITE_URL : '', platform: androidApp ? 'android' : 'web' })
        .then((on) => console.info(`[economy] server ledger ${on ? 'on' : 'off'}`))
        .catch(() => undefined);
    }
    // RIFT ORACLE (Daily Challenge worlds drawn on Solana by MagicBlock VRF): the same builds, only if solana-switch.json says on
    if (ourWeb || androidApp) {
      void game.startRiftOracle({ base: androidApp ? SITE_URL : '', platform: androidApp ? 'android' : 'web' }).catch(() => undefined);
    }
    // Legion Wall (read-only Magic Eden ticker): the same builds as Kick, and only if solana-switch.json says on
    if (ourWeb || androidApp) {
      void import('./ui/solana/LegionWall')
        .then((m) => m.startLegionWall({ platform: androidApp ? 'android' : 'web', base: androidApp ? SITE_URL : '', externalLinks: HOST.externalLinks }))
        .catch((err) => console.info('[solana] Legion Wall not started', err));
    }
    const query = new URLSearchParams(location.search);
    const lab = query.has('lab');
    const debug = query.has('debug') || lab;
    if (lab) void import('./lab/lab').then((m) => m.installLab(game.labHooks()));
    if (debug) {
      (window as unknown as { __chagy: unknown }).__chagy = game.debugApi();
    }
    // the FPS and frame-time readout for device testing: ?debug, or a build with VITE_PERF_HUD=1
    if (debug || import.meta.env.VITE_PERF_HUD === '1') {
      const meter = new FpsMeter();
      (window as unknown as { __chagyPerf: () => unknown }).__chagyPerf = () => meter.snapshot();
    }
  } catch (err) {
    stopProgress();
    console.error(err);
    loadingText.textContent = 'Failed to load. Reload the page to retry.';
    return;
  }
  loading.classList.add('done');
  hooks.progress?.(100);
  hooks.ready?.(game);
  mark('title screen up');
}
