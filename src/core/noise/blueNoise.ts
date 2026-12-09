import { Rng } from '../rng';

/**
 * Blue noise by void-and-cluster (Ulichney 1993): a size x size tile of ranks 0..size*size-1 in
 * which neighbouring values are never close, so thresholding or dithering with it hides banding
 * without visible clumps. The tile wraps (toroidal), so it tiles across the screen.
 * Deterministic for a seed. `scripts/gen-blue-noise.mjs` bakes the shipped tile from this.
 */
export function generateBlueNoise(size = 64, seed = 1, sigma = 1.5): Uint16Array {
  const n = size * size;
  const rad = Math.ceil(sigma * 3);
  const kernel: { dx: number; dy: number; w: number }[] = [];
  for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) kernel.push({ dx, dy, w: Math.exp(-(dx * dx + dy * dy) / (2 * sigma * sigma)) });
  const energy = new Float64Array(n);
  const set = new Uint8Array(n);
  const splat = (i: number, sign: number): void => {
    const x = i % size;
    const y = (i / size) | 0;
    for (const k of kernel) energy[(((y + k.dy + size) % size) * size) + ((x + k.dx + size) % size)] += sign * k.w;
  };
  const add = (i: number): void => { set[i] = 1; splat(i, 1); };
  const remove = (i: number): void => { set[i] = 0; splat(i, -1); };
  /** The set cell with the most energy around it (tightest cluster) or the empty cell with the least (largest void). */
  const tightest = (): number => { let b = -1; let e = -Infinity; for (let i = 0; i < n; i++) if (set[i] && energy[i] > e) { e = energy[i]; b = i; } return b; };
  const largestVoid = (): number => { let b = -1; let e = Infinity; for (let i = 0; i < n; i++) if (!set[i] && energy[i] < e) { e = energy[i]; b = i; } return b; };

  // initial pattern: about a tenth of the cells, then relax until no move improves it
  const rng = new Rng(seed);
  const ones = Math.max(1, Math.floor(n / 10));
  let placed = 0;
  while (placed < ones) { const i = Math.floor(rng.next() * n) % n; if (!set[i]) { add(i); placed++; } }
  for (let guard = 0; guard < n * 4; guard++) {
    const c = tightest();
    remove(c);
    const v = largestVoid();
    add(c);
    if (v === c) break;
    remove(c);
    add(v);
  }

  const rank = new Uint16Array(n);
  // phase 1: strip the pattern one by one, the tightest cluster first, ranking downward
  const work = { set: set.slice(), energy: energy.slice() };
  for (let r = ones - 1; r >= 0; r--) { const c = tightest(); remove(c); rank[c] = r; }
  set.set(work.set); energy.set(work.energy);
  // phases 2 and 3: keep filling the largest void until the tile is full
  for (let r = ones; r < n; r++) { const v = largestVoid(); add(v); rank[v] = r; }
  return rank;
}

/** Ranks scaled to 0..255 bytes, for a texture. */
export function blueNoiseBytes(size = 64, seed = 1): Uint8Array {
  const rank = generateBlueNoise(size, seed);
  const n = size * size;
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.min(255, Math.floor(((rank[i] + 0.5) / n) * 256));
  return out;
}
