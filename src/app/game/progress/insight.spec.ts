import { describe, expect, it } from 'vitest';
import { bestPartner, toughType, typeOutlook } from './insight';
import { EMPTY_JOURNAL, type Journal } from './journal';

/** A diary with `won` of `fought` battles, and the given tallies against types. */
const journal = (won: number, fought: number, vsType: Journal['vsType']): Journal => ({
  ...EMPTY_JOURNAL,
  modes: { quick: { n: fought, w: won } },
  vsType,
});

describe('bestPartner', () => {
  it('needs three wins', () => {
    expect(bestPartner({})).toBeNull();
    expect(bestPartner({ 25: [0, 9, 2] })).toBeNull();
    expect(bestPartner({ 25: [0, 9, 3] })).toEqual({ dex: 25, wins: 3 });
  });

  it('takes the most wins, and the lower number of two equal ones', () => {
    expect(bestPartner({ 6: [0, 4, 4], 25: [0, 9, 7] })).toEqual({ dex: 25, wins: 7 });
    expect(bestPartner({ 150: [0, 5, 5], 6: [0, 8, 5] })).toEqual({ dex: 6, wins: 5 });
  });
});

describe('toughType', () => {
  it('says nothing about a type met less than five times', () => {
    const few = journal(8, 10, { water: { n: 4, w: 0 } });
    expect(toughType(few)).toBeNull();
    expect(typeOutlook(few)).toBe('unknown');
    expect(typeOutlook(EMPTY_JOURNAL)).toBe('unknown');
  });

  it('needs less than half won, and less than overall', () => {
    const half = journal(9, 10, { water: { n: 6, w: 3 } });
    expect(toughType(half)).toBeNull();
    expect(typeOutlook(half)).toBe('fine');
    // Every battle goes badly: no type stands out.
    const everywhere = journal(2, 10, { water: { n: 5, w: 1 } });
    expect(toughType(everywhere)).toBeNull();
    expect(typeOutlook(everywhere)).toBe('weak');
    expect(toughType(journal(8, 10, { water: { n: 7, w: 2 } }))).toEqual({
      type: 'water',
      n: 7,
      w: 2,
    });
  });

  it('takes the lowest share, and of two equal ones the type met more often', () => {
    const shares = journal(30, 40, { fire: { n: 5, w: 2 }, water: { n: 10, w: 1 } });
    expect(toughType(shares)?.type).toBe('water');
    const equal = journal(30, 40, { fire: { n: 5, w: 1 }, water: { n: 10, w: 2 } });
    expect(toughType(equal)?.type).toBe('water');
  });
});
