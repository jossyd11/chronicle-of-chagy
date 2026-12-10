/**
 * The crack sequence on the page: hold to charge, cracks while the roll is pending, a 120 ms freeze,
 * the shatter, the reveal. The state lives in `core/market/crackSequence.ts`; this file only maps it
 * to the DOM, the bubble sounds and the haptics. All motion is CSS (`crack.css`), so
 * `prefers-reduced-motion` swaps shakes and flashes for fades there.
 */
import type { BubbleAudio } from '../audio/bubbleAudio';
import { REVEAL, START, chargeLevel, crackCount, step, ticksBetween, type Sequence, type SequenceEvent } from '../core/market/crackSequence';
import { MEMORIES } from '../core/market/memories';
import { RARITIES } from '../core/market/rules';

/** What a finished roll tells the page. `memory` is an index into `MEMORIES`. */
export interface Outcome {
  memory: number;
  practice: boolean;
  note: string;
}

export interface Trigger {
  el: HTMLElement;
  /** Starts the roll and resolves only when the Memory exists (on chain, or rolled locally for a practice). */
  fire: () => Promise<Outcome>;
}

export interface CrackOptions {
  stage: HTMLElement;
  bubble: HTMLButtonElement;
  reveal: HTMLElement;
  status: HTMLElement;
  audio: BubbleAudio;
  triggers: Trigger[];
  /** True while a tap should fire at once instead of a hold (the first visit). */
  tap: () => boolean;
  /** Fill `reveal` for this outcome. Runs when the reveal starts, never before. */
  onReveal: (outcome: Outcome) => void;
  onError: (error: unknown) => void;
}

const SIZE = { w: 110, h: 140 };
const SHARDS = 12;
const CRACKS = [
  'M55 14L48 44L60 62L50 88',
  'M16 38L40 56L36 80L20 100',
  'M96 46L74 66L82 92L98 116',
  'M55 70L72 98L62 120L68 138',
  'M28 124L46 106L40 86',
];

const svg = (tag: string): SVGElement => document.createElementNS('http://www.w3.org/2000/svg', tag);

/** A wedge of the bubble's rectangle between two angles (degrees clockwise from the top). */
function wedge(a: number, b: number): string {
  const hw = SIZE.w / 2;
  const hh = SIZE.h / 2;
  const edge = (deg: number): [number, number] => {
    const r = (deg * Math.PI) / 180;
    const dx = Math.sin(r);
    const dy = -Math.cos(r);
    const t = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
    return [hw + dx * t, hh + dy * t];
  };
  const corner = (Math.atan2(hw, hh) * 180) / Math.PI;
  const corners = [corner, 180 - corner, 180 + corner, 360 - corner].filter((c) => c > a && c < b);
  const pts = [[hw, hh], edge(a), ...corners.map(edge), edge(b)] as [number, number][];
  return `polygon(${pts.map(([x, y]) => `${((x / SIZE.w) * 100).toFixed(1)}% ${((y / SIZE.h) * 100).toFixed(1)}%`).join(',')})`;
}

/** Builds the bubble's parts: the body, the cracks on its surface and the shards it breaks into. */
function buildBubble(bubble: HTMLElement): SVGElement[] {
  const body = document.createElement('span');
  body.className = 'bubble-body';
  const cracks = svg('svg');
  cracks.setAttribute('viewBox', `0 0 ${SIZE.w} ${SIZE.h}`);
  cracks.setAttribute('class', 'cracks');
  cracks.setAttribute('aria-hidden', 'true');
  const paths = CRACKS.map((d) => {
    const p = svg('path');
    p.setAttribute('d', d);
    p.setAttribute('pathLength', '100');
    cracks.append(p);
    return p;
  });
  const shards = document.createElement('span');
  shards.className = 'shards';
  shards.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < SHARDS; i++) {
    const a = (360 / SHARDS) * i;
    const mid = ((a + 180 / SHARDS) * Math.PI) / 180;
    // the shard clips a wedge of the rectangle; the copy of the body inside keeps the bubble's silhouette
    const shard = document.createElement('span');
    shard.className = 'shard';
    shard.append(body.cloneNode());
    shard.style.clipPath = wedge(a, a + 360 / SHARDS);
    shard.style.setProperty('--dx', (Math.sin(mid) * (70 + (i % 3) * 18)).toFixed(0));
    shard.style.setProperty('--dy', (-Math.cos(mid) * (70 + (i % 3) * 18)).toFixed(0));
    shard.style.setProperty('--rot', `${(i % 2 ? 1 : -1) * (40 + i * 9)}deg`);
    shards.append(shard);
  }
  bubble.replaceChildren(body, cracks, shards);
  return paths;
}

