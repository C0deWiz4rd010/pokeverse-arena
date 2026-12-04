import { describe, expect, it } from 'vitest';
import {
  CONTEST_CATEGORIES,
  CONTEST_RANKS,
  PANTRY_FLOOR,
  PANTRY_START,
  categoryForFlavor,
  consumeMix,
  flavorForCategory,
  mixConditions,
  nextRank,
  parseBerryStock,
  parseCategoryRanks,
  performerAffinity,
  restockPantry,
  rewardMix,
  ribbonId,
  ribbonsIn,
  stockOf,
  uniformRanks,
  type Berry,
} from './contest';

function berry(name: string, flavors: Partial<Berry['flavors']>): Berry {
  return {
    name,
    flavors: { spicy: 0, dry: 0, sweet: 0, bitter: 0, sour: 0, ...flavors },
  };
}

describe('contest', () => {
  it('maps every flavour to a category and back', () => {
    expect(CONTEST_CATEGORIES).toHaveLength(5);
    expect(categoryForFlavor('spicy')).toBe('cool');
    expect(flavorForCategory('tough')).toBe('sour');
    for (const c of CONTEST_CATEGORIES) {
      expect(categoryForFlavor(c.flavor)).toBe(c.key);
    }
  });

  it('sums a berry mix into contest conditions', () => {
    const mix = [
      berry('Cheri', { spicy: 10 }),
      berry('Pecha', { sweet: 10 }),
      berry('Leppa', { spicy: 10, sweet: 10 }),
    ];
    const cond = mixConditions(mix);
    expect(cond.cool).toBe(20); // two spicy berries
    expect(cond.cute).toBe(20); // two sweet berries
    expect(cond.beauty).toBe(0);
  });

  it('gives a performer affinity for the categories its types shine in', () => {
    const fire = performerAffinity(['fire']);
    expect(fire.cool).toBe(1.25);
    expect(fire.cute).toBe(1);
    const steelFighter = performerAffinity(['fighting', 'steel']);
    expect(steelFighter.tough).toBe(1.5);
  });
});

describe('berry pantry', () => {
  const a = berry('Cheri', { spicy: 10 });
  const b = berry('Pecha', { sweet: 10 });

  it('spends a berry per use and pays one back on a win', () => {
    expect(stockOf({}, 'Cheri')).toBe(PANTRY_START);
    let stock = consumeMix({}, [a, b]);
    expect(stock['Cheri']).toBe(PANTRY_START - 1);
    stock = consumeMix(stock, [a]);
    expect(stock['Cheri']).toBe(PANTRY_START - 2);
    stock = rewardMix(stock, [a]);
    expect(stock['Cheri']).toBe(PANTRY_START - 1);
  });

  it('restocks once a day up to the floor and validates stored stock', () => {
    expect(restockPantry({ Cheri: 0, Pecha: 5 })).toEqual({ Cheri: PANTRY_FLOOR, Pecha: 5 });
    expect(parseBerryStock({ Cheri: 2, Bad: -1, Odd: 'x' })).toEqual({ Cheri: 2 });
    expect(parseBerryStock(null)).toEqual({});
  });
});

describe('ranks and ribbons per category', () => {
  it('climbs a rank ladder per category', () => {
    expect(nextRank('master')).toBeNull();
    expect(nextRank('normal')).toBe('super');
    expect(CONTEST_RANKS).toHaveLength(4);
    expect(uniformRanks().cool).toBe('normal');
  });

  it('migrates a single global rank to every category and validates stored ranks', () => {
    expect(parseCategoryRanks(null, 'hyper')).toEqual(uniformRanks('hyper'));
    const parsed = parseCategoryRanks({ cool: 'master', cute: 'bogus' }, 'super');
    expect(parsed.cool).toBe('master');
    expect(parsed.cute).toBe('super');
  });

  it('counts ribbons per category, including old bare-category ribbons', () => {
    const ribbons = new Set([ribbonId('cool', 'normal'), ribbonId('cool', 'super'), 'beauty']);
    expect(ribbonsIn(ribbons, 'cool')).toBe(2);
    expect(ribbonsIn(ribbons, 'beauty')).toBe(1);
    expect(ribbonsIn(ribbons, 'tough')).toBe(0);
  });
});
