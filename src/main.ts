import '@fontsource/orbitron/latin-700.css';
import '@fontsource/orbitron/latin-900.css';
import '@fontsource/rajdhani/latin-500.css';
import '@fontsource/rajdhani/latin-600.css';
import './style.css';
import { Game } from './game/Game';

const canvas = document.getElementById('scene') as HTMLCanvasElement;
const loading = document.getElementById('loading')!;

function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') ?? c.getContext('webgl'));
  } catch {
    return false;
  }
}

async function boot(): Promise<void> {
  if (!webglAvailable()) {
    loading.classList.add('done');
    document.getElementById('nowebgl')!.hidden = false;
    return;
  }
  try {
    const game = await Game.create(canvas);
    game.setReady();
    if (new URLSearchParams(location.search).has('debug')) {
      (window as unknown as { __chagy: unknown }).__chagy = game.debugApi();
    }
  } catch (err) {
    console.error(err);
    document.getElementById('loading-text')!.textContent = 'Failed to load. Reload the page to retry.';
    return;
  }
  loading.classList.add('done');
}

void boot();
