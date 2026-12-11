import '@fontsource/orbitron/latin-700.css';
import '@fontsource/orbitron/latin-900.css';
import '@fontsource/rajdhani/latin-500.css';
import '@fontsource/rajdhani/latin-600.css';
import { WEB_BUILD } from './config/buildMode';
import './style.css';

/**
 * The entry. The plain web build and the Android app start the game at once. The Playgama build
 * (Vite mode `playgama`) first initialises the Playgama Bridge, before any game code or asset is
 * loaded, as Playgama requires, then starts the game with the Bridge's loading and ready hooks.
 */
if (import.meta.env.MODE === 'playgama') {
  void (async () => {
    const { startPlaygama } = await import('./game/playgama');
    const hooks = await startPlaygama();
    const { boot } = await import('./app');
    await boot(hooks);
  })();
} else {
  // the Time Market is on the web only: app stores and portals have their own rules for it
  if (WEB_BUILD) {
    document.getElementById('btn-market')?.removeAttribute('hidden');
    void import('./game/marketBridge').then((m) => m.initMarketBridge());
  }
  void import('./app').then(({ boot }) => boot());
}
