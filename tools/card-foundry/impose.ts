/**
 * Print imposition: where each card goes on a press sheet, where the crop and registration marks
 * go, and the rules a template must meet. Pure maths in millimetres, no browser, so every rule is
 * tested. The sheet's top-left corner is the origin; y grows downward (as in the PDF page).
 *
 * The faces are fixed (trim 63.5 x 88.9 mm, bleed 3.175 mm, see geometry.ts). A template can move,
 * space and mark them, but it cannot change the bleed: a printer that needs more bleed means the
 * faces have to be rendered again, and `validateTemplate` says so.
 */
import { BLEED, MM_PER_PX, TRIM_H, TRIM_W } from './geometry';

export interface PrintTemplate {
  name: string;
  /** True only once the printer has confirmed the files made from this template. */
  approved: boolean;
  notes?: string;
  sheet: { widthMm: number; heightMm: number };
  cols: number;
  rows: number;
  trim: { widthMm: number; heightMm: number };
  bleedMm: number;
  /** Gap between neighbouring bleed boxes. */
  gutterMm: number;
  /** Top-left of the first bleed box. Omitted: the grid is centred on the sheet. */
  originMm?: { x: number; y: number };
  marks: { lengthMm: number; offsetMm: number; weightPt: number; registration: boolean };
  /** How the back sheet is flipped so fronts and backs line up when the sheet is turned over. */
  backMirror: 'horizontal' | 'vertical' | 'none';
}

export const TRIM_MM = { w: TRIM_W * MM_PER_PX, h: TRIM_H * MM_PER_PX };
export const BLEED_MM = BLEED * MM_PER_PX;
const near = (a: number, b: number, tol = 0.01): boolean => Math.abs(a - b) <= tol;

/** Space kept clear of marks and slug text around the sheet's edge (gripper and trimming margin). */
export const EDGE_CLEAR_MM = 3;
/** Registration targets sit this far in from each corner; the grid must stay clear of them. */
export const TARGET_INSET_MM = 10;
export const TARGET_RADIUS_MM = 3;

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export function validateTemplate(input: unknown): { template: PrintTemplate | null; errors: string[] } {
  const errors: string[] = [];
  const t = input as Partial<PrintTemplate> | null;
  if (!t || typeof t !== 'object') return { template: null, errors: ['template must be an object'] };
  if (typeof t.name !== 'string' || !t.name) errors.push('name missing');
  if (typeof t.approved !== 'boolean') errors.push('approved must be true or false');
  if (!isNum(t.sheet?.widthMm) || !isNum(t.sheet?.heightMm) || t.sheet.widthMm <= 0 || t.sheet.heightMm <= 0) errors.push('sheet needs widthMm and heightMm');
  if (!Number.isInteger(t.cols) || !Number.isInteger(t.rows) || (t.cols ?? 0) < 1 || (t.rows ?? 0) < 1) errors.push('cols and rows must be whole numbers of at least 1');
  if (!isNum(t.trim?.widthMm) || !isNum(t.trim?.heightMm)) errors.push('trim needs widthMm and heightMm');
  else if (!near(t.trim.widthMm, TRIM_MM.w) || !near(t.trim.heightMm, TRIM_MM.h)) errors.push(`trim must be ${TRIM_MM.w.toFixed(1)} x ${TRIM_MM.h.toFixed(1)} mm: the faces are built to that size`);
  if (!isNum(t.bleedMm)) errors.push('bleedMm missing');
  else if (!near(t.bleedMm, BLEED_MM)) errors.push(`bleedMm is ${t.bleedMm} but the faces carry ${BLEED_MM.toFixed(3)} mm of bleed; a different bleed needs the faces rendered again`);
  if (!isNum(t.gutterMm) || t.gutterMm < 0) errors.push('gutterMm must be 0 or more');
  if (t.originMm !== undefined && (!isNum(t.originMm.x) || !isNum(t.originMm.y))) errors.push('originMm needs x and y');
  const m = t.marks;
  if (!m || !isNum(m.lengthMm) || !isNum(m.offsetMm) || !isNum(m.weightPt) || m.lengthMm <= 0 || m.offsetMm < 0 || m.weightPt <= 0 || typeof m.registration !== 'boolean') errors.push('marks needs lengthMm, offsetMm, weightPt and registration');
  if (!['horizontal', 'vertical', 'none'].includes(t.backMirror as string)) errors.push('backMirror must be horizontal, vertical or none');
  if (errors.length) return { template: null, errors };
  const tpl = t as PrintTemplate;
  errors.push(...fitErrors(tpl));
  return { template: errors.length ? null : tpl, errors };
}

/** Where the grid starts (top-left of the first bleed box). */
export function gridOrigin(t: PrintTemplate): { x: number; y: number } {
  if (t.originMm) return t.originMm;
  const { w, h } = gridSize(t);
  return { x: (t.sheet.widthMm - w) / 2, y: (t.sheet.heightMm - h) / 2 };
}

export function boxSize(t: PrintTemplate): { w: number; h: number } {
  return { w: t.trim.widthMm + 2 * t.bleedMm, h: t.trim.heightMm + 2 * t.bleedMm };
}

export function gridSize(t: PrintTemplate): { w: number; h: number } {
  const b = boxSize(t);
  return { w: t.cols * b.w + (t.cols - 1) * t.gutterMm, h: t.rows * b.h + (t.rows - 1) * t.gutterMm };
}

