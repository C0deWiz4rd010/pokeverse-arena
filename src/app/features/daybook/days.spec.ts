import { describe, expect, it } from 'vitest';
import { daySentence, recordDays, starText } from './days';

const entry = (day: string, scores: [number, number, number, number], complete = true) => ({
  day,
  scores,
  complete,
});

describe('recordDays', () => {
  it('starts at the first page and never goes past 30 days', () => {
    expect(recordDays([], '2026-12-23').map((d) => d.day)).toEqual(['2026-12-23']);
    expect(recordDays([], '2027-03-01')).toHaveLength(30);
    expect(recordDays([], '2027-03-01').at(-1)!.day).toBe('2027-03-01');
  });

  it('tells filled, unfinished and missed days apart', () => {
    const [a, b, c] = recordDays(
      [entry('2026-12-23', [100, 100, 90, 60]), entry('2026-12-24', [50, 0, 0, 0], false)],
      '2026-12-25',
    );
    expect(a).toMatchObject({ kind: 'filled', points: 350, stars: 3 });
    expect(b).toMatchObject({ kind: 'unfinished', points: 50, stars: 0 });
    expect(c!.kind).toBe('none');
    expect(daySentence(a!, 'x')).toEqual(['{0}: {1} of 400 points, {2} of 3 stars', ['x', 350, 3]]);
    expect(daySentence(c!, 'x')).toEqual(['{0}: no page', ['x']]);
    expect(starText(2)).toBe('★★☆');
  });
});
