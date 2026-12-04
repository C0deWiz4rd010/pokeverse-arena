import { describe, expect, it } from 'vitest';
import {
  EMPTY_DAILY_RUN,
  canStartDailyRun,
  dailyRunStreak,
  finishDailyRun,
  parseDailyRun,
  startDailyRun,
} from './daily-run';

describe('daily runs', () => {
  it('allows one attempt per day and books it at the start', () => {
    const day = '2026-12-04';
    expect(canStartDailyRun(EMPTY_DAILY_RUN, day)).toBe(true);
    const started = startDailyRun(EMPTY_DAILY_RUN, day);
    expect(started).toMatchObject({ key: day, days: 1, streak: 1, finished: false });
    expect(canStartDailyRun(started, day)).toBe(false);
    expect(startDailyRun(started, day)).toBe(started); // a second start is refused
  });

  it('records the result and the best, only for the day it started', () => {
    const rec = startDailyRun(EMPTY_DAILY_RUN, '2026-12-04');
    const done = finishDailyRun(rec, '2026-12-04', 7);
    expect(done).toMatchObject({ result: 7, best: 7, finished: true });
    expect(finishDailyRun(done, '2026-12-05', 20)).toBe(done);
  });

  it('builds a streak over consecutive days and lets it lapse', () => {
    let rec = startDailyRun(EMPTY_DAILY_RUN, '2026-12-03');
    rec = startDailyRun(rec, '2026-12-04');
    expect(rec.streak).toBe(2);
    expect(dailyRunStreak(rec, '2026-12-05')).toBe(2);
    expect(dailyRunStreak(rec, '2026-12-07')).toBe(0);
  });

  it('validates a stored record', () => {
    expect(parseDailyRun(null)).toEqual(EMPTY_DAILY_RUN);
    expect(parseDailyRun({ key: 'nope', best: 4, days: -1 })).toMatchObject({
      key: null,
      best: 4,
      days: 0,
    });
  });
});
