/** double: the run's shards again (end screen). chest: the daily chest. supply: the supply drop (title and shop). */
export type BonusKind = 'double' | 'chest' | 'supply';

/**
 * The seam between the economy and the ad layer. `AdsController` fills it in once a provider is
 * ready (AdMob on Android, Playgama on the web build and portals); until then, and in any build
 * with no ads, `available` is false and the economy shows no ad button at all.
 * The economy never sees a provider, only this.
 */
export interface AdBonusApi {
  /** An ad for this bonus could play right now (ready, allowed by the policy, not in a Daily Challenge). */
  available(kind: BonusKind): boolean;
  /** Play it. Resolves true only when the ad completed and the bonus may be paid. Never throws. */
  watch(kind: BonusKind): Promise<boolean>;
}

const none: AdBonusApi = { available: () => false, watch: () => Promise.resolve(false) };

let api: AdBonusApi = none;
const listeners = new Set<() => void>();

export const adBonus: AdBonusApi = {
  available: (k) => api.available(k),
  watch: (k) => api.watch(k),
};

export function setAdBonusApi(next: AdBonusApi | null): void {
  api = next ?? none;
  notifyAdBonus();
}

/** Called by the ad layer whenever readiness may have changed. */
export function notifyAdBonus(): void {
  for (const l of listeners) l();
}

export function onAdBonusChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
