import type { AdBuild } from './adConfig';

/**
 * The remote kill switch: a small JSON file served with the web site (public/ads-switch.json),
 * read by the native shell at launch, so ads can be turned off without a new APK.
 *
 *   { "v": 1, "android": { "release": false, "staging": true, "fireos": true } }
 *
 * `fireos` is the Amazon Appstore build (DT Exchange, not AdMob; docs/FIRE_OS.md): its own switch
 * key, independent of the dApp Store's release/staging, so one store can be turned off without
 * touching the other. The answer is cached on the device. If the file cannot be read, the last
 * cached answer is used; with no answer at all, release and fireos builds stay off and staging
 * stays on (test ads only).
 */
export type SwitchKey = AdBuild | 'fireos';

export function parseSwitch(json: unknown, build: SwitchKey): boolean | null {
  if (!json || typeof json !== 'object') return null;
  const android = (json as { android?: unknown }).android;
  if (!android || typeof android !== 'object') return null;
  const v = (android as Record<string, unknown>)[build];
  return typeof v === 'boolean' ? v : null;
}

export function resolveSwitch(remote: boolean | null, cached: boolean | null, build: SwitchKey): boolean {
  if (remote !== null) return remote;
  if (cached !== null) return cached;
  return build === 'staging';
}
