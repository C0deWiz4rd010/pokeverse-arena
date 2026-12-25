import { countsCoverage } from '../../../../testing/coverage';
import { SeededRng } from '../../../core/utils/rng';
import { TRAITS, card, cards, ctx, dex } from './cards.testing';
import { BONUS } from './combo';
import { DECKS } from './decks';
import { baseChips, bestHand, cardChips, scoreHand } from './score';
import { FEATURES, type Feature } from './types';

const score = (mons: Parameters<typeof scoreHand>[0], over?: Parameters<typeof ctx>[0]) =>
  scoreHand(mons, ctx(over), TRAITS);

/** What makes a card belong to one group of a feature and to no other one. */
const ONE_WORD = {
  color: { color: 'blue' },
  type: { types: ['water'] },
  shape: { shape: 'fish' },
  egg: { eggGroups: ['water2'] },
} as const satisfies Record<Feature, unknown>;
const sharing = (feature: Feature, n: number) =>
  cards(n, ONE_WORD[feature] as Parameters<typeof card>[0]);

describe('the chips of a card', () => {
  it('are a tenth of the sum of its stats, rounded down', () => {
    expect(baseChips(dex(129))).toBe(20);
    expect(baseChips(card({ stats: [10, 10, 10, 10, 10, 9] }))).toBe(5);
    expect(cardChips(dex(129), ctx(), TRAITS)).toBe(20);
  });
});

describe('the points of a hand', () => {
  it('give the 480 points of the example in the contract', () => {
    const hand = [
      ...cards(2, { color: 'blue', types: ['water'] }),
      ...cards(2, { color: 'blue' }),
      card({ types: ['water'] }),
    ];
    expect(score(hand)).toEqual({
      points: 480,
      chips: 160,
      combo: 200,
      luck: 0,
      counted: [
        { feature: 'color', word: 'blue', size: 4, bonus: 150 },
        { feature: 'type', word: 'water', size: 3, bonus: 50 },
      ],
      best: 'color',
      luckBy: [],
    });
  });

  for (const feature of FEATURES)
    it(`count 3, 4 and 5 cards that share the ${feature}`, () => {
      for (const n of [1, 2, 3, 4, 5]) {
        const bonus = BONUS[feature][n - 3] ?? 0;
        const hand = [...sharing(feature, n), ...cards(5 - n)];
        const { combo, chips, points, best } = score(hand);
        expect({ n, combo, chips, best }).toEqual({
          n,
          combo: bonus,
          chips: 160,
          best: bonus ? feature : null,
        });
        expect(points).toBe((160 * (100 + bonus)) / 100);
      }
    });

  it('count every card played, from one to five', () => {
    for (const n of [1, 2, 3, 4, 5]) {
      const { points, chips } = score(cards(n));
      expect([points, chips]).toEqual([32 * n, 32 * n]);
      const same = score(sharing('type', n));
      expect(same.combo).toBe([0, 0, 50, 150, 350][n - 1]);
    }
  });

  it('count a card with two types in both groups, but only one group per feature', () => {
    const both = card({ types: ['water', 'bug'] });
    const hand = [both, ...cards(2, { types: ['water'] }), ...cards(2, { types: ['bug'] })];
    // Three each: the word that comes first in the list is the one that counts.
    expect(score(hand).counted).toEqual([{ feature: 'type', word: 'water', size: 3, bonus: 50 }]);
    expect(score([...hand].reverse()).counted[0]!.word).toBe('water');
    // The bigger group wins, whatever its word.
    const bugs = [both, card({ types: ['water', 'bug'] }), ...cards(2, { types: ['bug'] })];
    expect(score(bugs).counted).toEqual([{ feature: 'type', word: 'bug', size: 4, bonus: 150 }]);
  });

  it('add only the two highest bonuses', () => {
    const hand = [
      ...cards(3, { shape: 'fish', eggGroups: ['water2'], types: ['water'], color: 'blue' }),
      card({ shape: 'fish' }),
      card(),
    ];
    // Shape 120, color 60, type 50, egg group 20.
    expect(score(hand).combo).toBe(180);
    expect(score(hand).counted.map((c) => c.feature)).toEqual(['shape', 'color']);
  });

  it('take equal bonuses in the order of the features', () => {
    const hand = [
      ...cards(3, { types: ['water'], color: 'blue' }),
      card({ types: ['water'] }),
      card({ color: 'blue' }),
    ];
    const { counted, best, combo } = score(hand);
    expect(counted.map((c) => [c.feature, c.bonus])).toEqual([
      ['color', 150],
      ['type', 150],
    ]);
    expect([best, combo]).toEqual(['color', 300]);
  });

  it('ignore shape and egg group in rounds 1 to 3', () => {
    const hand = cards(5, { shape: 'fish', eggGroups: ['water2'] });
    for (const round of [1, 2, 3]) expect(score(hand, { round }).combo).toBe(0);
    expect(score(hand, { round: 4 }).combo).toBe(500);
    for (const round of [1, 2, 3])
      expect(score(cards(5, { color: 'red', types: ['fire'] }), { round }).combo).toBe(750);
  });
});

describe('the best hand', () => {
  const best = (mons: Parameters<typeof bestHand>[0]) => bestHand(mons, ctx(), TRAITS);

  it('is not beaten by any other choice of cards', () => {
    const rng = new SeededRng('best');
    for (const { species } of Object.values(DECKS)) {
      const mons = rng.shuffle(species).slice(0, 8).map(dex);
      const context = ctx({ boss: 'echo', prev: 'egg', streak: 1, charms: ['binding-band'] });
      const { at, score: found } = bestHand(mons, context, TRAITS);
      let most = 0;
      for (let bits = 1; bits < 256; bits++) {
        const some = mons.filter((_, i) => bits & (1 << i));
        if (some.length <= 5) most = Math.max(most, scoreHand(some, context, TRAITS).points);
      }
      expect(found.points).toBe(most);
      expect(found).toEqual(
        scoreHand(
          at.map((i) => mons[i]!),
          context,
          TRAITS,
        ),
      );
    }
  });

  it('takes more cards, then the lower positions, when the points are equal', () => {
    expect(best(cards(8)).at).toEqual([0, 1, 2, 3, 4]);
    // The empty cards bring nothing, but playing them draws new ones.
    expect(best([...cards(7, { chips: 0 }), card()]).at).toEqual([0, 1, 2, 3, 7]);
  });

  it('works with the few cards that are left at the end of a round', () => {
    expect(best(cards(3)).at).toEqual([0, 1, 2]);
    expect(best(sharing('color', 6)).score.points).toBe(800);
    expect(best([])).toMatchObject({ at: [], score: { points: 0, best: null } });
  });

  it('is found in under 2 ms', () => {
    const rng = new SeededRng('time');
    const hands = Array.from({ length: 300 }, () =>
      rng.shuffle(DECKS.grove.species).slice(0, 8).map(dex),
    );
    const context = ctx({
      round: 12,
      boss: 'tunnel',
      charms: ['binding-band', 'soothe-bell', 'scope-lens', 'eviolite', 'prism-scale'],
    });
    const times = hands
      .map((mons) => {
        const start = performance.now();
        bestHand(mons, context, TRAITS);
        return performance.now() - start;
      })
      .sort((a, b) => a - b);
    // The median, because other programs interrupt single hands; counting coverage is far slower.
    expect(times[150]).toBeLessThan(countsCoverage() ? 20 : 2);
  });
});
