/**
 * Where Streamer Mode runs, which decides how GO LIVE works:
 * - `desktop`: the web game on a computer, streaming through OBS (one-click setup);
 * - `app`: the Android app, streaming directly from the phone;
 * - `ios-app`: the iPhone and iPad app. Chat play, votes, alerts and the leaderboard work there;
 *   going live straight from an iPhone needs a ReplayKit broadcast extension, which this version
 *   does not have, so GO LIVE points to a computer (OBS) or the Android app;
 * - `mobile-web`: a phone or tablet browser. Streaming from there means leaving the game for
 *   another app, which pauses or reloads it, so the game points to the desktop web version or
 *   the Android app instead (chat play and alerts still work here).
 */
export type StreamContext = 'desktop' | 'app' | 'ios-app' | 'mobile-web';

export function streamContext(native: boolean, os: 'android' | 'ios' = 'android'): StreamContext {
  if (native) return os === 'ios' ? 'ios-app' : 'app';
  const mm = (q: string): boolean => typeof matchMedia === 'function' && matchMedia(q).matches;
  const touchOnly = mm('(pointer: coarse)') && !mm('(any-pointer: fine)');
  const mobileUa = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  return touchOnly || (mobileUa && !mm('(any-pointer: fine)')) ? 'mobile-web' : 'desktop';
}
