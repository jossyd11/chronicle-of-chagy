import type {} from '@playgama/bridge/global';
import { setLocale, STRINGS, type Locale } from '../i18n/strings';
import type { BootHooks } from '../app';
import { HOST } from './hostPlatform';
import { parseSnapshot, snapshotBackend, usePersistBackend } from './persist';

/**
 * The Playgama Bridge around the game (Vite mode `playgama` only; docs/PLAYGAMA.md). Covers the
 * Bridge's required steps (wiki.playgama.com/playgama/bridge-sdk/api, "Required steps"):
 * 1. playgama-bridge-config.json ships next to index.html (vite.config.ts copies it);
 * 2. the Bridge script is the first script in <head>, and this runs before any game code loads;
 * 3. the game's language follows `platform.language` (English when the game has no match);
 * 4. saves go only through Bridge storage (persist.ts, one `chagy` entry);
 * 5. the platform's pause and audio states pause and mute the game, from the start;
 * 6. `game_ready` is sent when the title screen is playable;
 * 7./8. ads go through the Bridge (src/ui/ads/playgamaProvider.ts), hidden where unsupported.
 */

/** The single Bridge storage key that holds every saved `chagy.*` value. */
const SAVE_KEY = 'chagy';

export async function startPlaygama(): Promise<BootHooks> {
  const b = window.bridge;
  if (!b) {
    console.warn('[playgama] the Bridge script is missing; starting without it');
    return {};
  }
  try {
    await b.initialize();
  } catch (err) {
    console.warn('[playgama] Bridge initialisation failed; starting without it', err);
    return {};
  }

  // saves: read once, before the game reads any setting
  let initial: Record<string, string> = {};
  try {
    initial = parseSnapshot(await b.storage.get(SAVE_KEY, true));
  } catch (err) {
    console.warn('[playgama] could not read the save; starting fresh', err);
  }
  const backend = snapshotBackend(initial, (all) => {
    b.storage.set(SAVE_KEY, JSON.stringify(all)).catch((err: unknown) => console.warn('[playgama] save failed', err));
  });
  usePersistBackend(backend);
  // never lose the last change to a closed tab
  document.addEventListener('visibilitychange', () => { if (document.hidden) backend.flush(); });
  window.addEventListener('pagehide', () => backend.flush());

  // what the host allows
  HOST.host = 'playgama';
  HOST.externalLinks = !!b.platform.isExternalLinksAllowed;
  HOST.pauseKeys = ['KeyP'];
  const type = b.device.type as string;
  HOST.touchDevice = type === 'mobile' || type === 'tablet' ? true : type === 'desktop' || type === 'tv' ? false : null;

  // language: the platform's, when the game has it
  const lang = String(b.platform.language || 'en').toLowerCase().split(/[-_]/)[0] as Locale;
  if (lang in STRINGS) setLocale(lang);

  return {
    progress: (p) => {
      try {
        b.setGameLoadingProgress(Math.max(0, Math.min(100, Math.round(p))));
      } catch {
        /* older platforms: no loading bar */
      }
    },
    ready: (game) => {
      const hooks = game.shellHooks();
      let paused = !!b.platform.isPaused;
      let audioOff = !b.platform.isAudioEnabled;
      const applyAudio = (): void => {
        if (paused || audioOff) hooks.suspendAudio();
        else hooks.resumeAudio();
      };
      b.platform.on(b.EVENT_NAME.PAUSE_STATE_CHANGED, (isPaused: unknown) => {
        paused = !!isPaused;
        if (paused && hooks.phase() === 'playing') hooks.pause();
        applyAudio();
      });
      b.platform.on(b.EVENT_NAME.AUDIO_STATE_CHANGED, (isEnabled: unknown) => {
        audioOff = !isEnabled;
        applyAudio();
      });
      if (paused || audioOff) applyAudio();
      // gameplay lifecycle for the platform's analytics (optional messages)
      const send = (m: string): void => void b.platform.sendMessage(m).catch(() => {});
      window.addEventListener('chagy:run-start', () => send('level_started'));
      window.addEventListener('chagy:run-end', (e) => send((e as CustomEvent<{ win: boolean }>).detail?.win ? 'level_completed' : 'level_failed'));
      send('game_ready');
      console.info('[playgama] game_ready sent');
    },
  };
}
