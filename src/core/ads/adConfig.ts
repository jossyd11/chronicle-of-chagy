import type { AdUnitIds } from './adTypes';

/**
 * Checks the ad unit IDs a build carries against its build type. Imported only by the Android
 * ad adapter, so the web bundle never contains any of this.
 *
 * - `staging` (debug and staging APKs): every unit must be one of Google's sample test units,
 *   from Google's own publisher account.
 * - `release`: every unit must be a well-formed unit of another publisher (never a test unit).
 * A build whose IDs fail the check resolves to null, which means no ads at all.
 */
export type AdBuild = 'release' | 'staging';

/** Google's sample publisher (developers.google.com/admob/android/next-gen/test-ads). */
export const GOOGLE_TEST_PUBLISHER = 'ca-app-pub-3940256099942544';

const UNIT = /^ca-app-pub-\d{16}\/\d{10}$/;
const KEYS: readonly (keyof AdUnitIds)[] = ['banner', 'interstitial', 'native', 'rewarded', 'rewardedInterstitial', 'appOpen'];

export function isTestUnit(id: string): boolean {
  return UNIT.test(id) && id.startsWith(`${GOOGLE_TEST_PUBLISHER}/`);
}

export function resolveUnits(build: AdBuild, units: unknown): AdUnitIds | null {
  if (!units || typeof units !== 'object') return null;
  const u = units as Record<string, unknown>;
  const out = {} as AdUnitIds;
  for (const k of KEYS) {
    const id = u[k];
    if (typeof id !== 'string' || !UNIT.test(id)) return null;
    if (build === 'staging' ? !isTestUnit(id) : isTestUnit(id)) return null;
    out[k] = id;
  }
  return out;
}
