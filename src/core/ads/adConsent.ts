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
      return { phase: 'blocked', canRequestAds: false, privacyOptionsRequired: s.privacyOptionsRequired };
  }
}

export function mayRequestAds(s: ConsentState): boolean {
  return s.phase === 'ready' && s.canRequestAds;
}
