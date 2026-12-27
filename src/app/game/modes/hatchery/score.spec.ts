import { FAMILY, order } from './hatchery.testing';
import { BIG } from './order';
import {
  DAILY_STAR_POINTS,
  LEVEL_POINTS,
  MOST_COINS,
  STAR_POINTS,
  dailyCoins,
  hasBig,
  levelOf,
  starPoints,
  stars,
} from './score';
import type { HatcheryState } from './types';

const delivery = (kind: 0 | 3): HatcheryState['delivered'][number] => ({
  order: order('pikachu', [], { kind }),
  animal: FAMILY[0],
  points: 100,
});
const run = (points: number, kinds: readonly (0 | 3)[], over: Partial<HatcheryState> = {}) => ({
  closed: true,
  weeks: 6 as const,
  points,
  delivered: kinds.map(delivery),
  ...over,
});

describe('the stars', () => {
  it.each([
    [899, 12, 0],
    [900, 12, 1],
    [1399, 12, 1],
    [1400, 12, 2],
    [2000, 12, 3],
    [399, 6, 0],
    [400, 6, 1],
    [650, 6, 2],
    [1000, 6, 3],
  ] as const)('%i points in %i weeks are %i', (points, weeks, count) => {
    expect(stars(points, weeks)).toBe(count);
  });

  it('have limits of their own in the daily run', () => {
    expect(starPoints(12)).toBe(STAR_POINTS);
    expect(starPoints(6)).toBe(DAILY_STAR_POINTS);
  });
});

describe('the coins of the daily run', () => {
  it('are 40, 10 more for every star and 10 for the big order, at most 80', () => {
    expect(dailyCoins(run(100, [0]))).toBe(40);
    expect(dailyCoins(run(700, [0]))).toBe(60);
    expect(dailyCoins(run(300, [3]))).toBe(50);
    expect(dailyCoins(run(20_000, [0, 3]))).toBe(80);
    expect(MOST_COINS).toBe(80);
  });

  it('are none for giving up, however much was delivered, and none for nothing', () => {
    expect(dailyCoins(run(1000, [0, 3], { closed: false }))).toBe(0);
    expect(dailyCoins(run(0, []))).toBe(0);
  });
});

it('finds the big order among the deliveries', () => {
  expect(hasBig(run(0, [0]))).toBe(false);
  expect(hasBig(run(0, [0, 3]))).toBe(true);
  // The number is written twice, so that the Play page does not load the rules.
  expect(BIG).toBe(3);
});

it('has a level for the points of all runs', () => {
  expect(levelOf(0)).toBe(0);
  for (const [i, points] of LEVEL_POINTS.entries()) {
    expect(levelOf(points - 1)).toBe(i);
    expect(levelOf(points)).toBe(i + 1);
  }
  expect(levelOf(1e9)).toBe(5);
});
