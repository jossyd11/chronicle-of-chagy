import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { AD_POLICY, V1_FORMATS, canShow, type AdContext, type AdFlags } from '../src/core/ads/adPolicy';
import { PLACEMENT_FORMAT, type AdPlacement, type AdResult } from '../src/core/ads/adTypes';
import { rewardFor } from '../src/core/ads/adRewards';
import { CONSENT_START, consentStep, mayRequestAds, type ConsentEvent } from '../src/core/ads/adConsent';
import { isTestUnit, resolveUnits } from '../src/core/ads/adConfig';
import { parseSwitch, resolveSwitch } from '../src/core/ads/adSwitch';
import prod from '../src/config/ads.android.json';
import test from '../src/config/ads.test.json';
import fireos from '../src/config/ads.fireos.json';
import { isPlaceholder } from '../src/ui/ads/dtExchangeProvider';
import type { GamePhase } from '../src/core/platform/platform';

const on: AdFlags = { enabled: true, formats: V1_FORMATS };
const ended: AdContext = { phase: 'ended', hidden: false, consentReady: true, dailyRun: false, runsFinished: 10, win: false, cause: 'robots', revivedThisRun: false, bonusOffered: true, now: 1e7, interstitialsShown: [] };
const PLACEMENTS = Object.keys(PLACEMENT_FORMAT) as AdPlacement[];
const phase = fc.constantFrom<GamePhase>('title', 'playing', 'paused', 'ended');
const ctx = fc.record<AdContext>({
  phase,
  hidden: fc.boolean(),
  consentReady: fc.boolean(),
  dailyRun: fc.boolean(),
  runsFinished: fc.integer({ min: 0, max: 50 }),
  win: fc.boolean(),
  cause: fc.constantFrom('robots', 'collapse', 'retire', 'win', null),
  revivedThisRun: fc.boolean(),
  bonusOffered: fc.boolean(),
  now: fc.integer({ min: 0, max: 1e9 }),
  interstitialsShown: fc.array(fc.integer({ min: 0, max: 1e9 }), { maxLength: 5 }),
});
const flags = fc.record<AdFlags>({ enabled: fc.boolean(), platformFrequency: fc.boolean(), formats: fc.record({ banner: fc.boolean(), interstitial: fc.boolean(), rewarded: fc.boolean(), native: fc.boolean(), rewardedInterstitial: fc.boolean(), appOpen: fc.boolean() }) });

