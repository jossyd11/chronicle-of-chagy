import { App } from '@capacitor/app';
import { SITE_URL } from '../../config/brand';
import { persist } from '../../game/persist';
import type { HttpAuth } from './backend';

/**
 * Kick sign-in for the Android and iPhone apps. The app cannot use the website's cookie, so:
 * 1. it opens Kick sign-in in the phone's browser (/api/kick/login?client=app);
 * 2. the server sends the browser back into this exact app build (an Android intent link naming
 *    its package, so store, staging and debug installs each get their own sign-in) with a one-time
 *    code (two minutes, single use), never the session itself;
 * 3. the app trades that code for a token (/api/kick/app/session) and sends it as a Bearer token.
 */

const TOKEN_KEY = 'chagy.kick.appToken';
const RETURN = 'app.chronicleofchagy://kick/callback';
/** Survives the trip to the browser (Android may close the app meanwhile). */
const WANT_KEY = 'chagy.kick.appWantStreaming';

/** This build's package name (app.chronicleofchagy, .staging or .debug). */
let pkg: Promise<string> | null = null;
function appPackage(): Promise<string> {
  pkg ??= App.getInfo()
    .then((i) => i.id)
    .catch(() => 'app.chronicleofchagy');
  return pkg;
}

let pendingSignIn: { streaming: boolean } | null = null;

/** A sign-in that finished and was not shown yet (read once). */
export function takeAppSignIn(): { streaming: boolean } | null {
  const p = pendingSignIn;
  pendingSignIn = null;
  return p;
}

/** `os` picks how the sign-in page sends the browser back: an Android intent link, or the iOS URL scheme. */
export function appAuth(os: 'android' | 'ios', events: { signedIn: (streaming: boolean) => void; failed: (reason: string) => void }): HttpAuth {
  const handle = async (url: string | undefined): Promise<void> => {
    if (!url || !url.startsWith(RETURN)) return;
    const q = new URL(url.replace('app.chronicleofchagy://', 'https://app.invalid/')).searchParams;
    const err = q.get('error');
    const handoff = q.get('handoff');
    const wantStreaming = q.get('streaming') === '1' || persist.getItem(WANT_KEY) === '1';
    persist.removeItem(WANT_KEY);
    if (err) return events.failed(err);
    if (!handoff) return;
    try {
      const r = await fetch(`${SITE_URL}/api/kick/app/session`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ handoff }), credentials: 'omit' });
      const j = (await r.json().catch(() => ({}))) as { token?: string };
      if (!r.ok || !j.token) return events.failed('expired');
      persist.setItem(TOKEN_KEY, j.token);
      // a cold start can finish before Streamer Mode is listening: keep it for takeAppSignIn()
      pendingSignIn = { streaming: wantStreaming };
      events.signedIn(wantStreaming);
    } catch {
      events.failed('kick');
    }
  };
  void App.addListener('appUrlOpen', (e) => void handle(e.url)).catch(() => undefined);
  void App.getLaunchUrl().then((l) => handle(l?.url)).catch(() => undefined);
  return {
    base: SITE_URL,
    token: () => persist.getItem(TOKEN_KEY),
    // an outside address: the app hands it to the phone's browser
    login: (streaming) => {
      if (streaming) persist.setItem(WANT_KEY, '1');
      else persist.removeItem(WANT_KEY);
      void appPackage().then((id) => {
        location.href = `${SITE_URL}/api/kick/login?client=app${streaming ? '&streaming=1' : ''}${os === 'ios' ? '&os=ios' : ''}&pkg=${encodeURIComponent(id)}`;
      });
    },
    onLogout: () => persist.removeItem(TOKEN_KEY),
  };
}
