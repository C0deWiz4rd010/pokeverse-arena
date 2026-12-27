/**
 * The one scored run of a day: six weeks with six fixed animals, without gifts and without an heir.
 * The page and the Play page both read this file, so that they always agree on where the day stands;
 * for the Play page it must stay small, like meta.ts.
 */
export { dailyStateOf, type SafariDailyState as HatcheryDailyState } from '../safari/daily';

export const HATCHERY_DAILY_KEY = 'modes:hatchery:daily';
export const DAILY_WEEKS = 6;

/** The same for everybody on this UTC day. */
export const dailySeed = (day: string): string => `hatchery:${day}`;
