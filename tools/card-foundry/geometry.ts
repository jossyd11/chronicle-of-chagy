/**
 * Card geometry, in print pixels at 600 dpi. Everything that lays out, measures or checks a card
 * reads these numbers, so the layout and the proof checks cannot drift apart.
 * Trim 2.5 x 3.5 in (63.5 x 88.9 mm). Bleed 75 px (3.175 mm = 1/8 in, at least the 3 mm the blueprint asks for). With 75 px the face is 1650 x 2250 px = 198 x 270 pt exactly, so the PDF page size needs no rounding.
 */
export const DPI = 600;
export const TRIM_W = 1500;
export const TRIM_H = 2100;
export const BLEED = 75;
export const FULL_W = TRIM_W + BLEED * 2; // 1650
export const FULL_H = TRIM_H + BLEED * 2; // 2250
/** Safe area: all text and key art stay this far inside the trim edge (3 mm). */
export const SAFE = 71;
/** One frame width on every side of every face, so centering reads the same on all cards. */
export const BORDER = 64;
/** Standard trading-card corner radius, about 3 mm, cut by the printer's die. */
export const CORNER_R = 71;

export const MM_PER_PX = 25.4 / DPI;
export const pxToMm = (px: number): number => px * MM_PER_PX;
export const pxToPt = (px: number): number => (px * 72) / DPI;

/** Art window on the front, in trim coordinates. */
export const ART = { x: 100, y: 280, w: 1300, h: 1410 } as const;
/** Text must sit inside this rectangle (trim coordinates). */
export const SAFE_RECT = { x: SAFE, y: SAFE, w: TRIM_W - SAFE * 2, h: TRIM_H - SAFE * 2 } as const;

/** Capture size the studio renders at (blueprint section 4). */
export const ART_PX = { w: 3000, h: 4200 } as const;
/** Minimum effective resolution of the art on the printed card. */
export const MIN_ART_DPI = 600;
/** Border widths may differ from the target by at most this many pixels (0.1 mm = 2.4 px). */
export const CENTERING_TOLERANCE_PX = 2;
