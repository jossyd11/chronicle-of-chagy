import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { BACK_EXIT_WINDOW_MS, backAction, detectPlatform, type BackState, type GamePhase } from '../src/core/platform/platform';

describe('platform detection', () => {
  it('the native shell is always the dApp Store build', () => {
    expect(detectPlatform({ search: '', native: true })).toEqual({ platform: 'dappstore', native: true, source: 'native' });
    expect(detectPlatform({ search: '?src=web', native: true }).platform).toBe('dappstore');
  });

  it('?src=dappstore marks a browser as the store build, any case, among other params', () => {
    for (const q of ['?src=dappstore', '?debug&src=DappStore', '?src=%20dappstore%20']) {
      expect(detectPlatform({ search: q, native: false })).toEqual({ platform: 'dappstore', native: false, source: 'query' });
    }
  });

  it('anything else is the web build', () => {
    for (const q of ['', '?debug', '?src=', '?src=play', '?srcdappstore', '%%%']) {
      expect(detectPlatform({ search: q, native: false })).toEqual({ platform: 'web', native: false, source: 'default' });
    }
  });

  it('never throws on arbitrary query strings', () => {
    fc.assert(fc.property(fc.string(), (q) => ['web', 'dappstore'].includes(detectPlatform({ search: q, native: false }).platform)));
  });
});

const base: BackState = { phase: 'title', overlayOpen: false, exitArmedAt: null, now: 10_000, canExit: true };

describe('back button', () => {
  it('pauses a run, and keeps a paused run paused', () => {
    expect(backAction({ ...base, phase: 'playing' })).toBe('pause');
    expect(backAction({ ...base, phase: 'paused' })).toBe('stay');
    // even pressed twice quickly, back never leaves a run
    expect(backAction({ ...base, phase: 'paused', exitArmedAt: base.now - 100 })).toBe('stay');
    expect(backAction({ ...base, phase: 'playing', exitArmedAt: base.now - 100 })).toBe('pause');
  });

  it('closes an open overlay before anything else', () => {
    for (const phase of ['title', 'playing', 'paused', 'ended'] as GamePhase[]) {
      expect(backAction({ ...base, phase, overlayOpen: true, exitArmedAt: base.now })).toBe('close-overlay');
    }
  });

  it('leaving takes two presses inside the window, on the native shell only', () => {
    for (const phase of ['title', 'ended'] as GamePhase[]) {
      expect(backAction({ ...base, phase })).toBe('confirm-exit');
      expect(backAction({ ...base, phase, exitArmedAt: base.now - 500 })).toBe('exit');
      expect(backAction({ ...base, phase, exitArmedAt: base.now - BACK_EXIT_WINDOW_MS - 1 })).toBe('confirm-exit');
      expect(backAction({ ...base, phase, exitArmedAt: base.now - 500, canExit: false })).toBe('confirm-exit');
      // a clock that went backwards never counts as armed
      expect(backAction({ ...base, phase, exitArmedAt: base.now + 50 })).toBe('confirm-exit');
    }
  });

  it('never exits without an armed prompt, whatever the state', () => {
    const phase = fc.constantFrom<GamePhase>('title', 'playing', 'paused', 'ended');
    fc.assert(fc.property(phase, fc.boolean(), fc.boolean(), fc.integer({ min: 0, max: 1e7 }), (p, overlayOpen, canExit, now) => backAction({ phase: p, overlayOpen, canExit, now, exitArmedAt: null }) !== 'exit'));
  });
});
