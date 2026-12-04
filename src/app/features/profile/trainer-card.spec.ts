import { describe, expect, it } from 'vitest';
import { fitText } from './trainer-card';

/** A canvas context whose text width is 0.6 × font size per character. */
function ctx(): CanvasRenderingContext2D {
  const c = { font: '', measureText: (_t: string) => ({ width: 0 }) as TextMetrics };
  c.measureText = (t: string) => {
    const px = Number(/(\d+)px/.exec(c.font)?.[1] ?? 10);
    return { width: t.length * px * 0.6 } as TextMetrics;
  };
  return c as unknown as CanvasRenderingContext2D;
}

describe('fitText', () => {
  it('keeps the big font for a short name', () => {
    const c = ctx();
    expect(fitText(c, 'Red', 560, '800', 84, 48)).toBe('Red');
    expect(c.font).toContain('84px');
  });

  it('shrinks the font so a 20-character name fits completely', () => {
    const c = ctx();
    const name = 'Professor Willowbark'; // 20 characters
    expect(fitText(c, name, 560, '800', 84, 40)).toBe(name);
    expect(Number(/(\d+)px/.exec(c.font)![1])).toBeLessThan(84);
  });

  it('ellipsizes only below the minimum size', () => {
    const c = ctx();
    const out = fitText(c, 'W'.repeat(40), 560, '800', 84, 48);
    expect(out.endsWith('…')).toBe(true);
    expect(c.measureText(out).width).toBeLessThanOrEqual(560);
    expect(c.font).toContain('48px');
  });

  it('keeps the style prefix (italic titles)', () => {
    const c = ctx();
    fitText(c, 'Rising Challenger', 560, '600', 34, 24, 'italic ');
    expect(c.font.startsWith('italic 600')).toBe(true);
  });
});
