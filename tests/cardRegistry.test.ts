import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { slabCounts, slabsByCert, validateRegistry, emptyRegistry } from '../tools/card-foundry/registry';

const deck = { cards: [{ id: 'a' }, { id: 'b' }] };
const slab = { cardId: 'a', grader: 'PSA', certId: '140597679', grade: '10' };
const reg = (slabs: unknown[]) => ({ version: 1, slabs });

describe('slab registry', () => {
  it('accepts an empty registry and the shipped file', () => {
    expect(validateRegistry(emptyRegistry(), deck)).toEqual([]);
    const real = JSON.parse(readFileSync('cards/registry.json', 'utf8'));
    const series = JSON.parse(readFileSync('cards/series1.json', 'utf8'));
    expect(validateRegistry(real, series)).toEqual([]);
    expect(real.slabs).toEqual([]);
  });
  it('accepts a full valid slab and many slabs per card', () => {
    const full = { ...slab, mint: '4Nd1mYQq1sQ2cR3nPzRkT7uYbVwXaHgF5eDjKLmN9pQs', url: 'https://example.com/x' };
    expect(validateRegistry(reg([full, { ...slab, certId: '140597680', grade: '9.5' }]), deck)).toEqual([]);
  });
  it('rejects bad values', () => {
    expect(validateRegistry(reg([{ ...slab, cardId: 'zz' }]), deck).join()).toMatch(/not a card/);
    expect(validateRegistry(reg([{ ...slab, grader: 'XYZ' }]), deck).join()).toMatch(/grader/);
    expect(validateRegistry(reg([{ ...slab, certId: '12' }]), deck).join()).toMatch(/certId/);
    expect(validateRegistry(reg([{ ...slab, grade: '11' }]), deck).join()).toMatch(/grade/);
    expect(validateRegistry(reg([{ ...slab, mint: 'nope' }]), deck).join()).toMatch(/mint/);
    expect(validateRegistry(reg([{ ...slab, url: 'http://x.com' }]), deck).join()).toMatch(/https/);
    expect(validateRegistry(reg([{ ...slab, extra: 1 }]), deck).join()).toMatch(/unknown key/);
    expect(validateRegistry({ version: 1, slabs: [], x: 1 }, deck).join()).toMatch(/unknown key/);
  });
  it('rejects repeated certificates but allows the same number across graders', () => {
    expect(validateRegistry(reg([slab, { ...slab, cardId: 'b' }]), deck).join()).toMatch(/one certificate/);
    expect(validateRegistry(reg([slab, { ...slab, grader: 'CGC' }]), deck)).toEqual([]);
  });
  it('resolves and counts', () => {
    const r = { version: 1 as const, slabs: [slab as never] };
    expect(slabsByCert(r).get('PSA:140597679')).toBe('a');
    expect(slabCounts(r, deck).get('a')).toBe(1);
    expect(slabCounts(r, deck).get('b')).toBe(0);
  });
});