describe('ad placement policy', () => {
  it('no banner (or any ad) while a run is on screen', () => {
    fc.assert(fc.property(ctx, flags, fc.constantFrom(...PLACEMENTS), (c, f, p) => (c.phase === 'playing' || c.phase === 'paused' ? !canShow(p, c, f).ok : true)));
  });

  it('never an app-open ad in v1, even with every flag on', () => {
    fc.assert(fc.property(ctx, (c) => !canShow('app-open', c, { enabled: true, formats: { ...V1_FORMATS, appOpen: true } }).ok));
  });

  it('with the kill switch off, every placement is unavailable', () => {
    fc.assert(fc.property(ctx, flags, fc.constantFrom(...PLACEMENTS), (c, f, p) => !canShow(p, c, { ...f, enabled: false }).ok));
  });

  it('nothing before consent, nothing while hidden', () => {
    fc.assert(fc.property(ctx, flags, fc.constantFrom(...PLACEMENTS), (c, f, p) => (!c.consentReady || c.hidden ? !canShow(p, c, f).ok : true)));
  });

  it('native, rewarded interstitial and app open stay off by default', () => {
    for (const p of ['native-card', 'rewarded-interstitial-bonus', 'app-open'] as AdPlacement[]) expect(canShow(p, ended, on).ok).toBe(false);
  });

  it('banner on menus only after the first runs; interstitial only at run end after them', () => {
    expect(canShow('menu-banner', { ...ended, phase: 'title', runsFinished: AD_POLICY.graceRuns - 1 }, on).ok).toBe(false);
    expect(canShow('menu-banner', { ...ended, phase: 'title', runsFinished: AD_POLICY.graceRuns }, on).ok).toBe(true);
    expect(canShow('run-end-interstitial', { ...ended, phase: 'title' }, on).ok).toBe(false);
    for (let r = 0; r <= AD_POLICY.graceRuns; r++) expect(canShow('run-end-interstitial', { ...ended, runsFinished: r }, on).ok).toBe(false);
    expect(canShow('run-end-interstitial', { ...ended, runsFinished: AD_POLICY.graceRuns + 1 }, on).ok).toBe(true);
  });

  it('interstitials never exceed 1 per 4 minutes or 3 per session, for any request sequence', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 1, max: 10 * 60_000 }), { minLength: 1, maxLength: 60 }), (gaps) => {
        const shown: number[] = [];
        let now = 1e7;
        for (const g of gaps) {
          now += g;
          if (canShow('run-end-interstitial', { ...ended, now, interstitialsShown: shown }, on).ok) shown.push(now);
        }
        for (let i = 1; i < shown.length; i++) if (shown[i] - shown[i - 1] < AD_POLICY.interstitialMinGapMs) return false;
        return shown.length <= AD_POLICY.interstitialsPerSession;
      }),
    );
  });

  it('revive only after a defeat by damage, once, and never in the Daily Challenge', () => {
    expect(canShow('rewarded-revive', ended, on).ok).toBe(true);
    expect(canShow('rewarded-revive', { ...ended, dailyRun: true }, on).ok).toBe(false);
    expect(canShow('rewarded-revive', { ...ended, revivedThisRun: true }, on).ok).toBe(false);
    expect(canShow('rewarded-revive', { ...ended, cause: 'collapse' }, on).ok).toBe(false);
    expect(canShow('rewarded-revive', { ...ended, win: true, cause: 'win' }, on).ok).toBe(false);
    expect(canShow('rewarded-revive', { ...ended, cause: 'retire' }, on).ok).toBe(false);
  });

  it('platform-managed frequency: the game adds no caps or grace, but still never during a run', () => {
    const pf: AdFlags = { ...on, platformFrequency: true };
    for (let i = 0; i < 10; i++) expect(canShow('run-end-interstitial', { ...ended, runsFinished: 0, now: 1e7 + i, interstitialsShown: Array.from({ length: i }, (_, k) => 1e7 + k) }, pf).ok).toBe(true);
    expect(canShow('menu-banner', { ...ended, phase: 'title', runsFinished: 0 }, pf).ok).toBe(true);
    for (const phase of ['playing', 'paused'] as GamePhase[]) expect(canShow('run-end-interstitial', { ...ended, phase }, pf).ok).toBe(false);
    expect(canShow('rewarded-revive', { ...ended, dailyRun: true }, pf).ok).toBe(false);
  });
});

describe('ad rewards', () => {
  it('only a completed view grants, and never in the Daily Challenge', () => {
    const result = fc.constantFrom<AdResult>('completed', 'skipped', 'unavailable', 'error');
    fc.assert(fc.property(fc.constantFrom(...PLACEMENTS), result, fc.boolean(), (p, r, daily) => (r !== 'completed' || daily ? rewardFor(p, r, daily) === null : true)));
    expect(rewardFor('rewarded-revive', 'completed', false)).toMatchObject({ kind: 'revive' });
    expect(rewardFor('run-end-interstitial', 'completed', false)).toBeNull();
  });
});

describe('consent', () => {
  const ev = fc.oneof(
    fc.constant<ConsentEvent>({ type: 'request' }),
    fc.record({ type: fc.constant('info' as const), status: fc.constantFrom('REQUIRED', 'NOT_REQUIRED', 'OBTAINED', 'UNKNOWN'), formAvailable: fc.boolean(), canRequestAds: fc.boolean(), privacyRequired: fc.boolean() }),
    fc.record({ type: fc.constant('form-done' as const), canRequestAds: fc.boolean(), privacyRequired: fc.boolean() }),
    fc.constant<ConsentEvent>({ type: 'error' }),
  );

  it('ads are never allowed before the flow has run, nor without canRequestAds', () => {
    fc.assert(
      fc.property(fc.array(ev, { maxLength: 12 }), (events) => {
        let s = CONSENT_START;
        let requested = false;
        for (const e of events) {
          if (e.type === 'request' && s.phase === 'idle') requested = true;
          s = consentStep(s, e);
          if (mayRequestAds(s) && (!requested || !s.canRequestAds)) return false;
        }
        return true;
      }),
    );
  });

  it('a required form must be completed first; an error blocks', () => {
    let s = consentStep(CONSENT_START, { type: 'request' });
    s = consentStep(s, { type: 'info', status: 'REQUIRED', formAvailable: true, canRequestAds: true, privacyRequired: true });
    expect(mayRequestAds(s)).toBe(false);
    expect(mayRequestAds(consentStep(s, { type: 'form-done', canRequestAds: true, privacyRequired: true }))).toBe(true);
    expect(mayRequestAds(consentStep(s, { type: 'error' }))).toBe(false);
  });
});

