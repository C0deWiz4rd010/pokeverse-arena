import { describe, expect, it } from 'vitest';
import { EASY, PIKACHU, TINY, TRAITS, areaOf, spot } from '../../game/modes/safari/safari.testing';
import { sightsOf } from './sights';

describe('sightsOf', () => {
  it('shows the three most common species, what they bring now, and how many are new', () => {
    const area = areaOf(7, { foot: [spot(EASY), spot(PIKACHU), spot(1), spot(150), spot(4)] });
    const state = { bag: [{ id: EASY, p: 30, a: 7 }], done: [] };
    const sights = sightsOf(area, 'foot', state, TRAITS, { 7: [EASY, 1] });
    expect(sights.common.map(({ id }) => id)).toEqual([EASY, PIKACHU, 1]);
    expect(sights.common[0]).toMatchObject({ name: 'pidgey', known: true, points: 15 });
    expect(sights.common[1]).toMatchObject({ known: false });
    expect(sights).toMatchObject({ more: 2, unseen: 3 });
  });

  it('has nobody to show on a way that the area does not have', () => {
    const none = sightsOf(TINY.areas[0]!, 'surf', { bag: [], done: [] }, TRAITS, {});
    expect(none).toEqual({ common: [], more: 0, unseen: 0 });
  });
});
