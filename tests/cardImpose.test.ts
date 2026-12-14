import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { BLEED, DPI, FULL_H, FULL_W } from '../tools/card-foundry/geometry';
import {
  BLEED_MM, EDGE_CLEAR_MM, TRIM_MM, cropMarks, fitErrors, gridOrigin, gridSize, planSheets, registrationTargets, slots, validateTemplate, type PrintTemplate,
} from '../tools/card-foundry/impose';
import { csvCell, parseCsv, sheetHtml } from '../tools/card-foundry/package';

const file = path.resolve(__dirname, '../tools/card-foundry/printer.generic.json');
const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as PrintTemplate;
const ok = (t: unknown): PrintTemplate => {
  const r = validateTemplate(t);
  expect(r.errors).toEqual([]);
  return r.template!;
};
const T = ok(raw);
const mod = (over: Partial<PrintTemplate>): unknown => ({ ...raw, ...over });
const errorsOf = (t: unknown): string => validateTemplate(t).errors.join('\n');

describe('print imposition: the generic template', () => {
  it('is valid, and not claimed to be confirmed by a printer', () => {
    expect(T.approved).toBe(false);
    expect(T.cols * T.rows).toBe(18); // the pilot set is exactly one sheet
  });

  it('matches the faces: trim and bleed are what the artwork carries, at 600 dpi', () => {
    expect(TRIM_MM.w).toBeCloseTo(63.5, 3);
    expect(TRIM_MM.h).toBeCloseTo(88.9, 3);
    expect(BLEED_MM).toBeCloseTo(3.175, 3);
    expect((FULL_W / DPI) * 25.4).toBeCloseTo(T.trim.widthMm + 2 * T.bleedMm, 3);
    expect((FULL_H / DPI) * 25.4).toBeCloseTo(T.trim.heightMm + 2 * T.bleedMm, 3);
    expect(BLEED).toBe(75);
  });

  it('centres the grid on the sheet, with equal margins left and right and top and bottom', () => {
    const o = gridOrigin(T), g = gridSize(T);
    expect(o.x).toBeCloseTo(T.sheet.widthMm - o.x - g.w, 6);
    expect(o.y).toBeCloseTo(T.sheet.heightMm - o.y - g.h, 6);
  });

  it('has 18 slots that sit inside the sheet and never overlap', () => {
    const s = slots(T);
    expect(s).toHaveLength(18);
    for (const a of s) {
      expect(a.x).toBeGreaterThanOrEqual(0);
      expect(a.y).toBeGreaterThanOrEqual(0);
      expect(a.x + a.w).toBeLessThanOrEqual(T.sheet.widthMm + 1e-9);
      expect(a.y + a.h).toBeLessThanOrEqual(T.sheet.heightMm + 1e-9);
    }
    for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) {
      const a = s[i], b = s[j];
      const overlap = a.x < b.x + b.w - 1e-6 && b.x < a.x + a.w - 1e-6 && a.y < b.y + b.h - 1e-6 && b.y < a.y + a.h - 1e-6;
      expect(overlap, `${i} and ${j}`).toBe(false);
    }
  });
});

describe('print imposition: what a template may not do', () => {
  it('refuses a trim size or bleed the faces are not built to', () => {
    expect(errorsOf(mod({ trim: { widthMm: 60, heightMm: 88.9 } }))).toMatch(/trim must be 63\.5 x 88\.9/);
    expect(errorsOf(mod({ bleedMm: 5 }))).toMatch(/needs the faces rendered again/);
  });

  it('refuses a grid that does not fit, margins too small for the marks, and malformed fields', () => {
    expect(errorsOf(mod({ cols: 8 }))).toMatch(/does not fit/);
    expect(errorsOf(mod({ sheet: { widthMm: 430, heightMm: 330.2 } }))).toMatch(/margin is .* mm; the crop marks need/);
    expect(errorsOf(mod({ gutterMm: -1 }))).toMatch(/gutterMm/);
    expect(errorsOf(mod({ cols: 0 }))).toMatch(/cols and rows/);
    expect(errorsOf(mod({ backMirror: 'sideways' as never }))).toMatch(/backMirror/);
    expect(errorsOf(null)).toMatch(/must be an object/);
    expect(errorsOf(mod({ approved: 'yes' as never }))).toMatch(/approved/);
  });

  it('accepts a printer-style template with its own origin and gutter, and checks it still fits', () => {
    const t = ok(mod({ gutterMm: 2, originMm: { x: 28, y: 20 } }));
    expect(slots(t)[0]).toMatchObject({ x: 28, y: 20 });
    expect(slots(t)[1].x).toBeCloseTo(28 + 69.85 + 2, 6);
    expect(fitErrors({ ...T, originMm: { x: 5, y: 5 } }).join()).toMatch(/margin/);
  });
});