/** Errors in how the grid, the marks and the targets sit on the sheet. */
export function fitErrors(t: PrintTemplate): string[] {
  const errs: string[] = [];
  const o = gridOrigin(t);
  const g = gridSize(t);
  const left = o.x, top = o.y, right = t.sheet.widthMm - (o.x + g.w), bottom = t.sheet.heightMm - (o.y + g.h);
  if (left < 0 || top < 0 || right < 0 || bottom < 0) return [`the ${t.cols} x ${t.rows} grid (${g.w.toFixed(1)} x ${g.h.toFixed(1)} mm) does not fit on the ${t.sheet.widthMm} x ${t.sheet.heightMm} mm sheet`];
  const need = t.marks.offsetMm + t.marks.lengthMm + EDGE_CLEAR_MM;
  for (const [side, room] of [['left', left], ['right', right], ['top', top], ['bottom', bottom]] as const) {
    if (room < need) errs.push(`the ${side} margin is ${room.toFixed(1)} mm; the crop marks need ${need.toFixed(1)} mm (offset + length + ${EDGE_CLEAR_MM} mm clear)`);
  }
  if (t.marks.registration) {
    const reach = TARGET_INSET_MM + TARGET_RADIUS_MM;
    // a target sits in a corner of the sheet; the grid must not reach into that corner square
    const cx = Math.min(left, right), cy = Math.min(top, bottom);
    if (cx < reach + 1 && cy < reach + 1) errs.push('the registration targets would overlap the grid; make the margins larger or turn registration off');
  }
  if (t.cols * boxSize(t).w > t.sheet.widthMm + 1e-6 || t.rows * boxSize(t).h > t.sheet.heightMm + 1e-6) errs.push('more cards than the sheet can hold');
  return errs;
}

export interface Slot { col: number; row: number; x: number; y: number; w: number; h: number }

/** Every card position on a sheet, row by row from the top-left. x and y are the bleed box's top-left. */
export function slots(t: PrintTemplate): Slot[] {
  const o = gridOrigin(t);
  const b = boxSize(t);
  const out: Slot[] = [];
  for (let row = 0; row < t.rows; row++) for (let col = 0; col < t.cols; col++) out.push({ col, row, x: o.x + col * (b.w + t.gutterMm), y: o.y + row * (b.h + t.gutterMm), w: b.w, h: b.h });
  return out;
}

export interface Placement { cardId: string; copy: number; slot: Slot }
export interface Sheet { index: number; face: 'front' | 'back'; placements: Placement[] }

/**
 * Fills sheets in order: every card once, then the next copy. A partly full last sheet leaves its
 * remaining slots empty. Backs are the same positions, mirrored as the template says, so the sheet
 * can be turned over and line up. All backs are identical, so only the positions matter.
 */
export function planSheets(cardIds: readonly string[], copies: number, t: PrintTemplate): { front: Sheet[]; back: Sheet[] } {
  const all = slots(t);
  const queue: { cardId: string; copy: number }[] = [];
  for (let c = 1; c <= copies; c++) for (const id of cardIds) queue.push({ cardId: id, copy: c });
  const front: Sheet[] = [];
  const back: Sheet[] = [];
  for (let i = 0; i < queue.length; i += all.length) {
    const part = queue.slice(i, i + all.length);
    const index = front.length + 1;
    front.push({ index, face: 'front', placements: part.map((q, k) => ({ ...q, slot: all[k] })) });
    back.push({ index, face: 'back', placements: part.map((q, k) => ({ ...q, slot: mirror(all[k], t) })) });
  }
  return { front, back };
}

function mirror(s: Slot, t: PrintTemplate): Slot {
  if (t.backMirror === 'none') return s;
  const all = slots(t);
  const col = t.backMirror === 'horizontal' ? t.cols - 1 - s.col : s.col;
  const row = t.backMirror === 'vertical' ? t.rows - 1 - s.row : s.row;
  return all[row * t.cols + col];
}

export interface Line { x1: number; y1: number; x2: number; y2: number }

/**
 * Crop marks: for every column, a short vertical line at each trim edge in the top and bottom
 * margins, and for every row a short horizontal line at each trim edge in the left and right
 * margins. They never enter the grid, so they never print over a card's bleed.
 */
export function cropMarks(t: PrintTemplate): Line[] {
  const o = gridOrigin(t);
  const g = gridSize(t);
  const { offsetMm: off, lengthMm: len } = t.marks;
  const lines: Line[] = [];
  for (const s of slots(t).filter((x) => x.row === 0)) {
    for (const x of [s.x + t.bleedMm, s.x + s.w - t.bleedMm]) {
      lines.push({ x1: x, y1: o.y - off - len, x2: x, y2: o.y - off });
      lines.push({ x1: x, y1: o.y + g.h + off, x2: x, y2: o.y + g.h + off + len });
    }
  }
  for (const s of slots(t).filter((x) => x.col === 0)) {
    for (const y of [s.y + t.bleedMm, s.y + s.h - t.bleedMm]) {
      lines.push({ x1: o.x - off - len, y1: y, x2: o.x - off, y2: y });
      lines.push({ x1: o.x + g.w + off, y1: y, x2: o.x + g.w + off + len, y2: y });
    }
  }
  return lines;
}

export interface Target { x: number; y: number; r: number }

export function registrationTargets(t: PrintTemplate): Target[] {
  if (!t.marks.registration) return [];
  const { widthMm: w, heightMm: h } = t.sheet;
  const i = TARGET_INSET_MM, r = TARGET_RADIUS_MM;
  return [{ x: i, y: i, r }, { x: w - i, y: i, r }, { x: i, y: h - i, r }, { x: w - i, y: h - i, r }];
}

export const mmToPt = (mm: number): number => (mm * 72) / 25.4;
