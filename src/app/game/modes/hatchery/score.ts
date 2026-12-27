/** Stars, coins and reputation (docs/hatchery-contract.md, 2.15, 2.16 and 6). */
import type { HatcheryState } from './types';

/** Points for the 1st, 2nd and 3rd star of a free run. */
export const STAR_POINTS = [900, 1400, 2000] as const;
/** The same for the daily run, which is half as long. */
export const DAILY_STAR_POINTS = [400, 650, 1000] as const;
/** Points of all runs for each gift; `GIFTS` in start.ts says which. */
export const LEVEL_POINTS = [1500, 4000, 8000, 14_000, 22_000] as const;

const COINS = 40;
const COINS_PER_STAR = 10;
const COINS_BIG = 10;
/** The most that a daily run can bring. */
export const MOST_COINS = COINS + DAILY_STAR_POINTS.length * COINS_PER_STAR + COINS_BIG;
/** The kind of the big order. Not imported: the Play page reads this file, which must stay small. */
const BIG = 3;

export const starPoints = (weeks: HatcheryState['weeks']): readonly number[] =>
  weeks === 6 ? DAILY_STAR_POINTS : STAR_POINTS;

/** 0 to 3 stars. */
export const stars = (points: number, weeks: HatcheryState['weeks']): number =>
  starPoints(weeks).filter((min) => points >= min).length;

export const hasBig = ({ delivered }: Pick<HatcheryState, 'delivered'>): boolean =>
  delivered.some(({ order }) => order.kind === BIG);

/** Coins of the daily run: nothing when it was given up or nobody got anything. */
export function dailyCoins(
  state: Pick<HatcheryState, 'closed' | 'delivered' | 'points' | 'weeks'>,
): number {
  if (!state.closed || !state.delivered.length) return 0;
  const extra = hasBig(state) ? COINS_BIG : 0;
  return COINS + COINS_PER_STAR * stars(state.points, state.weeks) + extra;
}

/** 0 to 5, for the points of all finished runs. */
export const levelOf = (points: number): number =>
  LEVEL_POINTS.filter((min) => points >= min).length;
