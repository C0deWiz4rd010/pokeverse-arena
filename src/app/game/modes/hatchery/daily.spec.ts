import { describe, expect, it } from 'vitest';
import { DAILY_WEEKS, dailySeed } from './daily';
import { DATA } from './hatchery.testing';
import { startHatchery } from './start';
import { parseHatcheryState } from './state';

const days = Array.from({ length: 366 }, (_, i) =>
  new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10),
);
const start = (day: string) => startHatchery(dailySeed(day), { weeks: DAILY_WEEKS }, DATA);

describe('the daily Hatchery', () => {
  it('has one seed a day, which is never that of a free run', () => {
    expect(dailySeed('2027-01-15')).toBe('hatchery:2027-01-15');
    expect(new Set(days.map(dailySeed)).size).toBe(days.length);
    expect(days.some((day) => dailySeed(day).startsWith('hatchery:free:'))).toBe(false);
  });

  it('starts right in week 1, with six animals, two clients and the big order', () => {
    for (const day of days.slice(0, 7)) {
      const state = start(day);
      expect(state, day).toMatchObject({ phase: 'week', week: 1, weeks: 6, level: 0, heir: null });
      expect(state.stable, day).toHaveLength(6);
      expect(state.orders, day).toHaveLength(3);
      expect(start(day), day).toEqual(state);
      // It has to come back out of the save.
      expect(parseHatcheryState(state), day).toEqual(state);
    }
  });
});
