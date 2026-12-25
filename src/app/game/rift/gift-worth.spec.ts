/**
 * What a gift is worth, small version: one round of the 40 fights, so that one that has become useless
 * or far too strong is noticed at once. `node tools/rift-sim.mjs --gifts` plays many rounds and says how
 * sure it is. It is part of `npm run test:cost`, because counting coverage makes it far too slow.
 */
import { countsCoverage } from '../../../testing/coverage';
import { effectOf, giftCases, playRound, type Fight } from '../../../testing/rift-measure';
import { NO_MODS } from './mods';

describe.skipIf(countsCoverage())('what a gift is worth', () => {
  const cases = new Map(giftCases().map((one) => [one.name, one]));
  /** The fights without a build; every case is compared with them. */
  let without: readonly Fight[] | undefined;

  it.each(['grass-first ★1', 'leftovers', 'fire-first ★1', 'electric-others ★1'])(
    '%s changes 3 to 30 percent',
    (name) => {
      const one = cases.get(name)!;
      expect(one.without.mods).toBe(NO_MODS);
      without ??= playRound(one.without, 'quick');
      const { effect } = effectOf(without, playRound(one.with, 'quick'));
      expect(effect).toBeGreaterThan(3);
      expect(effect).toBeLessThan(30);
    },
    // About a second each here; the computers of the CI are slower.
    60_000,
  );
});
