import { describe, expect, it } from 'vitest';
import { EMPTY_DAILY_RUN, finishDailyRun, startDailyRun } from '../../run/daily-run';
import { dailySeed, dailyStateOf } from './daily';

const DAY = '2027-01-15';
const NEXT = '2027-01-16';

describe('the daily Safari', () => {
  it('has one seed a day', () => {
    expect(dailySeed(DAY)).toBe('safari:2027-01-15');
    expect(dailySeed(NEXT)).not.toBe(dailySeed(DAY));
  });

  it('is open, running and done, and open again on the next day', () => {
    const booked = startDailyRun(EMPTY_DAILY_RUN, DAY);
    const finished = finishDailyRun(booked, DAY, 0);
    expect(dailyStateOf(EMPTY_DAILY_RUN, null, DAY)).toBe('open');
    expect(dailyStateOf(booked, DAY, DAY)).toBe('running');
    expect(dailyStateOf(finished, null, DAY)).toBe('done');
    expect(dailyStateOf(finished, null, NEXT)).toBe('open');
  });

  it('can still be started when it was booked but its run got lost', () => {
    expect(dailyStateOf(startDailyRun(EMPTY_DAILY_RUN, DAY), null, DAY)).toBe('open');
  });

  it('is not running because yesterday is', () => {
    expect(dailyStateOf(startDailyRun(EMPTY_DAILY_RUN, DAY), DAY, NEXT)).toBe('open');
  });
});
