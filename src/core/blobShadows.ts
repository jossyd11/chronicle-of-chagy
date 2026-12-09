/**
 * Which soft shadow decals to draw under characters and props. Pure planning: positions in,
 * a short ordered list out. The renderer (`render/blobShadows.ts`) turns the list into one
 * instanced draw call. Cosmetic only: nothing here reads or changes combat state.
 */
export type BlobStyle = 'off' | 'contact' | 'blob';

export interface BlobSource {
  x: number;
  z: number;
  /** Footprint radius of the thing casting, in metres. */
  radius: number;
  /** Height of its underside above the ground (a hovering drone): higher means a fainter, wider shadow. */
  hover?: number;
  /** Extra strength for things that matter more (the player). 1 by default. */
  weight?: number;
}

export interface Blob {
  x: number;
  z: number;
  /** Decal radius in metres. */
  radius: number;
  /** 0..1 darkness at the centre. */
  strength: number;
}

/** `contact` sits under things that also cast a real shadow; `blob` is the only shadow there is. */
export const BLOB_STYLE = {
  contact: { radiusScale: 1.0, strength: 0.4, max: 24 },
  blob: { radiusScale: 1.45, strength: 0.55, max: 40 },
} as const;

/** The nearest `max` sources within `range` of (cx, cz), as decals. */
export function planBlobs(sources: readonly BlobSource[], cx: number, cz: number, range: number, style: BlobStyle): Blob[] {
  if (style === 'off') return [];
  const st = BLOB_STYLE[style];
  const near: { s: BlobSource; d2: number }[] = [];
  const r2 = range * range;
  for (const s of sources) {
    if (!Number.isFinite(s.x) || !Number.isFinite(s.z) || !(s.radius > 0)) continue;
    const d2 = (s.x - cx) * (s.x - cx) + (s.z - cz) * (s.z - cz);
    if (d2 <= r2) near.push({ s, d2 });
  }
  near.sort((a, b) => a.d2 - b.d2);
  const out: Blob[] = [];
  for (const { s, d2 } of near.slice(0, st.max)) {
    const lift = Math.max(0, s.hover ?? 0);
    const fall = 1 / (1 + lift * 0.9);
    // fade toward the edge of the range so a decal never pops in
    const edge = 1 - Math.min(1, Math.max(0, (Math.sqrt(d2) - range * 0.75) / (range * 0.25)));
    out.push({
      x: s.x,
      z: s.z,
      radius: s.radius * st.radiusScale * (1 + lift * 0.25),
      strength: Math.min(1, st.strength * fall * (s.weight ?? 1) * edge),
    });
  }
  return out;
}
