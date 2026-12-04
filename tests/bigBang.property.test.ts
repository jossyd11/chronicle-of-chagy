import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { BIGBANG, BigBangMachine, requiredHackSync, type BigBangPhase } from '../src/core/boss/bigBang';
import { StasisBubble } from '../src/core/rift/stasisBubble';

const ORDER: BigBangPhase[] = ['FROZEN_BLAST', 'COUNTDOWN', 'COLLAPSE', 'DEFEATED'];

type Op =
  | { k: 'anchor' } | { k: 'final' } | { k: 'absorb' }
  | { k: 'hack'; id: string } | { k: 'damage'; n: number } | { k: 'tick'; dt: number };

const opArb: fc.Arbitrary<Op> = fc.oneof(
  fc.constant<Op>({ k: 'anchor' }),
  fc.constant<Op>({ k: 'final' }),
  fc.constant<Op>({ k: 'absorb' }),
  fc.record({ k: fc.constant('hack' as const), id: fc.constantFrom('a', 'b', 'c', 'd') }),
  fc.record({ k: fc.constant('damage' as const), n: fc.oneof(fc.double({ min: -100, max: 900 }), fc.constant(NaN), fc.constant(Infinity)) }),
  fc.record({ k: fc.constant('tick' as const), dt: fc.double({ min: -1, max: 6 }) }),
);

function apply(m: BigBangMachine, op: Op): void {
  if (op.k === 'anchor') m.destroyAnchor();
  else if (op.k === 'final') m.destroyFinalAnchor();
  else if (op.k === 'absorb') m.absorbRelease();
  else if (op.k === 'hack') m.hack(op.id);
  else if (op.k === 'damage') m.damage(op.n);
  else m.tick(op.dt);
}

describe('BIGBANG phases (requirement R6)', () => {
  it('only ever move forward, anchors never increase, the charge stays in 0..1, DEFEATED is absorbing', () => {
    fc.assert(fc.property(fc.integer({ min: 0, max: 6 }), fc.array(opArb, { maxLength: 150 }), (freed, ops) => {
      const m = new BigBangMachine(freed);
      let lastPhase = 0;
      let lastAnchors = m.anchorsRemaining;
      let defeated = false;
      for (const op of ops) {
        apply(m, op);
        const s = m.snapshot();
        const idx = ORDER.indexOf(s.phase);
        expect(idx).toBeGreaterThanOrEqual(lastPhase);
        expect(s.anchorsRemaining).toBeLessThanOrEqual(lastAnchors);
        expect(s.anchorsRemaining).toBeGreaterThanOrEqual(0);
        expect(s.charge).toBeGreaterThanOrEqual(0);
        expect(s.charge).toBeLessThanOrEqual(1);
        if (defeated) expect(s.phase).toBe('DEFEATED');
        if (s.phase === 'DEFEATED') defeated = true;
        lastPhase = idx;
        lastAnchors = s.anchorsRemaining;
      }
    }));
  });

  it('cannot skip ahead: the final anchor and Absorb & Release need the collapse, and PAKO', () => {
    const m = new BigBangMachine(0);
    m.destroyFinalAnchor();
    expect(m.anchorsRemaining).toBe(BIGBANG.phase1Anchors + BIGBANG.finalAnchors);
    expect(m.absorbRelease()).toBe(false);
    for (let i = 0; i < BIGBANG.phase1Anchors; i++) m.destroyAnchor();
    expect(m.phase).toBe('COUNTDOWN');
    expect(m.absorbRelease()).toBe(false);
    m.destroyFinalAnchor(); // still ignored: not in COLLAPSE yet
    expect(m.snapshot().pakoFreed).toBe(false);
  });

  it('phase 1 ends exactly when the last of its anchors breaks', () => {
    const m = new BigBangMachine(2);
    for (let i = 0; i < BIGBANG.phase1Anchors - 1; i++) {
      m.destroyAnchor();
      expect(m.phase).toBe('FROZEN_BLAST');
    }
    m.destroyAnchor();
    expect(m.phase).toBe('COUNTDOWN');
  });
});

