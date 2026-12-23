import { describe, expect, it } from 'vitest';
import { EMPTY_META, applyPage, asDaybookMeta, currentStreak, peekDaybook } from './meta';
import type { DaybookMeta, Scores } from './types';

const SCORES: Scores = [85, 60, 70, 50];
const fill = (meta: DaybookMeta, day: string, scores = SCORES) =>
  applyPage(meta, { day, scores, complete: true });
const days = (...list: string[]) => list.reduce((meta, day) => fill(meta, day), EMPTY_META);

describe('applyPage and currentStreak', () => {
  it('counts consecutive filled days and restarts after a gap', () => {
    const run = days('2027-01-01', '2027-01-02', '2027-01-03');
    expect(run).toMatchObject({ streak: 3, best: 3, pages: 3, lastDay: '2027-01-03' });
    expect(fill(run, '2027-01-05')).toMatchObject({ streak: 1, best: 3, pages: 4 });
    expect(currentStreak(run, '2027-01-03')).toBe(3);
    expect(currentStreak(run, '2027-01-04')).toBe(3);
    expect(currentStreak(run, '2027-01-05')).toBe(0);
  });

  it('counts a day once and lets a clock set back change no streak', () => {
    const run = days('2027-01-04', '2027-01-05');
    expect(fill(run, '2027-01-05')).toBe(run);
    const back = fill(run, '2027-01-01');
    expect(back).toMatchObject({ streak: 2, pages: 3, lastDay: '2027-01-05' });
    expect(back.history.map((e) => e.day)).toEqual(['2027-01-05', '2027-01-04', '2027-01-01']);
    expect(currentStreak(back, '2027-01-02')).toBe(2);
  });

  it('archives an unfinished page without counting it', () => {
    const run = days('2027-01-01');
    const sealed = applyPage(run, { day: '2027-01-02', scores: [85, 0, 0, 0], complete: false });
    expect(sealed).toMatchObject({ streak: 1, pages: 1, lastDay: '2027-01-01' });
    expect(sealed.history[0]).toMatchObject({ day: '2027-01-02', complete: false });
    expect(fill(sealed, '2027-01-02')).toMatchObject({ streak: 2, pages: 2 });
  });

  it('keeps 30 days and counts perfect pages and short bridges', () => {
    let meta = EMPTY_META;
    for (let day = 1; day <= 31; day++)
      meta = fill(meta, `2027-01-${String(day).padStart(2, '0')}`);
    expect(meta.history).toHaveLength(30);
    expect(meta).toMatchObject({ pages: 31, streak: 31 });
    const perfect = applyPage(meta, {
      day: '2027-02-01',
      scores: [100, 100, 100, 100],
      complete: true,
      shortBridge: true,
    });
    expect(perfect).toMatchObject({ perfect: 1, shortBridges: 1 });
  });

  it('drops damaged entries and refuses a damaged record', () => {
    expect(asDaybookMeta({ v: 2 })).toBeUndefined();
    const read = asDaybookMeta({
      v: 1,
      streak: -3,
      pages: 2,
      history: [{ day: 'x' }, { day: '2027-01-01', scores: [1, 2, 3, 4], complete: true }],
    });
    expect(read).toMatchObject({ streak: 0, pages: 2, lastDay: null });
    expect(read?.history).toHaveLength(1);
  });
});

describe('peekDaybook', () => {
  const run = (day: string, step: number, screen: string) => ({
    mode: 'daybook',
    day,
    state: { step, screen },
  });

  it('tells open, running, done and stale apart', () => {
    expect(peekDaybook(undefined, undefined, '2027-01-02')).toMatchObject({ state: 'open' });
    expect(peekDaybook(undefined, run('2027-01-02', 1, 'solve'), '2027-01-02')).toMatchObject({
      state: 'running',
      puzzle: 2,
      staleDay: null,
    });
    expect(peekDaybook(undefined, run('2027-01-01', 1, 'solve'), '2027-01-02')).toMatchObject({
      state: 'open',
      staleDay: '2027-01-01',
    });
    const meta = days('2027-01-02');
    expect(peekDaybook(meta, run('2027-01-02', 3, 'solved'), '2027-01-02')).toMatchObject({
      state: 'done',
      points: 265,
      staleDay: null,
    });
  });
});
