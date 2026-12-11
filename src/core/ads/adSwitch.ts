import type { AdBuild } from './adConfig';

/**
 * The remote kill switch: a small JSON file served with the web site (public/ads-switch.json),
 * read by the Android app at launch, so ads can be turned off without a new APK.
 *
 *   { "v": 1, "android": { "release": false, "staging": true }, "ios": { "release": false, "staging": true } }
 *
 * The answer is cached on the device. If the file cannot be read, the last cached answer is used;
 * with no answer at all, release builds stay off and staging builds stay on (test ads only).
 */
export function parseSwitch(json: unknown, build: AdBuild, os: 'android' | 'ios' = 'android'): boolean | null {
  if (!json || typeof json !== 'object') return null;
  const app = (json as Record<string, unknown>)[os];
  if (!app || typeof app !== 'object') return null;
  const v = (app as Record<string, unknown>)[build];
  return typeof v === 'boolean' ? v : null;
}

export function resolveSwitch(remote: boolean | null, cached: boolean | null, build: AdBuild): boolean {
  if (remote !== null) return remote;
  if (cached !== null) return cached;
  return build === 'staging';
}