export function createCrack(o: CrackOptions): { setStatus(text: string): void } {
  const paths = buildBubble(o.bubble);
  let seq: Sequence = START;
  let last = 0;
  let raf = 0;
  let fire: Trigger['fire'] | null = null;
  let outcome: Outcome | null = null;
  let token = 0;
  // haptics are a bonus: a missing or failing vibrate must never stop the sequence
  const vibrate = (pattern: number | readonly number[]): void => {
    try {
      navigator.vibrate?.(typeof pattern === 'number' ? pattern : [...pattern]);
    } catch {
      // ignore
    }
  };

  const render = (): void => {
    o.bubble.dataset.phase = seq.phase;
    o.stage.dataset.phase = seq.phase;
    o.bubble.style.setProperty('--charge', chargeLevel(seq).toFixed(3));
    const n = crackCount(seq);
    paths.forEach((p, i) => p.classList.toggle('on', i < n));
    const busy = seq.phase === 'pending' || seq.phase === 'freeze' || seq.phase === 'shatter';
    for (const t of o.triggers) (t.el as HTMLButtonElement).disabled = busy;
  };

  const hideReveal = (): void => {
    o.reveal.hidden = true;
    o.stage.className = 'stage';
  };

  const showReveal = (): void => {
    if (!outcome) return;
    const rarity = MEMORIES[outcome.memory].rarity;
    const profile = REVEAL[rarity];
    o.stage.className = `stage ${RARITIES[rarity].slug}${profile.rays ? ' rays' : ''}`;
    o.stage.style.setProperty('--light', String(profile.light));
    o.onReveal(outcome);
    o.reveal.hidden = false;
    o.audio.reveal(rarity);
    vibrate(profile.haptic);
  };

  const startRoll = (): void => {
    const run = fire;
    const mine = ++token;
    outcome = null;
    if (!run) return dispatch({ type: 'fail' });
    run()
      .then((out) => {
        if (mine !== token) return;
        outcome = out;
        dispatch({ type: 'result', result: { memory: out.memory, practice: out.practice } });
      })
      .catch((e: unknown) => {
        if (mine !== token) return;
        dispatch({ type: 'fail' });
        o.onError(e);
      });
  };

  const effects = (prev: Sequence, next: Sequence): void => {
    if (prev.phase !== next.phase) {
      if (next.phase === 'charging' || next.phase === 'pending') {
        o.audio.unlock();
        hideReveal();
      }
      if (next.phase === 'charging') {
        o.audio.charge(0);
        vibrate(8);
      } else if (next.phase === 'pending') {
        o.audio.crack(1);
        vibrate(30);
        startRoll();
      } else if (next.phase === 'freeze') {
        o.status.textContent = '';
        o.audio.freeze();
      } else if (next.phase === 'shatter') {
        o.audio.shatter();
        vibrate([15, 30, 15]);
      } else if (next.phase === 'reveal') {
        showReveal();
      } else if (next.phase === 'idle') {
        o.status.textContent = '';
      }
      return;
    }
    if (next.phase === 'charging') {
      for (let i = ticksBetween(prev.heldMs, next.heldMs); i > 0; i--) {
        o.audio.charge(chargeLevel(next));
        vibrate(8);
      }
    } else if (next.phase === 'pending' && crackCount(next) > crackCount(prev)) {
      o.audio.crack(crackCount(next));
      vibrate(10);
    }
  };

  function dispatch(e: SequenceEvent): void {
    const prev = seq;
    seq = step(prev, e);
    effects(prev, seq);
    render();
    if (!raf && seq.phase !== 'idle' && seq.phase !== 'reveal') raf = requestAnimationFrame(frame);
  }

  function frame(now: number): void {
    const dt = last ? Math.min(now - last, 250) : 16;
    last = now;
    raf = 0;
    dispatch({ type: 'tick', dt });
    if (seq.phase === 'idle' || seq.phase === 'reveal') last = 0;
  }

  const press = (t: Trigger): void => {
    fire = t.fire;
    last = 0;
    dispatch({ type: 'press', instant: o.tap() });
  };
  const release = (): void => dispatch({ type: 'release' });

  for (const t of o.triggers) {
    const el = t.el;
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      el.setPointerCapture?.(e.pointerId);
      press(t);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(type, release);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('keydown', (e) => {
      if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
        e.preventDefault();
        press(t);
      }
    });
    el.addEventListener('keyup', (e) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        release();
      }
    });
    el.addEventListener('blur', release);
  }
  render();
  return { setStatus: (text) => void (o.status.textContent = text) };
}
