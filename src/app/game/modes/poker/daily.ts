/**
 * The one scored run of a day. Its deck is `dailyDeck` of decks.ts, its stake is 1, and its charms
 * are all there are. The page and the Play page both read this file, so that they always agree on
 * where the day stands; for the Play page it must stay small, like meta.ts.
 */
export { dailyStateOf, type SafariDailyState as PokerDailyState } from '../safari/daily';

export const POKER_DAILY_KEY = 'modes:poker:daily';

/** The same for everybody on this UTC day. */
export const dailySeed = (day: string): string => `poker:${day}`;
