import { describe, expect, it } from 'vitest';
import { buildDaybookShare } from './share';

describe('buildDaybookShare', () => {
  it('shows one row per puzzle and nothing that gives an answer away', () => {
    expect(
      buildDaybookShare({ day: '2027-01-03', scores: [85, 60, 30, 0], streak: 6 }).split('\n'),
    ).toEqual([
      'PokéVerse Daybook #12 · 2027-01-03',
      '★☆☆ 175/400',
      '📖🟩 85',
      '🔊🟨 60',
      '📏🟧 30',
      '🌉🟥 0',
      '🔥 6-day streak',
      'Same puzzles for every trainer — PokéVerse Arena',
    ]);
  });

  it('leaves out a streak of one and any streak of an old page', () => {
    const input = { day: '2026-12-23', scores: [100, 100, 100, 100] as const };
    expect(buildDaybookShare({ ...input, streak: 1 })).not.toContain('streak');
    expect(buildDaybookShare(input)).not.toContain('streak');
  });
});
