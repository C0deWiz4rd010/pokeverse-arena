/** Week stamps: what a week of the week pass earned, kept after the diary has dropped its days. Pure. */
import type { KeyValueStore } from '../../core/storage/envelope-store';
import { isRecord, type Guard } from '../../core/storage/guards';
import { dailyKey } from '../daily/daily';
import { readJournal } from './store';
import { WEEK_TASKS, taskProgress, weekDays, weekKey, weekStats, weekTasks } from './week';

export const STAMPS_KEY = 'progress:week';

export const MAX_STAMP_WEEKS = 104;

export type StampRank = 'bronze' | 'silver' | 'gold';

/** Tasks a week needs for each stamp, the best one first. */
export const STAMP_NEEDS: readonly (readonly [StampRank, number])[] = [
  ['gold', 7],
  ['silver', 5],
  ['bronze', 3],
];

/** Week key ('YYYY-Www') to the tasks done in it; only weeks that earned a stamp. */
export type Stamps = Readonly<Record<string, number>>;

export function stampRank(done: number): StampRank | null {
  return STAMP_NEEDS.find(([, need]) => done >= need)?.[0] ?? null;
}

/** The Monday of a week key. */
export function weekMonday(key: string): string {
  const [year, week] = key.split('-W');
  // The 4th of January is always in week 1.
  const first = Date.parse(`${weekDays(`${year}-01-04`)[0]}T00:00:00Z`);
  return dailyKey(new Date(first + (Number(week) - 1) * 7 * 86_400_000));
}

const WEEK_KEY = /^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$/;

/** The latest weeks; the keys sort by time. */
const latest = (entries: [string, number][]): Stamps =>
  Object.fromEntries(entries.sort(([a], [b]) => (a < b ? -1 : 1)).slice(-MAX_STAMP_WEEKS));

export const asStamps: Guard<Stamps> = (v) => {
  if (!isRecord(v)) return undefined;
  const entries = Object.entries(v).flatMap(([key, done]): [string, number][] =>
    WEEK_KEY.test(key) && typeof done === 'number' && Number.isInteger(done) && stampRank(done)
      ? [[key, Math.min(done, WEEK_TASKS)]]
      : [],
  );
  return latest(entries);
};

/**
 * Put the stamps of every week the diary still knows into the store. A stamp never gets lower, so
 * this can run any number of times and in any tab; it writes only when a stamp is new or better.
 */
export function settleWeeks(store: KeyValueStore): void {
  const journal = readJournal(store);
  const stamps: Record<string, number> = { ...store.read(STAMPS_KEY, {}, asStamps) };
  let changed = false;
  for (const day of new Map(journal.days.map(({ d }) => [weekKey(d), d])).values()) {
    const key = weekKey(day);
    const days = weekStats(journal, day);
    const done = weekTasks(key).filter((task) => taskProgress(task, days).done).length;
    if (stampRank(done) && done > (stamps[key] ?? 0)) {
      stamps[key] = done;
      changed = true;
    }
  }
  if (changed) store.write(STAMPS_KEY, latest(Object.entries(stamps)));
}
