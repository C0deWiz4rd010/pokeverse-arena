import { catchChance, flees, isCaught, meetAt } from './encounter';
import { freeSeed } from './safari.testing';
import type { Spot } from './types';

const SEEDS = Array.from({ length: 4000 }, (_, i) => freeSeed(i));
const share = (hits: readonly boolean[]) => hits.filter(Boolean).length / hits.length;

describe('the chance of a ball', () => {
  it.each([
    [255, 90, 90],
    [190, 73, 88],
    [120, 55, 70],
    [75, 44, 59],
    [45, 36, 51],
    [3, 25, 40],
  ])('is as in the table for capture rate %i: %i %%, with bait %i %%', (c, plain, baited) => {
    expect(catchChance(c, false)).toBe(plain);
    expect(catchChance(c, true)).toBe(baited);
  });

  it('is what then happens, for each ball anew', () => {
    for (const t of [0, 1]) {
      expect(share(SEEDS.map((seed) => isCaught(seed, 3, t, 36)))).toBeCloseTo(0.36, 1);
    }
    const both = SEEDS.map((seed) => isCaught(seed, 3, 0, 36) && isCaught(seed, 3, 1, 36));
    expect(share(both)).toBeCloseTo(0.13, 1);
  });
});

describe('a flight', () => {
  it('comes as often as the rank says, and never at 0', () => {
    expect(share(SEEDS.map((seed) => flees(seed, 1, 0, 20)))).toBeCloseTo(0.2, 1);
    expect(SEEDS.some((seed) => flees(seed, 1, 0, 0))).toBe(false);
  });
});

describe('a meeting', () => {
  const spots: readonly Spot[] = [
    [16, 700, 2, 4],
    [19, 250, 3, 3],
    [25, 50, 5, 90],
  ];

  it('brings the species by their weights and a level in range', () => {
    const count: Record<number, number> = { 16: 0, 19: 0, 25: 0 };
    for (const seed of SEEDS) {
      const { id, level } = meetAt(seed, 1, spots);
      count[id]!++;
      const [, , min, max] = spots.find((one) => one[0] === id)!;
      expect(level).toBeGreaterThanOrEqual(min);
      expect(level).toBeLessThanOrEqual(max);
    }
    expect(count[16]! / SEEDS.length).toBeCloseTo(0.7, 1);
    expect(count[19]! / SEEDS.length).toBeCloseTo(0.25, 1);
    expect(count[25]! / SEEDS.length).toBeCloseTo(0.05, 1);
  });

  it('is the same again for the same step, and another one for the next', () => {
    expect(meetAt('a', 4, spots)).toEqual(meetAt('a', 4, spots));
    const steps = Array.from({ length: 20 }, (_, n) => JSON.stringify(meetAt('a', n, spots)));
    expect(new Set(steps).size).toBeGreaterThan(3);
  });
});