describe('print imposition: filling sheets', () => {
  const ids = Array.from({ length: 18 }, (_, i) => `card-${i + 1}`);

  it('puts the pilot set on one front sheet and one back sheet', () => {
    const p = planSheets(ids, 1, T);
    expect([p.front.length, p.back.length]).toEqual([1, 1]);
    expect(p.front[0].placements.map((x) => x.cardId)).toEqual(ids);
  });

  it('makes a sheet per copy, with every card once on each', () => {
    const p = planSheets(ids, 3, T);
    expect(p.front).toHaveLength(3);
    for (const s of p.front) expect(s.placements.map((x) => x.cardId).sort()).toEqual([...ids].sort());
    expect(p.front.map((s) => s.placements[0].copy)).toEqual([1, 2, 3]);
  });

  it('leaves the slots of a partly full last sheet empty, and never repeats a slot', () => {
    const p = planSheets([...ids, 'card-19'], 1, T);
    expect(p.front.map((s) => s.placements.length)).toEqual([18, 1]);
    for (const s of [...p.front, ...p.back]) expect(new Set(s.placements.map((x) => `${x.slot.col},${x.slot.row}`)).size).toBe(s.placements.length);
  });

  it('mirrors the back sheet as the template says so a turned sheet lines up', () => {
    const f = planSheets(ids, 1, T);
    for (const [i, pl] of f.front[0].placements.entries()) expect(f.back[0].placements[i].slot.col).toBe(T.cols - 1 - pl.slot.col);
    const v = planSheets(ids, 1, ok(mod({ backMirror: 'vertical' })));
    for (const [i, pl] of v.front[0].placements.entries()) expect(v.back[0].placements[i].slot.row).toBe(T.rows - 1 - pl.slot.row);
    const n = planSheets(ids, 1, ok(mod({ backMirror: 'none' })));
    expect(n.back[0].placements.map((x) => x.slot)).toEqual(n.front[0].placements.map((x) => x.slot));
  });
});

describe('print imposition: marks', () => {
  const marks = cropMarks(T);
  const inBox = (x: number, y: number, s: { x: number; y: number; w: number; h: number }): boolean => x > s.x + 1e-6 && x < s.x + s.w - 1e-6 && y > s.y + 1e-6 && y < s.y + s.h - 1e-6;

  it('puts a pair of marks at every trim edge: 4 per column and 4 per row', () => {
    expect(marks).toHaveLength(4 * T.cols + 4 * T.rows);
  });

  it('never prints a mark over a card or its bleed', () => {
    for (const l of marks) for (const s of slots(T)) {
      for (let k = 0; k <= 10; k++) expect(inBox(l.x1 + ((l.x2 - l.x1) * k) / 10, l.y1 + ((l.y2 - l.y1) * k) / 10, s)).toBe(false);
    }
  });

  it('keeps every mark on the sheet and clear of its edge', () => {
    for (const l of marks) for (const [x, y] of [[l.x1, l.y1], [l.x2, l.y2]]) {
      expect(x).toBeGreaterThanOrEqual(EDGE_CLEAR_MM);
      expect(y).toBeGreaterThanOrEqual(EDGE_CLEAR_MM);
      expect(x).toBeLessThanOrEqual(T.sheet.widthMm - EDGE_CLEAR_MM);
      expect(y).toBeLessThanOrEqual(T.sheet.heightMm - EDGE_CLEAR_MM);
    }
  });

  it('sits each mark exactly on a trim edge (the cut lines through the bleed boxes)', () => {
    const trimX = new Set(slots(T).flatMap((s) => [s.x + T.bleedMm, s.x + s.w - T.bleedMm].map((v) => v.toFixed(3))));
    for (const l of marks.filter((m) => m.x1 === m.x2)) expect(trimX.has(l.x1.toFixed(3))).toBe(true);
    const trimY = new Set(slots(T).flatMap((s) => [s.y + T.bleedMm, s.y + s.h - T.bleedMm].map((v) => v.toFixed(3))));
    for (const l of marks.filter((m) => m.y1 === m.y2)) expect(trimY.has(l.y1.toFixed(3))).toBe(true);
  });

  it('puts four registration targets in the corners, outside the grid, and none when turned off', () => {
    const r = registrationTargets(T);
    expect(r).toHaveLength(4);
    const o = gridOrigin(T), g = gridSize(T);
    for (const t of r) expect(t.x + t.r < o.x || t.x - t.r > o.x + g.w || t.y + t.r < o.y || t.y - t.r > o.y + g.h).toBe(true);
    expect(registrationTargets({ ...T, marks: { ...T.marks, registration: false } })).toEqual([]);
  });
});

describe('print sheets: the page and the CSV', () => {
  const sheet = planSheets(['a', 'b', 'c'], 1, T).front[0];
  const html = sheetHtml(sheet, T, { fontCss: '', slug: 'TEST SLUG', src: (id) => `${id}.png` });

  it('places one image per card at its millimetre position, with vector marks and a slug', () => {
    expect(html.match(/<img /g)).toHaveLength(3);
    expect(html).toContain(`left:${Math.round(slots(T)[0].x * 1000) / 1000}mm`); // positions are written to 0.001 mm
    expect(html.match(/<line /g)!.length).toBe(cropMarks(T).length + registrationTargets(T).length * 2);
    expect(html).toContain('TEST SLUG');
    expect(html).toMatch(/@page\{size:482\.6mm 330\.2mm;margin:0\}/);
    expect(/hackathon|contest|competition/i.test(html)).toBe(false);
  });

  it('writes and reads CSV cells with commas, quotes and parentheses', () => {
    const cells = ['The Hedonistic Squirrel (Prime)', 'say "hi", friend', 'plain', '1.5'];
    expect(parseCsv(cells.map(csvCell).join(',') + '\n')).toEqual([cells]);
  });
});