describe('synchronised hack rule (requirement R7)', () => {
  it('requires min(freed, 3) allies, and none (damage path) when nobody is freed', () => {
    expect(requiredHackSync(0)).toBe(0);
    expect(requiredHackSync(-3)).toBe(0);
    expect(requiredHackSync(NaN)).toBe(0);
    expect(requiredHackSync(1)).toBe(1);
    expect(requiredHackSync(2)).toBe(2);
    expect(requiredHackSync(3)).toBe(3);
    expect(requiredHackSync(9)).toBe(3);
    fc.assert(fc.property(fc.integer({ min: -5, max: 50 }), (n) => {
      const r = requiredHackSync(n);
      expect(r).toBeLessThanOrEqual(Math.max(0, n));
      expect(r).toBeLessThanOrEqual(3);
      expect(r).toBeGreaterThanOrEqual(0);
    }));
  });

  function countdown(freed: number): BigBangMachine {
    const m = new BigBangMachine(freed);
    for (let i = 0; i < BIGBANG.phase1Anchors; i++) m.destroyAnchor();
    return m;
  }

  it('three allies must hack inside one window; two are not enough', () => {
    const m = countdown(3);
    expect(m.hack('a')).toBe(false);
    expect(m.hack('b')).toBe(false);
    expect(m.snapshot().pausesDone).toBe(0);
    expect(m.hack('c')).toBe(true);
    expect(m.snapshot().pausesDone).toBe(1);
    expect(m.snapshot().paused).toBe(true);
  });

  it('the same ally hacking repeatedly does not count as several allies', () => {
    const m = countdown(2);
    for (let i = 0; i < 6; i++) expect(m.hack('a')).toBe(false);
    expect(m.snapshot().pausesDone).toBe(0);
  });

  it('hacks that fall outside the window expire', () => {
    const m = countdown(2);
    m.hack('a');
    m.tick(BIGBANG.hackWindowSeconds + 0.5);
    expect(m.hack('b')).toBe(false); // a's hack is stale
    expect(m.hack('a')).toBe(true); // a and b now fall within one window
  });

  it('a pause freezes the charge, which then resumes', () => {
    const m = countdown(1);
    m.tick(6);
    const before = m.snapshot().charge;
    expect(m.hack('a')).toBe(true);
    m.tick(BIGBANG.pauseSeconds - 0.5);
    expect(m.snapshot().charge).toBe(before);
    m.tick(2);
    expect(m.snapshot().charge).toBeGreaterThan(before);
  });

  it('with no squirrels freed, hacks do nothing and damage pauses the countdown instead', () => {
    const m = countdown(0);
    expect(m.syncRequired).toBe(0);
    expect(m.hack('a')).toBe(false);
    m.damage(BIGBANG.damagePerPause - 1);
    expect(m.snapshot().pausesDone).toBe(0);
    m.damage(1);
    expect(m.snapshot().pausesDone).toBe(1);
  });

  it('damage is ignored when allies are freed (the sync path is the intended one)', () => {
    const m = countdown(2);
    m.damage(1e6);
    expect(m.snapshot().pausesDone).toBe(0);
  });
});

describe('winnable with no allies (requirement R6)', () => {
  it('a player alone can destroy anchors, break the countdown with damage, free PAKO and win', () => {
    const m = new BigBangMachine(0);
    for (let i = 0; i < BIGBANG.phase1Anchors; i++) m.destroyAnchor();
    let guard = 0;
    let hits = 0;
    while (m.phase === 'COUNTDOWN' && guard++ < 10_000) {
      if (m.tick(0.1)) hits += 1; // a detonation hurts but never ends the run
      m.damage(40); // the player keeps shooting
    }
    expect(m.phase).toBe('COLLAPSE');
    expect(guard).toBeLessThan(10_000);
    expect(hits).toBeGreaterThanOrEqual(0);
    m.destroyFinalAnchor();
    expect(m.snapshot().pakoFreed).toBe(true);
    expect(m.anchorsRemaining).toBe(0);
    expect(m.absorbRelease()).toBe(true);
    expect(m.phase).toBe('DEFEATED');
  });

  it('a full charge detonates and resets partway, never past 1 and never into a lost state', () => {
    const m = new BigBangMachine(0);
    for (let i = 0; i < BIGBANG.phase1Anchors; i++) m.destroyAnchor();
    let detonated = false;
    for (let i = 0; i < 400; i++) if (m.tick(0.1)) detonated = true;
    expect(detonated).toBe(true);
    expect(m.snapshot().charge).toBeLessThanOrEqual(1);
    expect(m.phase).toBe('COUNTDOWN');
  });
});

describe('Stasis Bubble (requirement R5)', () => {
  it('cannot unlock while any anchor remains, however long interact is held', () => {
    const m = new BigBangMachine(0);
    const bubble = new StasisBubble(2, () => m.anchorsRemaining);
    bubble.open();
    bubble.openDone();
    for (let i = 0; i < 400; i++) bubble.tick(true, 0.1);
    expect(bubble.snapshot().progress).toBe(0);
    expect(bubble.snapshot().state).toBe('ACTIVE');
    // phase-1 anchors gone is still not enough: the final anchor remains
    for (let i = 0; i < BIGBANG.phase1Anchors; i++) m.destroyAnchor();
    for (let i = 0; i < 400; i++) bubble.tick(true, 0.1);
    expect(bubble.snapshot().state).not.toBe('FREED');
    expect(bubble.unlockable).toBe(false);
  });

  it('thaws in the hold time once every anchor is gone, and FREED is absorbing', () => {
    const m = new BigBangMachine(0);
    const bubble = new StasisBubble(2, () => m.anchorsRemaining);
    bubble.open();
    bubble.openDone();
    for (let i = 0; i < BIGBANG.phase1Anchors; i++) m.destroyAnchor();
    m.damage(BIGBANG.damagePerPause * BIGBANG.pausesNeeded);
    m.destroyFinalAnchor();
    expect(bubble.unlockable).toBe(true);
    for (let i = 0; i < 30; i++) bubble.tick(true, 0.1);
    expect(bubble.snapshot().state).toBe('FREED');
    for (let i = 0; i < 30; i++) bubble.tick(false, 0.1);
    expect(bubble.snapshot().state).toBe('FREED');
  });

  it('progress never decreases while held and unlockable', () => {
    fc.assert(fc.property(fc.array(fc.double({ min: 0.01, max: 0.5 }), { minLength: 1, maxLength: 40 }), (dts) => {
      const bubble = new StasisBubble(3, () => 0);
      bubble.open();
      bubble.openDone();
      let last = 0;
      for (const dt of dts) {
        bubble.tick(true, dt);
        const p = bubble.snapshot().progress;
        expect(p).toBeGreaterThanOrEqual(last);
        expect(p).toBeLessThanOrEqual(1);
        last = p;
      }
    }));
  });
});
