/**
 * The Cage Chamber rescue: a small, deterministic state machine. CHAGY destroys three power
 * nodes while the Hedonistic Squirrel hacks from inside the cage; a mini-boss guards the last
 * node. See docs/blueprint-squirrel-arc.md Section 5.1.
 *
 * Pure logic, no three.js. The render/game layer feeds in events (enter chamber, node
 * destroyed, intro/opening animation finished) and reads the resulting snapshot each frame.
 */

export type RescueState = 'LOCKED' | 'INTRO' | 'NODES_ACTIVE' | 'FINAL_NODE' | 'CAGE_OPENING' | 'FREED';

export const TOTAL_NODES = 3;

export interface RescueSnapshot {
  state: RescueState;
  nodesRemaining: number;
  waveIndex: number;
}

/**
 * `FREED` is absorbing: once reached, no event changes the state again. `nodesRemaining`
 * only ever decreases and never goes below zero, regardless of how many destroy events land
 * or in what state they arrive.
 */
export class RescueMachine {
  private state: RescueState = 'LOCKED';
  private nodesRemaining = TOTAL_NODES;
  private waveIndex = 0;

  snapshot(): RescueSnapshot {
    return { state: this.state, nodesRemaining: this.nodesRemaining, waveIndex: this.waveIndex };
  }

  /** The player has entered the Cage Chamber for the first time. No-op once past LOCKED. */
  enterChamber(): void {
    if (this.state === 'LOCKED') this.state = 'INTRO';
  }

  /** The intro cutscene (or its locked-camera fallback) has finished or been skipped. */
  introDone(): void {
    if (this.state === 'INTRO') this.state = 'NODES_ACTIVE';
  }

  /** A spawn wave completed; used only to drive the wave counter the render layer displays. */
  waveCleared(): void {
    if (this.state === 'NODES_ACTIVE' || this.state === 'FINAL_NODE') this.waveIndex += 1;
  }

  /**
   * A power node was destroyed. Safe to call more times than there are nodes (extra calls are
   * ignored) and safe to call from any state (ignored once the cage is opening or freed).
   */
  nodeDestroyed(): void {
    if (this.state !== 'NODES_ACTIVE' && this.state !== 'FINAL_NODE') return;
    if (this.nodesRemaining <= 0) return;
    this.nodesRemaining -= 1;
    if (this.nodesRemaining <= 0) this.state = 'CAGE_OPENING';
    else if (this.nodesRemaining === 1) this.state = 'FINAL_NODE';
  }

  /** The cage-opening animation has finished; the Squirrel becomes a companion. */
  cageOpenDone(): void {
    if (this.state === 'CAGE_OPENING') this.state = 'FREED';
  }
}
