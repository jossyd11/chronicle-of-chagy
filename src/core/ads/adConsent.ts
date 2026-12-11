/**
 * The consent flow (Google UMP through the AdMob plugin) as a small state machine. The SDK is
 * initialised and ads are requested only once the flow is `ready` with `canRequestAds`. Any
 * error or unexpected event leaves it `blocked`, which means no ads, never a crash.
 */
export type ConsentPhase = 'idle' | 'requesting' | 'form' | 'ready' | 'blocked';

export interface ConsentState {
  phase: ConsentPhase;
  canRequestAds: boolean;
  /** A "privacy options" entry point must be offered in settings (UMP says so). */
  privacyOptionsRequired: boolean;
  /** The flow stopped on an SDK error, not on the player's answer. */
  failed?: boolean;
}

export type UmpStatus = 'REQUIRED' | 'NOT_REQUIRED' | 'OBTAINED' | 'UNKNOWN' | string;

export type ConsentEvent =
  | { type: 'request' }
  | { type: 'info'; status: UmpStatus; formAvailable: boolean; canRequestAds: boolean; privacyRequired: boolean }
  | { type: 'form-done'; canRequestAds: boolean; privacyRequired: boolean }
  | { type: 'error' };

export const CONSENT_START: ConsentState = { phase: 'idle', canRequestAds: false, privacyOptionsRequired: false };

export function consentStep(s: ConsentState, e: ConsentEvent): ConsentState {
  switch (e.type) {
    case 'request':
      return s.phase === 'idle' ? { ...s, phase: 'requesting', canRequestAds: false } : s;
    case 'info':
      if (s.phase !== 'requesting') return s;
      if (e.status === 'REQUIRED' && e.formAvailable) return { phase: 'form', canRequestAds: false, privacyOptionsRequired: e.privacyRequired };
      return { phase: e.canRequestAds ? 'ready' : 'blocked', canRequestAds: e.canRequestAds, privacyOptionsRequired: e.privacyRequired };
    case 'form-done':
      if (s.phase !== 'form') return s;
      return { phase: e.canRequestAds ? 'ready' : 'blocked', canRequestAds: e.canRequestAds, privacyOptionsRequired: e.privacyRequired };
    case 'error':
      return { phase: 'blocked', canRequestAds: false, privacyOptionsRequired: s.privacyOptionsRequired, failed: true };
  }
}

export function mayRequestAds(s: ConsentState): boolean {
  return s.phase === 'ready' && s.canRequestAds;
}

/**
 * Whether this build may load ads after the consent flow. Release builds: only with consent.
 * Staging and debug builds use Google's sample App ID, for which UMP always fails with "Publisher
 * misconfiguration" (that App ID has no consent message). Those builds load Google's demo ads anyway
 * after an SDK error, never after a "no" from the player.
 */
export function adsAllowed(s: ConsentState, build: 'release' | 'staging'): boolean {
  if (mayRequestAds(s)) return true;
  return build === 'staging' && s.phase === 'blocked' && s.failed === true;
}
