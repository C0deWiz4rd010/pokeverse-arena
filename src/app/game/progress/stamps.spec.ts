import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyRestore, buildBackup, parseBackup, resetProgress } from '../../core/storage/backup';
import { appStore } from '../../core/storage/envelope-store';
import { EMPTY_JOURNAL, JOURNAL_KEY, type DayStat } from './journal';
import {
  MAX_STAMP_WEEKS,
  STAMPS_KEY,
  asStamps,
  settleWeeks,
  stampRank,
  weekMonday,
} from './stamps';
import { weekKey, weekTasks } from './week';

/** A day that finishes any week on its own. */
const busy = (d: string): DayStat => ({
  d,
  n: 9,
  w: 9,
  modes: ['quick', 'daily'],
  types: (1 << 18) - 1,
  used: [1, 2, 3, 4, 5, 6],
  c: 9,
  acts: ['daybook', 'contest', 'type-train'],
});

const diary = (...days: DayStat[]) => appStore.write(JOURNAL_KEY, { ...EMPTY_JOURNAL, days });
const stamps = () => appStore.read(STAMPS_KEY, {}, asStamps);

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('week stamps', () => {
  it('gives bronze for 3, silver for 5 and gold for 7 tasks', () => {
    expect([0, 2, 3, 4, 5, 6, 7].map(stampRank)).toEqual([
      null,
      null,
      'bronze',
      'bronze',
      'silver',
      'silver',
      'gold',
    ]);
  });

  it('finds the Monday of a week, also around the new year', () => {
    for (const monday of ['2026-12-28', '2027-01-04', '2024-12-30', '2026-12-21'])
      expect(weekMonday(weekKey(monday))).toBe(monday);
  });

  it('settles every week the diary still knows, once', () => {
    diary(busy('2026-12-01'), busy('2026-12-23'));
    const write = vi.spyOn(appStore, 'write');
    settleWeeks(appStore);
    settleWeeks(appStore);
    expect(stamps()).toEqual({ '2026-W49': 7, '2026-W52': 7 });
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('counts the done tasks and writes nothing below three', () => {
    diary({ ...busy('2026-12-23'), n: 0, w: 0, modes: [], types: 0, used: [], acts: [] });
    settleWeeks(appStore);
    expect(weekTasks('2026-W52').filter((task) => task.id === 'catch').length).toBeLessThan(3);
    expect(localStorage.getItem(`pv:${STAMPS_KEY}`)).toBeNull();
  });

  it('never lowers or drops a stamp', () => {
    appStore.write(STAMPS_KEY, { '2025-W10': 5, '2026-W52': 7 });
    diary({ ...busy('2026-12-23'), c: 0, acts: [] }, busy('2026-12-01'));
    settleWeeks(appStore);
    expect(stamps()).toEqual({ '2025-W10': 5, '2026-W49': 7, '2026-W52': 7 });
  });

  it('keeps the latest 104 weeks', () => {
    const old = Array.from({ length: MAX_STAMP_WEEKS }, (_, i) => [
      `${2020 + Math.floor(i / 52)}-W${String((i % 52) + 1).padStart(2, '0')}`,
      3,
    ]);
    appStore.write(STAMPS_KEY, Object.fromEntries(old));
    diary(busy('2026-12-23'));
    settleWeeks(appStore);
    const keys = Object.keys(stamps());
    expect(keys).toHaveLength(MAX_STAMP_WEEKS);
    expect(keys[0]).toBe('2020-W02');
    expect(keys.at(-1)).toBe('2026-W52');
  });

  it('drops what is not a stamp', () => {
    expect(asStamps([1])).toBeUndefined();
    expect(
      asStamps({ '2026-W01': 99, '2026-W02': 2, '2026-W03': '5', '2026-W54': 5, x: 7 }),
    ).toEqual({ '2026-W01': 7 });
  });

  it('is part of a backup, a restore and a reset', () => {
    appStore.write(STAMPS_KEY, { '2026-W52': 5 });
    const parsed = parseBackup(JSON.stringify(buildBackup(localStorage, '3.6.23')));
    resetProgress(localStorage);
    expect(stamps()).toEqual({});
    if (!parsed.ok) throw new Error(parsed.error);
    applyRestore(localStorage, parsed.entries);
    expect(stamps()).toEqual({ '2026-W52': 5 });
  });
});
