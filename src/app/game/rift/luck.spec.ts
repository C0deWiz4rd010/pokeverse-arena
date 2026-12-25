import { SeededRng } from '../../core/utils/rng';
import { FightLuck } from './luck';

describe('FightLuck', () => {
  it('gives the numbers of the usual generator', () => {
    for (const seed of ['', 'luck', 'a:fight:3', 0, 7, 4294967295]) {
      const [luck, usual] = [new FightLuck(seed), new SeededRng(seed)];
      for (let n = 0; n < 2000; n++) {
        expect(luck.int(0, 15)).toBe(usual.int(0, 15));
        expect(luck.int(-3, 2399)).toBe(usual.int(-3, 2399));
        expect(luck.next()).toBe(usual.next());
        expect(luck.chance(0.3)).toBe(usual.chance(0.3));
        expect(luck.snapshot).toBe(usual.snapshot);
      }
    }
  });

  it('goes on where it was saved', () => {
    const luck = new FightLuck('saved');
    for (let n = 0; n < 10; n++) luck.next();
    const [copy, usual] = [FightLuck.restore(luck.snapshot), SeededRng.restore(luck.snapshot)];
    const next = luck.int(0, 1_000_000);
    expect([copy.int(0, 1_000_000), usual.int(0, 1_000_000)]).toEqual([next, next]);
  });
});
