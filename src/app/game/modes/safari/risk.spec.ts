import { KIT, RANKS, campCost, hasItem, isFinalStretch, isScared, loadout } from './risk';
import { freeSeed } from './safari.testing';

describe('the equipment', () => {
  it('comes one after the other', () => {
    expect(loadout(1, 0)).toEqual({ balls: 20, bait: 4, looks: 0 });
    expect(loadout(1, 1)).toEqual({ balls: 21, bait: 4, looks: 0 });
    expect(loadout(1, 2)).toEqual({ balls: 21, bait: 4, looks: 1 });
    expect(loadout(1, 3)).toEqual({ balls: 21, bait: 5, looks: 1 });
    expect(loadout(1, 4)).toEqual({ balls: 21, bait: 5, looks: 1 });
    expect(loadout(1, 5)).toEqual({ balls: 22, bait: 5, looks: 1 });
    expect(loadout(5, 6)).toEqual({ balls: 17, bait: 5, looks: 2 });
    expect(KIT.filter((item) => hasItem(4, item))).toEqual(['ball', 'look', 'bait', 'shortcut']);
  });

  it('makes only the first camp cheaper', () => {
    expect(campCost({ kit: 3, camps: 0 })).toBe(2);
    expect(campCost({ kit: 4, camps: 0 })).toBe(1);
    expect(campCost({ kit: 4, camps: 1 })).toBe(2);
  });
});

describe('the ranks', () => {
  it('never get easier', () => {
    const ranks = Object.values(RANKS);
    expect(ranks).toHaveLength(5);
    for (const [i, rank] of ranks.slice(1).entries()) {
      expect(rank.balls).toBeLessThanOrEqual(ranks[i]!.balls);
      expect(rank.unrest).toBeGreaterThanOrEqual(ranks[i]!.unrest);
      expect(rank.flee).toBeGreaterThanOrEqual(ranks[i]!.flee);
    }
  });
});

describe('a scare', () => {
  it('comes as often as the button says, and never without unrest', () => {
    const seeds = Array.from({ length: 4000 }, (_, i) => freeSeed(i));
    const share = (unrest: number) =>
      seeds.filter((seed) => isScared(seed, 5, unrest)).length / seeds.length;
    expect(share(0)).toBe(0);
    expect(share(75)).toBeGreaterThan(0.06);
    expect(share(75)).toBeLessThan(0.09);
    expect(share(1000)).toBe(1);
  });
});

describe('the final stretch', () => {
  it.each([
    [6, 5, false],
    [5, 5, true],
    [6, 4, true],
    [1, 1, true],
  ])('with %i steps and %i balls: %s', (steps, balls, expected) => {
    expect(isFinalStretch({ steps, balls })).toBe(expected);
  });
});
