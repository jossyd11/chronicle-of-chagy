import { App } from '@capacitor/app';
import { SITE_URL } from '../../config/brand';
import { persist } from '../../game/persist';
import type { HttpAuth } from './backend';

/**
 * Kick sign-in for the Android app. The app cannot use the website's cookie, so:
 * 1. it opens Kick sign-in in the phone's browser (/api/kick/login?client=app);
 * 2. the server sends the browser back into the app (app.chronicleofchagy://kick/callback) with a
 *    one-time code (two minutes, single use), never the session itself;
 * 3. the app trades that code for a token (/api/kick/app/session) and sends it as a Bearer token.
 */

const TOKEN_KEY = 'chagy.kick.appToken';
const RETURN = 'app.chronicleofchagy://kick/callback';

export function appAuth(events: { signedIn: (streaming: boolean) => void; failed: (reason: string) => void }): HttpAuth {
  let wantStreaming = false;
  const handle = async (url: string | undefined): Promise<void> => {
    if (!url || !url.startsWith(RETURN)) return;
    const q = new URL(url.replace('app.chronicleofchagy://', 'https://app.invalid/')).searchParams;
    const err = q.get('error');
    const handoff = q.get('handoff');
    if (err) return events.failed(err);
    if (!handoff) return;
    try {
      const r = await fetch(`${SITE_URL}/api/kick/app/session`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ handoff }), credentials: 'omit' });
      const j = (await r.json().catch(() => ({}))) as { token?: string };
      if (!r.ok || !j.token) return events.failed('expired');
      persist.setItem(TOKEN_KEY, j.token);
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
      wantStreaming = streaming;
      location.href = `${SITE_URL}/api/kick/login?client=app${streaming ? '&streaming=1' : ''}`;
    },
    onLogout: () => persist.removeItem(TOKEN_KEY),
  };
}
