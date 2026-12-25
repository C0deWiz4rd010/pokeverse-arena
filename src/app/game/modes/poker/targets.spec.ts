import { ROUNDS, STAKES, targetOf } from './targets';

const at = (stake: number) => Array.from({ length: ROUNDS }, (_, i) => targetOf(i + 1, stake));

describe('the targets', () => {
  it('are those of the contract without a stake', () => {
    expect(at(1)).toEqual([
      700, 900, 1000, 1700, 2200, 2900, 4700, 6000, 6300, 8000, 8000, 8000, 8700, 8700, 8700,
    ]);
    expect(at(2)).toEqual(at(1));
  });

  it('grow by 4 % in steps of 50, first all, then the bosses, then from round 7 on', () => {
    expect(at(3)).toEqual([
      700, 900, 1000, 1750, 2250, 3000, 4850, 6200, 6550, 8300, 8300, 8300, 9000, 9000, 9000,
    ]);
    expect(at(4)).toEqual(at(3));
    const raised = (stake: number) =>
      at(stake).flatMap((target, i) => (target > at(stake - 1)[i]! ? [i + 1] : []));
    expect(raised(5)).toEqual([3, 6, 9, 12, 15].filter((r) => r > 3));
    expect(at(6)).toEqual(at(5));
    expect(raised(7)).toEqual([7, 8, 9, 10, 11, 12, 13, 14, 15]);
    expect(at(7).slice(-3)).toEqual([9350, 9350, 9700]);
    expect(at(8)).toEqual(at(7));
  });
});

describe('the stakes', () => {
  it('each keep what the lower ones changed', () => {
    const numbers = STAKES.map((s) => [s.marks, s.bossPay, s.dearer, s.release, s.raises.length]);
    expect(numbers).toEqual([
      [4, 3, 0, 2, 0],
      [1, 3, 0, 2, 0],
      [1, 3, 0, 2, 1],
      [1, 1, 0, 2, 1],
      [1, 1, 0, 2, 2],
      [1, 1, 1, 2, 2],
      [1, 1, 1, 2, 3],
      [1, 1, 1, 3, 3],
    ]);
  });
});
