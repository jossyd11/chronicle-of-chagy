import '@fontsource/orbitron/latin-700.css';
import '@fontsource/orbitron/latin-900.css';
import '@fontsource/rajdhani/latin-500.css';
import '@fontsource/rajdhani/latin-600.css';
import './style.css';
import { DefaultLoadingManager } from 'three';
import { Game } from './game/Game';
import { FpsMeter } from './ui/FpsMeter';
import { PlatformShell } from './game/platformShell';
import { registerServiceWorker } from './game/serviceWorker';
import { DocPages } from './ui/DocPages';
import { AdsController } from './ui/ads/AdsController';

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
function trackProgress(): () => void {
  const t0 = performance.now();
  let line = 'Rewinding the lab…';
  const show = (): void => {
    loadingText.textContent = performance.now() - t0 > SLOW_HINT_MS ? `${line} Slow connection, still loading.` : line;
  };
  DefaultLoadingManager.onProgress = (_url, loaded, total) => {
    line = `Rewinding the lab… files ${loaded}/${total}`;
    show();
  };
  const timer = setInterval(show, 1000);
  return () => {
    clearInterval(timer);
    DefaultLoadingManager.onProgress = () => {};
  };
}

async function boot(): Promise<void> {
  // About / Terms / Privacy work from the first paint, even while the game loads
  new DocPages();
  if (!webglAvailable()) {
    loading.classList.add('done');
    document.getElementById('nowebgl')!.hidden = false;
    return;
  }
  const stopProgress = trackProgress();
  try {
    const game = await Game.create(canvas, async () => {
      stopProgress();
      loadingText.textContent = 'Building the world…';
      await nextPaint();
    });
    game.setReady();
    // back button, backgrounding, WebGL context loss and the platform flag
    const shell = new PlatformShell(game.shellHooks(), canvas);
    // offline play: production web builds cache the shell and models (dist/sw.js)
    registerServiceWorker(shell.info);
    // ads: the Android app only (build mode android / android-staging); nothing on the web
    new AdsController(game.adHooks(), shell.info);
    const debug = new URLSearchParams(location.search).has('debug');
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
}

void boot();
