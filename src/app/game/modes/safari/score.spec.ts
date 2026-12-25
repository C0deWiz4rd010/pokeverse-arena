import { catchChance } from './encounter';
import {
  KIT_STARS,
  bagValue,
  dailyCoins,
  isKnown,
  kitFor,
  pointsFor,
  pointsNow,
  stars,
} from './score';
import type { Catch } from './types';

/** A backpack: one catch per pair of species and points. */
const bag = (...catches: [id: number, p: number][]): Catch[] =>
  catches.map(([id, p]) => ({ id, p, a: 1 }));

describe('the points of a species', () => {
  it.each([
    [255, 30, 27],
    [190, 48, 35],
    [120, 67, 36.9],
    [75, 79, 34.8],
    [45, 88, 31.7],
    [3, 99, 24.8],
  ])('are as in the table for capture rate %i: %i, %d per ball', (c, points, perBall) => {
    expect(pointsFor(c)).toBe(points);
    expect((points * catchChance(c, false)) / 100).toBeCloseTo(perBall, 0);
  });

  it('are half for one that is known, rounded up', () => {
    expect(pointsNow(120, false)).toBe(67);
    expect(pointsNow(120, true)).toBe(34);
    expect(pointsNow(190, true)).toBe(24);
  });

  it('count the backpack and the camp as known', () => {
    const state = { bag: bag([1, 88]), done: bag([4, 88]) };
    expect([1, 4, 7].map((id) => isKnown(state, id))).toEqual([true, true, false]);
  });
});

describe('the value of the backpack', () => {
  it.each<[string, Catch[], number]>([
    ['nothing', [], 0],
    ['one species', bag([1, 88]), 96],
    ['the same one twice', bag([1, 88], [1, 44]), 145],
    ['two species', bag([1, 88], [4, 88]), 211],
    ['five species', bag([1, 10], [2, 10], [3, 10], [4, 10], [5, 10]), 75],
    [
      'six species, no more than five',
      bag([1, 10], [2, 10], [3, 10], [4, 10], [5, 10], [6, 10]),
      90,
    ],
    ['a fraction, rounded down', bag([1, 15]), 16],
  ])('%s', (_, catches, value) => {
    expect(bagValue(catches)).toBe(value);
  });
});

describe('stars, coins and equipment', () => {
  it.each([
    [0, 0, 0],
    [1, 0, 40],
    [399, 0, 40],
    [400, 1, 50],
    [649, 1, 50],
    [650, 2, 60],
    [849, 2, 60],
    [850, 3, 70],
    [2000, 3, 70],
  ])('%i points bring %i stars and %i coins', (points, won, coins) => {
    expect(stars(points)).toBe(won);
    expect(dailyCoins(points)).toBe(coins);
  });

  it('open the equipment at 3, 8, 15, 24, 35 and 50 stars', () => {
    expect(kitFor(0)).toBe(0);
    for (const [i, min] of KIT_STARS.entries()) {
      expect(kitFor(min - 1)).toBe(i);
      expect(kitFor(min)).toBe(i + 1);
    }
    expect(kitFor(500)).toBe(6);
  });
});
