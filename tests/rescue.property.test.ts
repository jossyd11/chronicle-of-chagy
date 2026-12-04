import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { RescueMachine, TOTAL_NODES, type RescueState } from '../src/core/rescue/rescueMachine';

type Event = 'enter' | 'introDone' | 'nodeDestroyed' | 'waveCleared' | 'cageOpenDone';
const EVENTS: Event[] = ['enter', 'introDone', 'nodeDestroyed', 'waveCleared', 'cageOpenDone'];

function apply(m: RescueMachine, e: Event): void {
  if (e === 'enter') m.enterChamber();
  else if (e === 'introDone') m.introDone();
  else if (e === 'nodeDestroyed') m.nodeDestroyed();
  else if (e === 'waveCleared') m.waveCleared();
  else m.cageOpenDone();
}

const STATE_ORDER: Record<RescueState, number> = {
  LOCKED: 0,
  INTRO: 1,
  NODES_ACTIVE: 2,
  FINAL_NODE: 3,
  CAGE_OPENING: 4,
  FREED: 5,
};

describe('RescueMachine', () => {
  it('nodesRemaining never goes negative and never increases, for any sequence of events', () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom(...EVENTS), { maxLength: 200 }), (events) => {
        const m = new RescueMachine();
        let prevRemaining = TOTAL_NODES;
        for (const e of events) {
          apply(m, e);
          const { nodesRemaining } = m.snapshot();
          expect(nodesRemaining).toBeGreaterThanOrEqual(0);
          expect(nodesRemaining).toBeLessThanOrEqual(prevRemaining);
          prevRemaining = nodesRemaining;
        }
      }),
    );
  });

  it('state never moves backwards, for any sequence of events', () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom(...EVENTS), { maxLength: 200 }), (events) => {
        const m = new RescueMachine();
        let prevOrder = STATE_ORDER.LOCKED;
        for (const e of events) {
          apply(m, e);
          const order = STATE_ORDER[m.snapshot().state];
          expect(order).toBeGreaterThanOrEqual(prevOrder);
          prevOrder = order;
        }
      }),
    );
  });

  it('FREED is absorbing: once reached, no event changes the state again', () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom(...EVENTS), { maxLength: 100 }), (tail) => {
        const m = new RescueMachine();
        m.enterChamber();
        m.introDone();
        for (let i = 0; i < TOTAL_NODES; i++) m.nodeDestroyed();
        m.cageOpenDone();
        expect(m.snapshot().state).toBe('FREED');
        for (const e of tail) {
          apply(m, e);
          const snap = m.snapshot();
          expect(snap.state).toBe('FREED');
          expect(snap.nodesRemaining).toBe(0);
        }
      }),
    );
  });

  it('reaches FREED after exactly TOTAL_NODES destroy events following the normal flow', () => {
    const m = new RescueMachine();
    m.enterChamber();
    expect(m.snapshot().state).toBe('INTRO');
    m.introDone();
    expect(m.snapshot().state).toBe('NODES_ACTIVE');
    m.nodeDestroyed();
    expect(m.snapshot().nodesRemaining).toBe(2);
    expect(m.snapshot().state).toBe('NODES_ACTIVE');
    m.nodeDestroyed();
    expect(m.snapshot().nodesRemaining).toBe(1);
    expect(m.snapshot().state).toBe('FINAL_NODE');
    m.nodeDestroyed();
    expect(m.snapshot().nodesRemaining).toBe(0);
    expect(m.snapshot().state).toBe('CAGE_OPENING');
    m.cageOpenDone();
    expect(m.snapshot().state).toBe('FREED');
  });

  it('extra nodeDestroyed calls beyond TOTAL_NODES are ignored', () => {
    const m = new RescueMachine();
    m.enterChamber();
    m.introDone();
    for (let i = 0; i < TOTAL_NODES + 10; i++) m.nodeDestroyed();
    expect(m.snapshot().nodesRemaining).toBe(0);
    expect(m.snapshot().state).toBe('CAGE_OPENING');
  });

  it('nodeDestroyed before the rescue is active has no effect', () => {
    const m = new RescueMachine();
    m.nodeDestroyed();
    expect(m.snapshot()).toEqual({ state: 'LOCKED', nodesRemaining: TOTAL_NODES, waveIndex: 0 });
  });
});
