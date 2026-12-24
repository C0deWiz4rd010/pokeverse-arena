import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SaveService } from '../../core/storage/save.service';
import { DailyAttempt } from './daily-attempt';

const KEY = 'test:daily';
const MONDAY = '2026-12-21';
const TUESDAY = '2026-12-22';

describe('DailyAttempt', () => {
  const day = signal(MONDAY);
  const clock = {
    get today() {
      return day();
    },
  };
  /** A page that has just been opened: only what was stored is known. */
  const open = () => new DailyAttempt(TestBed.inject(SaveService), KEY, clock);

  beforeEach(() => {
    localStorage.clear();
    day.set(MONDAY);
  });
  afterEach(() => localStorage.clear());

  it('has one attempt per day, a reload included', () => {
    const attempt = open();
    expect(attempt.available()).toBe(true);
    attempt.start(MONDAY);
    for (const a of [attempt, open()]) {
      expect(a.available()).toBe(false);
      expect(a.canStart(MONDAY)).toBe(false);
      expect(a.record()).toMatchObject({ key: MONDAY, finished: false, days: 1, streak: 1 });
    }
  });

  it('opens again when the day changes while the page stays open', () => {
    const attempt = open();
    attempt.start(MONDAY);
    expect(attempt.available()).toBe(false);
    day.set(TUESDAY);
    expect(attempt.available()).toBe(true);
    attempt.start(TUESDAY);
    expect(attempt.record()).toMatchObject({ key: TUESDAY, days: 2, streak: 2 });
  });

  it('stores the result for the day the attempt was booked on, and for no other', () => {
    const attempt = open();
    attempt.start(MONDAY);
    day.set(TUESDAY);
    attempt.finish(TUESDAY, 12);
    expect(open().record()).toMatchObject({ key: MONDAY, finished: false, best: 0 });
    attempt.finish(MONDAY, 7);
    expect(open().record()).toMatchObject({ key: MONDAY, finished: true, result: 7, best: 7 });
    expect(attempt.available()).toBe(true);
  });

  it('starts empty when the stored record is damaged', () => {
    TestBed.inject(SaveService).write(KEY, { key: 'yesterday', best: 'x', days: 3 });
    expect(open().record()).toMatchObject({ key: null, best: 0, days: 3 });
    expect(open().available()).toBe(true);
  });
});
