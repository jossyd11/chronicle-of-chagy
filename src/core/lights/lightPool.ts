/**
 * The light pool: effects ask for a dynamic light each frame, the pool hands out at most `cap`
 * of them (high 4, medium 2, low 0, see `QUALITY_TIERS`). Which requests win is decided by
 * priority first and brightness second, with a small bonus for a light that already holds a
 * slot so two similar lights do not trade places frame after frame. A slot ramps its gain up
 * and down instead of snapping, so lights never pop.
 *
 * Pure TypeScript: the render side (`render/lightPoolRender.ts`) owns the actual Three.js lights.
 */
export interface LightRequest {
  /** Stable name of whoever asks, e.g. `lamp` or `muzzle`. */
  id: string;
  /** Higher wins. A muzzle flash outranks a steady lamp. */
  priority: number;
  /** Intensity the requester wants, in the units of a Three.js point light. Zero is not a request. */
  intensity: number;
  x: number;
  y: number;
  z: number;
  /** Linear RGB. */
  r: number;
  g: number;
  b: number;
  distance: number;
  decay: number;
}

export interface LightSlot extends LightRequest {
  /** 0..1 ramp; the light is `intensity * gain`. */
  gain: number;
  /** True while this slot holds a request this frame. */
  held: boolean;
}

/** Seconds for a light to fade fully in or out. */
export const LIGHT_FADE = 0.12;
const KEEP_BONUS = 1.15;

const emptySlot = (): LightSlot => ({ id: '', priority: 0, intensity: 0, x: 0, y: 0, z: 0, r: 1, g: 1, b: 1, distance: 1, decay: 1, gain: 0, held: false });

export class LightPool {
  private slots: LightSlot[] = [];
  private pending: LightRequest[] = [];

  constructor(cap: number) {
    this.setCap(cap);
  }

  get cap(): number {
    return this.slots.length;
  }

  setCap(cap: number): void {
    const n = Math.max(0, Math.floor(Number.isFinite(cap) ? cap : 0));
    while (this.slots.length < n) this.slots.push(emptySlot());
    this.slots.length = n;
  }

  /** Ask for a light this frame. Later requests with the same id replace earlier ones. */
  request(r: LightRequest): void {
    if (!(r.intensity > 0)) return;
    const i = this.pending.findIndex((p) => p.id === r.id);
    if (i >= 0) this.pending[i] = r;
    else this.pending.push(r);
  }

  /** Assign this frame's requests to slots and advance the fades. Returns the slots (length `cap`). */
  resolve(dt: number): readonly LightSlot[] {
    const holders = new Map(this.slots.map((s, i) => [s.held ? s.id : '', i] as const));
    const score = (r: LightRequest): number => r.priority * 1000 + r.intensity * (holders.has(r.id) ? KEEP_BONUS : 1);
    const winners = this.pending.slice().sort((a, b) => score(b) - score(a)).slice(0, this.slots.length);
    const step = Math.max(0, dt) / LIGHT_FADE;

    // slots whose owner still wins keep their place and take the fresh values
    const placed = new Set<string>();
    for (const s of this.slots) {
      const w = s.held ? winners.find((x) => x.id === s.id) : undefined;
      if (w) { Object.assign(s, w); s.held = true; s.gain = Math.min(1, s.gain + step); placed.add(w.id); }
      else { s.held = false; s.gain = Math.max(0, s.gain - step); }
    }
    // new winners take the dimmest free slot
    for (const w of winners) {
      if (placed.has(w.id)) continue;
      let best = -1;
      for (let i = 0; i < this.slots.length; i++) if (!this.slots[i].held && (best < 0 || this.slots[i].gain < this.slots[best].gain)) best = i;
      if (best < 0) break;
      const s = this.slots[best];
      Object.assign(s, w);
      s.held = true;
      s.gain = Math.min(1, step);
      placed.add(w.id);
    }
    this.pending.length = 0;
    return this.slots;
  }
}
