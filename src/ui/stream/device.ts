/**
 * Where Streamer Mode runs, which decides how GO LIVE works:
 * - `desktop`: the web game on a computer, streaming through OBS (one-click setup);
 * - `app`: the Android app, streaming directly from the phone;
 * - `mobile-web`: a phone or tablet browser. Streaming from there means leaving the game for
 *   another app, which pauses or reloads it, so the game points to the desktop web version or
 *   the Android app instead (chat play and alerts still work here).
 */
export type StreamContext = 'desktop' | 'app' | 'mobile-web';

export function streamContext(native: boolean): StreamContext {
  if (native) return 'app';
  const mm = (q: string): boolean => typeof matchMedia === 'function' && matchMedia(q).matches;
  const touchOnly = mm('(pointer: coarse)') && !mm('(any-pointer: fine)');
  const mobileUa = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  return touchOnly || (mobileUa && !mm('(any-pointer: fine)')) ? 'mobile-web' : 'desktop';
}
