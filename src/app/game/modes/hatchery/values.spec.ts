import { DE } from '../../../core/i18n/de.bundle';
import type { Six } from './types';
import { VALUE_HINTS, hintOf } from './values';

describe('the sentence about the highest value', () => {
  it.each<[Six, string]>([
    [[31, 0, 0, 0, 0, 0], 'Loves to eat'],
    [[0, 31, 0, 0, 0, 0], 'Proud of its power'],
    [[0, 0, 31, 0, 0, 0], 'Sturdy body'],
    [[0, 0, 0, 31, 0, 0], 'Very curious'],
    [[0, 0, 0, 0, 31, 0], 'Strong will'],
    [[0, 0, 0, 0, 0, 31], 'Loves to run'],
  ])('%j: %s', (ivs, hint) => {
    expect(VALUE_HINTS[hintOf(ivs)]).toBe(hint);
  });

  it.each<[Six, number]>([
    [[0, 0, 0, 0, 0, 0], 0],
    [[5, 20, 7, 20, 20, 1], 1],
    [[3, 4, 5, 6, 30, 30], 4],
  ])('of equal values in %j the first counts', (ivs, stat) => {
    expect(hintOf(ivs)).toBe(stat);
  });

  it('is German too, and different for every value', () => {
    const german = VALUE_HINTS.map((hint) => DE[hint]);
    expect(german).not.toContain(undefined);
    expect(new Set(german).size).toBe(6);
  });
});
