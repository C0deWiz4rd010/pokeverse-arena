import { TRAITS, dex, run } from './cards.testing';
import { CHARM_IDS, charmOf, openCharms } from './charms';
import { focusOf } from './deck';
import { DECKS, DECK_IDS } from './decks';
import {
  cardPrice,
  charmOrder,
  charmPrice,
  charmValue,
  evolutionsOf,
  evolvePrice,
  focusHits,
  income,
  offers,
  rerollPrice,
} from './shop';

const statSum = (id: number) => dex(id).stats.reduce((a, b) => a + b, 0);
const ALL = 999_999;

describe('prices', () => {
  it('grow with the chips of a card', () => {
    expect([17, 40, 41, 48, 49, 55, 56, 72].map(cardPrice)).toEqual([2, 2, 3, 3, 4, 4, 6, 6]);
  });

  it('follow the rarity of a charm; from stake 6 on the better ones cost 1 more', () => {
    const ids = ['leftovers', 'quick-claw', 'lucky-egg'] as const;
    expect(ids.map((id) => charmPrice(id, 1))).toEqual([4, 6, 8]);
    expect(ids.map((id) => charmPrice(id, 5))).toEqual([4, 6, 8]);
    expect(ids.map((id) => charmPrice(id, 6))).toEqual([4, 7, 9]);
    for (const stake of [1, 8]) expect(ids.map((id) => charmValue(id, stake))).toEqual([2, 3, 4]);
  });

  it('of an evolution fall with the Exp. Share, those of new offers rise', () => {
    expect([evolvePrice([]), evolvePrice(['leftovers', 'exp-share'])]).toEqual([3, 1]);
    expect([0, 1, 2].map(rerollPrice)).toEqual([2, 3, 4]);
  });
});

describe('the income of a round', () => {
  const left = { hands: 2, swaps: 1 };

  it('is 3 Marks, 1 per hand and swap left, and more after a boss', () => {
    expect(income(run(), null)).toBe(3);
    expect(income(run(left), null)).toBe(6);
    expect(income(run(left), 'fog')).toBe(9);
    expect(income(run({ ...left, stake: 3 }), 'fog')).toBe(9);
    expect(income(run({ ...left, stake: 4 }), 'fog')).toBe(7);
  });

  it('is 2 higher with the Amulet Coin, unless it is asleep', () => {
    const coin = run({ ...left, charms: ['amulet-coin', 'leftovers'] });
    expect(income(coin, null)).toBe(8);
    expect(income(coin, 'fog')).toBe(11);
    expect(income(coin, 'sleepy')).toBe(9);
    expect(income({ ...coin, charms: ['leftovers', 'amulet-coin'] }, 'sleepy')).toBe(11);
  });
});

describe('evolutions', () => {
  it('are all next steps of a species', () => {
    const ids = (id: number) => evolutionsOf(id, TRAITS).map((mon) => mon.id);
    expect(ids(133)).toEqual([134, 135, 136, 196, 197, 470, 471, 700]);
    // One step at a time: Charmander does not become Charizard.
    expect(ids(4)).toEqual([5]);
    expect(ids(6)).toEqual([]);
  });
});

describe('the cards on offer', () => {
  it('fit the deck, a little and by chance, in 500 seeds: no doubles, right strength', () => {
    const wrong: string[] = [];
    for (let i = 0; i < 500; i++) {
      const round = 1 + (i % 14);
      const stage = Math.floor((round - 1) / 3);
      const deck = DECKS[DECK_IDS[i % 6]!].species;
      const focus = focusOf(deck, TRAITS);
      const { cards } = offers(`offer:${i}`, run({ round, deck }), i % 3, TRAITS);
      const [fits, little] = cards.map((id) => dex(id!));
      const most = [450, 480, 520, 560, 720][stage]!;
      const isRight =
        cards.length === 3 &&
        new Set(cards).size === 3 &&
        focusHits(fits!, focus) >= 2 &&
        (little!.color === focus.color || little!.types.some((type) => type === focus.type)) &&
        cards.every((id) => statSum(id!) >= 250 + 20 * stage && statSum(id!) <= most) &&
        (stage >= 3 || cards.every((id) => !dex(id!).legendary && !dex(id!).mythical));
      if (!isRight) wrong.push(`${i}: ${cards.join()}`);
    }
    expect(wrong).toEqual([]);
  });

  it('take anything when nothing fits, still without doubles', () => {
    // Only three species are strong enough, and none of them is like a deck of Pikachus.
    const few = TRAITS.map((mon) =>
      [1, 4, 7].includes(mon.id) ? mon : { ...mon, stats: [1, 1, 1, 1, 1, 1] as const },
    ).map((mon) => ({ ...mon, stats: [...mon.stats] as (typeof mon)['stats'] }));
    const { cards } = offers('few', run({ deck: Array(20).fill(25) }), 0, few as typeof TRAITS);
    expect([...cards].sort()).toEqual([1, 4, 7]);
  });

  it('change with the roll and the round, and stay the same when asked again', () => {
    const at = (round: number, roll: number) => offers('s', run({ round }), roll, TRAITS).cards;
    expect(at(1, 0)).toEqual(at(1, 0));
    expect(at(1, 1)).not.toEqual(at(1, 0));
    expect(at(2, 0)).not.toEqual(at(1, 0));
  });
});

describe('the charms on offer', () => {
  it('come from an order that has every open charm once', () => {
    const open = openCharms(0);
    const order = charmOrder('s', 1, 0, open);
    expect([...order].sort()).toEqual([...open].sort());
    expect(charmOrder('s', 1, 0, open)).toEqual(order);
    expect(charmOrder('s', 1, 1, open)).not.toEqual(order);
    expect(offers('s', run(), 0, TRAITS).charms).toEqual(order.slice(0, 2));
  });

  it('are the same for the same charms; a charm one owns is only skipped', () => {
    for (let i = 0; i < 50; i++) {
      const order = charmOrder(`own:${i}`, 4, 0, CHARM_IDS);
      const at = (charms: typeof order, deck: number[]) =>
        offers(`own:${i}`, run({ round: 4, pool: ALL, charms, deck }), 0, TRAITS).charms;
      const deck = [...DECKS.sky.species];
      expect(at([order[5]!], deck)).toEqual(order.slice(0, 2));
      expect(at([order[5]!], [...DECKS.dusk.species])).toEqual(order.slice(0, 2));
      expect(at([order[0]!, order[2]!], deck)).toEqual([order[1], order[3]]);
    }
  });

  it('are common ones more often than rare ones: 3 to 2 to 1', () => {
    const three = ['leftovers', 'quick-claw', 'lucky-egg'] as const;
    const first = { common: 0, uncommon: 0, rare: 0 };
    for (let i = 0; i < 1200; i++)
      first[charmOf(charmOrder(`luck:${i}`, 1, 0, three)[0]!).rarity] += 1;
    // Expected 600, 400 and 200.
    expect(Math.abs(first.common - 600)).toBeLessThan(70);
    expect(Math.abs(first.uncommon - 400)).toBeLessThan(65);
    expect(Math.abs(first.rare - 200)).toBeLessThan(55);
  });
});
