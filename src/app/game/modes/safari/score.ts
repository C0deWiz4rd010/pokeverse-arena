/** Points, stars, coins and the equipment that stars bring. */
import type { Catch, SafariState } from './types';

/** Points for the 1st, 2nd and 3rd star. */
export const STAR_POINTS = [400, 650, 850] as const;
/** Stars ever earned for each level of the equipment. */
export const KIT_STARS = [3, 8, 15, 24, 35, 50] as const;

const COINS = 40;
const COINS_PER_STAR = 10;
/** Every different species in the backpack adds a tenth to its value, up to this many. */
const MAX_VARIETY = 5;

/** Points of a species with capture rate `c` (3–255): the harder to catch, the more. */
export const pointsFor = (c: number): number => 30 + Math.round(((255 - c) * 70) / 255);

/** Whether this run has caught the species already. What a scare took does not count. */
export const isKnown = (state: Pick<SafariState, 'bag' | 'done'>, id: number): boolean =>
  state.bag.some((one) => one.id === id) || state.done.some((one) => one.id === id);

/** Points of the next catch: a second one of a species brings half. */
export const pointsNow = (c: number, known: boolean): number =>
  known ? Math.ceil(pointsFor(c) / 2) : pointsFor(c);

/** Different species in the backpack. */
export const varietyOf = (bag: readonly Catch[]): number => new Set(bag.map(({ id }) => id)).size;

/** What the backpack is worth at camp. */
export function bagValue(bag: readonly Catch[]): number {
  const points = bag.reduce((sum, { p }) => sum + p, 0);
  return Math.floor((points * (10 + Math.min(MAX_VARIETY, varietyOf(bag)))) / 10);
}

/** 0 to 3 stars. */
export const stars = (points: number): number => STAR_POINTS.filter((min) => points >= min).length;

/** Coins of the daily run. It takes the points and not the stars, because 0 points pay nothing. */
export const dailyCoins = (points: number): number =>
  points > 0 ? COINS + COINS_PER_STAR * stars(points) : 0;

/** Level of the equipment (0–6) for all stars ever earned. */
export const kitFor = (earned: number): number => KIT_STARS.filter((min) => earned >= min).length;
