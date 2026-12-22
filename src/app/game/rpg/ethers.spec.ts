import { describe, expect, it } from 'vitest';
import { restorePp } from './ethers';
import { makePartyMon } from './party';

const mon = (pp?: number[]) => ({ ...makePartyMon('pidgey', 16, 5, 20), moves: ['a', 'b'], pp });

describe('restorePp', () => {
  it('fills the move that misses the most, up to its full PP', () => {
    expect(restorePp(mon([30, 2]), [35, 25], 10)!.pp).toEqual([30, 12]);
    expect(restorePp(mon([30, 2]), [35, 25], Infinity, 0)!.pp).toEqual([35, 2]);
  });

  it('does nothing when everything is full', () => {
    expect(restorePp(mon(), [35, 25], 10)).toBeNull();
    expect(restorePp(mon([35, 25]), [35, 25], 10)).toBeNull();
  });
});
