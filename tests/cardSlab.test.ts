import { describe, expect, it } from 'vitest';
import { slabHtml } from '../tools/card-foundry/slab';

const card = { name: 'Test <Card>', number: 7, setSize: 72 };

describe('slab frame', () => {
  it('never names or imitates a grader', () => {
    const html = slabHtml(card, 'data:,', '');
    expect(html).not.toMatch(/PSA|BGS|CGC|Beckett|Collector/i);
    expect(html).toContain('007/072');
    expect(html).toContain('GRADE');
  });
  it('shows a verified grade as plain text and escapes names', () => {
    const html = slabHtml(card, 'data:,', '', { grader: 'PSA', grade: '9.5', certId: '140597679' });
    expect(html).toContain('9.5');
    expect(html).toContain('PSA');
    expect(html).toContain('Test &lt;Card&gt;');
    expect(html).not.toContain('Test <Card>');
  });
});