describe('ad unit IDs per build', () => {
  it('staging always resolves to Google test units; release to the configured units', () => {
    const t = resolveUnits('staging', test.units)!;
    expect(Object.values(t).every(isTestUnit)).toBe(true);
    expect(resolveUnits('release', prod.units)).toEqual(prod.units);
    // the wrong IDs for a build resolve to nothing (no ads), never to a mix
    expect(resolveUnits('staging', prod.units)).toBeNull();
    expect(resolveUnits('release', test.units)).toBeNull();
    fc.assert(
      fc.property(fc.dictionary(fc.constantFrom('banner', 'interstitial', 'native', 'rewarded', 'rewardedInterstitial', 'appOpen'), fc.oneof(fc.string(), fc.constantFrom(...Object.values(prod.units), ...Object.values(test.units)))), (u) => {
        const s = resolveUnits('staging', u);
        const r = resolveUnits('release', u);
        return (s === null || Object.values(s).every(isTestUnit)) && (r === null || !Object.values(r).some(isTestUnit));
      }),
    );
  });

  it('the App IDs use the app form (with a tilde)', () => {
    expect(prod.appId).toBe('ca-app-pub-3657990807605676~9739655886');
    expect(test.appId).toMatch(/^ca-app-pub-3940256099942544~\d{10}$/);
  });
});

describe('remote kill switch', () => {
  it('reads the build flag; unknown keeps the cache; nothing known means release off, staging on', () => {
    expect(parseSwitch({ v: 1, android: { release: true, staging: false } }, 'release')).toBe(true);
    expect(parseSwitch({ android: { release: 'yes' } }, 'release')).toBeNull();
    expect(parseSwitch('junk', 'release')).toBeNull();
    expect(resolveSwitch(null, true, 'release')).toBe(true);
    expect(resolveSwitch(null, null, 'release')).toBe(false);
    expect(resolveSwitch(null, null, 'staging')).toBe(true);
    expect(resolveSwitch(false, true, 'staging')).toBe(false);
  });

  it('fireos (the Amazon Appstore build, DT Exchange) is its own key, independent of release/staging', () => {
    expect(parseSwitch({ v: 1, android: { release: false, staging: true, fireos: true } }, 'fireos')).toBe(true);
    // fireos has no answer in the file: release/staging values never leak into it
    expect(parseSwitch({ v: 1, android: { release: true, staging: true } }, 'fireos')).toBeNull();
    expect(resolveSwitch(null, null, 'fireos')).toBe(false); // unknown build defaults off, same as release
    expect(resolveSwitch(null, true, 'fireos')).toBe(true);
    expect(resolveSwitch(false, true, 'fireos')).toBe(false);
  });
});

describe('DT Exchange (Fire OS build): placeholder config is never mistaken for a real one', () => {
  it('the shipped config is still the placeholder, until a real DT Console app exists', () => {
    expect(isPlaceholder(fireos)).toBe(true);
  });
  it('is a placeholder if the app ID or any placement is still a PENDING_ value, never otherwise', () => {
    const real = { appId: 'abc123', placements: { banner: 'b1', interstitial: 'i1', rewarded: 'r1' } };
    expect(isPlaceholder(real)).toBe(false);
    expect(isPlaceholder({ ...real, appId: 'PENDING_x' })).toBe(true);
    expect(isPlaceholder({ ...real, placements: { ...real.placements, rewarded: 'PENDING_rewarded' } })).toBe(true);
  });
});
