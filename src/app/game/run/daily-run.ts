/**
 * Daily runs for the roguelike modes (Ascension Spire, Odyssey): everybody climbs the same
 * seeded run, and only **one attempt per day** counts. Each mode keeps its own daily record
 * — today's result, the best daily result ever, the number of days played and the streak of
 * consecutive days — separate from its regular meta-progression. Pure; the services persist.
 */
import { dailyKey, previousKey } from '../daily/daily';

export interface DailyRunRecord {
  /** Day key of the last daily attempt (null = never played). */
  readonly key: string | null;
  /** Depth / wave reached by that day's attempt (0 while it is still running). */
  readonly result: number;
  /** Whether that day's attempt has finished. */
  readonly finished: boolean;
  /** Best daily result ever. */
  readonly best: number;
  /** Days with a daily attempt. */
  readonly days: number;
  /** Consecutive days played up to `key`. */
  readonly streak: number;
}

export const EMPTY_DAILY_RUN: DailyRunRecord = {
  key: null,
  result: 0,
  finished: false,
  best: 0,
  days: 0,
  streak: 0,
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const count = (v: unknown): number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : 0;

/** Shape guard for a stored record (damaged fields fall back to empty). */
export function parseDailyRun(v: unknown): DailyRunRecord {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return EMPTY_DAILY_RUN;
  const r = v as Record<string, unknown>;
  const key = r['key'];
  return {
    key: typeof key === 'string' && DAY.test(key) ? key : null,
    result: count(r['result']),
    finished: r['finished'] === true,
    best: count(r['best']),
    days: count(r['days']),
    streak: count(r['streak']),
  };
}

/** Today's daily attempt is still available. */
export function canStartDailyRun(rec: DailyRunRecord, today = dailyKey()): boolean {
  return rec.key !== today;
}

/** Book the start of today's (single) attempt. Unchanged when today was already played. */
export function startDailyRun(rec: DailyRunRecord, today = dailyKey()): DailyRunRecord {
  if (!canStartDailyRun(rec, today)) return rec;
  return {
    ...rec,
    key: today,
    result: 0,
    finished: false,
    days: rec.days + 1,
    streak: rec.key === previousKey(today) ? rec.streak + 1 : 1,
  };
}

/** Fold the result of the attempt started on `key` (later calls only raise it). */
export function finishDailyRun(rec: DailyRunRecord, key: string, result: number): DailyRunRecord {
  if (rec.key !== key) return rec;
  const value = Math.max(rec.result, Math.max(0, Math.floor(result)));
  return { ...rec, result: value, finished: true, best: Math.max(rec.best, value) };
}

/** The streak to show today (lapses when yesterday was skipped). */
export function dailyRunStreak(rec: DailyRunRecord, today = dailyKey()): number {
  return rec.key === today || rec.key === previousKey(today) ? rec.streak : 0;
}
