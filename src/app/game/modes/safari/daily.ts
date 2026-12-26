/**
 * The one scored run of a day. Its region is `dailyRegion` of areas.ts. The page and the Play page
 * both read this file, so that they always agree on where the day stands.
 */
import type { DailyRunRecord } from '../../run/daily-run';

export const SAFARI_DAILY_KEY = 'modes:safari:daily';

/** The same for everybody on this UTC day. */
export const dailySeed = (day: string): string => `safari:${day}`;

export type SafariDailyState = 'open' | 'running' | 'done';

/**
 * `openDay` = the day of the run that can be continued, if there is one. A day that is booked but
 * lost its run (closed between two writes) is open again: the start builds the same run once more.
 */
export function dailyStateOf(
  record: DailyRunRecord,
  openDay: string | null | undefined,
  today: string,
): SafariDailyState {
  if (record.key === today && record.finished) return 'done';
  return openDay === today ? 'running' : 'open';
}
