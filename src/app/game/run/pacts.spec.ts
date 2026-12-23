import { describe, expect, it } from 'vitest';
import {
  earnSeals,
  fitsPact,
  healScale,
  parseSeals,
  sanitizePacts,
  sealMarks,
  SEAL_MILESTONES,
} from './pacts';

describe('pacts', () => {
  it('keeps the total weight at 5', () => {
    expect(fitsPact(['iron-foes', 'short-rations'], 'no-retreat')).toBe(false);
    expect(sanitizePacts(['iron-foes', 'short-rations', 'no-retreat'])).toEqual([
      'iron-foes',
      'short-rations',
    ]);
  });

  it('drops junk, duplicates and unknown ids', () => {
    expect(sanitizePacts(['thin-ranks', 'no-retreat', 'no-retreat', 7])).toEqual(['no-retreat']);
    expect(sanitizePacts('iron-foes')).toEqual([]);
    expect(healScale(['short-rations'])).toBe(0.5);
    expect(healScale([])).toBe(1);
  });

  it('gives a seal once per mode, pact and milestone', () => {
    const first = earnSeals([], 'spire', ['iron-foes'], 5);
    expect(first).toEqual(['spire:iron-foes:5']);
    expect(earnSeals(first, 'spire', ['iron-foes'], 5)).toBe(first);
    expect(earnSeals(first, 'spire', ['iron-foes'], 6)).toBe(first);
    expect(earnSeals(first, 'odyssey', ['iron-foes'], 10)).toHaveLength(2);
    expect(sealMarks(first, 'spire', 'iron-foes')).toEqual([true, false, false]);
    expect(SEAL_MILESTONES.odyssey).toEqual([10, 20, 30]);
  });

  it('reads only real seals from storage', () => {
    expect(parseSeals(['spire:iron-foes:5', 'spire:iron-foes:5', 'x', 3])).toEqual([
      'spire:iron-foes:5',
    ]);
    expect(parseSeals(null)).toEqual([]);
  });
});
