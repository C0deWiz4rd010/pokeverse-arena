import { EMPTY_BOOK } from './book';
import { bossesFor } from './bosses';
import { TRAITS, dex } from './cards.testing';
import { CHARM_IDS, type CharmId } from './charms';
import { dealRound } from './deck';
import { DECKS } from './decks';
import { handCtx, reduce, startPoker } from './reduce';
import { bestHand } from './score';
import { charmOrder, offers } from './shop';
import type { BossId, PokerAction, PokerState, Shop } from './types';

const SEED = 'poker:2027-02-01';
const ALL = 999_999;
const FIVE = [0, 1, 2, 3, 4];

const act = (state: PokerState, action: PokerAction, seed = SEED) =>
  reduce(state, action, seed, TRAITS);
const play = (state: PokerState, at: readonly number[] = FIVE, seed = SEED) =>
  act(state, { t: 'play', at }, seed);
const fresh = (over: Partial<PokerState> = {}, seed = SEED) =>
  dealRound(seed, { ...startPoker(seed, 'meadow', 1, 0), ...over });
/** In a round that any hand wins. */
const winning = (over: Partial<PokerState> = {}, seed = SEED): PokerState => ({
  ...fresh({ cleared: (over.round ?? 1) - 1, ...over }, seed),
  score: 8699,
});
/** A seed whose boss of round 3 + 3n is this one. */
const seedWith = (boss: BossId, n: number) =>
  Array.from({ length: 200 }, (_, i) => `b${i}`).find((s) => bossesFor(s, 'meadow')[n] === boss)!;

const SHOP: Shop = {
  roll: 0,
  // 25 costs 2 Marks, 68 costs 4 and 143 costs 4.
  cards: [25, 68, 143],
  charms: ['quick-claw', 'leftovers'],
  evolved: false,
  released: false,
};
const shopping = (over: Partial<PokerState> = {}): PokerState => ({
  ...play(winning()),
  money: 20,
  shop: SHOP,
  ...over,
});

describe('a new run', () => {
  it('starts with 4 Marks, from stake 2 on with 1, and with the first hand', () => {
    expect(startPoker(SEED, 'tide', 1, 7)).toMatchObject({
      deckId: 'tide',
      deck: DECKS.tide.species,
      pool: 7,
      round: 1,
      cleared: 0,
      phase: 'play',
      hands: 4,
      swaps: 3,
      money: 4,
      rev: 0,
      book: EMPTY_BOOK,
    });
    expect(startPoker(SEED, 'tide', 2, 7).money).toBe(1);
  });
});

describe('playing a hand', () => {
  it('scores the cards, keeps them as the last hand and draws new ones', () => {
    const before = fresh();
    const { at, score } = bestHand(
      before.hand.map((slot) => dex(before.deck[slot]!)),
      handCtx(before, SEED),
      TRAITS,
    );
    const after = play(before, at);
    expect(after).toMatchObject({
      rev: before.rev + 1,
      phase: 'play',
      hands: 3,
      swaps: 3,
      score: score.points,
      bestHand: score.points,
      prev: score.best,
      streak: 1,
      last: { ids: at.map((i) => before.deck[before.hand[i]!]!), points: score.points },
    });
    expect(after.used).toHaveLength(at.length);
    expect(after.hand).toHaveLength(8);
    expect([...after.book].filter((digit) => digit !== '0')).toHaveLength(score.counted.length);
  });

  it('does not care in which order the cards were tapped', () => {
    const before = fresh();
    expect(play(before, [6, 1, 3])).toEqual(play(before, [1, 3, 6]));
    const swapped = (at: number[]) => act(before, { t: 'swap', at });
    expect(swapped([7, 0])).toEqual(swapped([0, 7]));
    const { used } = play(play(before, [6, 1, 3]), [5, 2]);
    expect(used).toEqual([...used].sort((a, b) => a - b));
  });

  it('knows the first and the last hand and counts hands with the same best feature', () => {
    // Four hands of Pikachus: always the same five of a kind.
    let state = fresh({ deck: Array(32).fill(25), round: 13, cleared: 12 });
    const seen: unknown[] = [];
    while (state.phase === 'play') {
      const { first, last, prev, streak } = handCtx(state, SEED);
      seen.push([first, last, prev, streak]);
      state = play({ ...state, score: 0 });
    }
    expect(seen).toEqual([
      [true, false, null, 0],
      [false, false, 'color', 1],
      [false, false, 'color', 2],
      [false, true, 'color', 3],
    ]);
    // A single card has no combo, which ends the row.
    expect(play(fresh({ prev: 'color', streak: 2 }), [0])).toMatchObject({ prev: null, streak: 0 });
  });

  it('ends the run when no hand is left, without drawing again', () => {
    const after = play({ ...fresh({ round: 9, cleared: 8 }), hands: 1 }, [0, 1]);
    expect(after).toMatchObject({ phase: 'end', won: false, quit: false, cleared: 8, hands: 0 });
    expect(after.hand).toHaveLength(6);
  });
});

describe('swapping', () => {
  it('costs a swap and nothing else', () => {
    const before = play(fresh());
    const after = act(before, { t: 'swap', at: [0, 1, 2] });
    const { hands, score, prev, streak, last, money } = before;
    expect(after).toMatchObject({ swaps: 2, hands, score, prev, streak, last, money });
    expect(after.hand.slice(3)).toEqual(before.hand.slice(3));
    expect(after.used).toHaveLength(8);
    // The next hand is not the first one any more, but a swap before it would not matter.
    expect(handCtx(act(fresh(), { t: 'swap', at: [0] }), SEED).first).toBe(true);
  });

  it('changes up to 3 cards, with the Big Root 5', () => {
    const at = [0, 1, 2, 3, 4];
    const before = fresh();
    expect(act(before, { t: 'swap', at })).toBe(before);
    expect(act(fresh({ charms: ['big-root'] }), { t: 'swap', at }).swaps).toBe(2);
  });

  it('never ends a round, also not the last one', () => {
    let state: PokerState = { ...fresh(), hands: 1 };
    for (let i = 0; i < 3; i++) state = act(state, { t: 'swap', at: [i] });
    expect(state).toMatchObject({ phase: 'play', swaps: 0, hands: 1 });
    expect(act(state, { t: 'swap', at: [0] })).toBe(state);
  });
});

describe('winning a round', () => {
  it('pays for what is left and opens the shop with cleared tables', () => {
    const after = play(winning({ round: 2, money: 5 }));
    // 3 for the round, 3 hands and 3 swaps.
    expect(after).toMatchObject({ phase: 'shop', round: 2, cleared: 2, money: 14, score: 0 });
    expect(after).toMatchObject({ hand: [], draw: [], used: [], hands: 0, swaps: 0, streak: 0 });
    expect(after.shop).toEqual(offers(SEED, after, 0, TRAITS));
  });

  it('goes on with the next round', () => {
    const shop = play(winning({ round: 2 }));
    const next = act(shop, { t: 'next' });
    expect(next).toEqual({ ...dealRound(SEED, { ...shop, round: 3 }), rev: shop.rev + 1 });
    expect(next).toMatchObject({ phase: 'play', round: 3, cleared: 2, shop: null });
  });

  it('wins the run after round 15, without drawing or paying', () => {
    const after = play(winning({ round: 15, money: 5 }));
    expect(after).toMatchObject({ phase: 'end', won: true, cleared: 15, money: 5, shop: null });
    expect(after.hand).toHaveLength(3);
    expect(after.score).toBe(8699 + after.last!.points);
  });

  it('counts a round for the Lucky Egg and pays the Amulet Coin, unless they sleep', () => {
    const seed = seedWith('sleepy', 1);
    const gain = (charms: CharmId[]) => {
      const { eggs, money } = play(winning({ round: 6, charms, eggs: 2 }, seed), FIVE, seed);
      return [eggs, money - 4];
    };
    // 3 + 3 for the boss + 3 hands + 3 swaps.
    expect(gain(['muscle-band', 'lucky-egg', 'amulet-coin'])).toEqual([3, 14]);
    expect(gain(['lucky-egg', 'amulet-coin'])).toEqual([2, 14]);
    expect(gain(['amulet-coin', 'lucky-egg'])).toEqual([3, 12]);
  });
});

describe('the shop', () => {
  it('sells a card once', () => {
    const before = shopping();
    const after = act(before, { t: 'card', i: 1 });
    expect(after.deck).toEqual([...before.deck, 68]);
    expect(after).toMatchObject({ money: 16, shop: { ...SHOP, cards: [25, null, 143] } });
    expect(act(after, { t: 'card', i: 1 })).toBe(after);
  });

  it('sells a charm; with five of them the new one takes the place of an old one', () => {
    const one = act(shopping(), { t: 'charm', i: 0, over: null });
    expect(one).toMatchObject({ charms: ['quick-claw'], money: 14 });
    expect(one.shop!.charms).toEqual([null, 'leftovers']);
    expect(act(one, { t: 'charm', i: 0, over: null })).toBe(one);

    const five: CharmId[] = ['eviolite', 'prism-scale', 'big-root', 'iron-ball', 'everstone'];
    const full = shopping({ charms: five, money: 3 });
    expect(act(full, { t: 'charm', i: 0, over: null })).toBe(full);
    // 6 Marks, of which the Prism Scale pays 3. The new charm is the youngest.
    expect(act(full, { t: 'charm', i: 0, over: 1 })).toMatchObject({
      charms: ['eviolite', 'big-root', 'iron-ball', 'everstone', 'quick-claw'],
      money: 0,
    });
  });

  it('buys a charm for half its price', () => {
    const before = shopping({ charms: ['eviolite', 'lucky-egg'], eggs: 1 });
    // The rounds of the egg stay, should it ever come back.
    expect(act(before, { t: 'sell', i: 1 })).toMatchObject({
      charms: ['eviolite'],
      money: 24,
      eggs: 1,
    });
  });

  it('evolves one card a visit, on the way the player picks', () => {
    const deck = [133, ...DECKS.meadow.species.slice(1)];
    const before = shopping({ deck });
    const after = act(before, { t: 'evolve', slot: 0, to: 197 });
    expect(after.deck).toEqual([197, ...deck.slice(1)]);
    expect(after).toMatchObject({ money: 17, shop: { evolved: true } });
    const again = { ...after, deck };
    expect(act(again, { t: 'evolve', slot: 0, to: 197 })).toBe(again);
    const cheap = shopping({ deck, charms: ['exp-share'] });
    expect(act(cheap, { t: 'evolve', slot: 0, to: 134 }).money).toBe(19);
  });

  it('releases one or two cards for the same price, once a visit', () => {
    const before = shopping();
    const after = act(before, { t: 'release', slots: [30, 2] });
    expect(after.deck).toEqual(before.deck.filter((_, slot) => slot !== 30 && slot !== 2));
    expect(after).toMatchObject({ money: 18, shop: { released: true } });
    expect(act(after, { t: 'release', slots: [0] })).toBe(after);
    expect(act(before, { t: 'release', slots: [0] }).money).toBe(18);
    expect(act({ ...before, stake: 8 }, { t: 'release', slots: [0] }).money).toBe(17);
  });

  it('shows new offers for 2, 3, 4 Marks and remembers what was used', () => {
    const used = { evolved: true, released: true };
    const before = shopping({ shop: { ...SHOP, ...used } });
    const one = act(before, { t: 'reroll' });
    expect(one.money).toBe(18);
    expect(one.shop).toEqual({ ...offers(SEED, before, 1, TRAITS), ...used });
    const two = act(one, { t: 'reroll' });
    expect([two.money, two.shop!.roll, act(two, { t: 'reroll' }).money]).toEqual([15, 2, 11]);
  });
});

describe('giving up', () => {
  it('ends the run in a round and in the shop', () => {
    const round = play(fresh());
    expect(act(round, { t: 'quit' })).toEqual({
      ...round,
      phase: 'end',
      quit: true,
      rev: round.rev + 1,
    });
    const shop = act(shopping(), { t: 'quit' });
    expect(shop).toMatchObject({ phase: 'end', quit: true, won: false, cleared: 1, shop: null });
  });
});

describe('a refused action', () => {
  const round = fresh();
  const shop = shopping();
  const five: CharmId[] = ['eviolite', 'prism-scale', 'big-root', 'iron-ball', 'everstone'];
  const cases: readonly (readonly [string, PokerState, PokerAction])[] = [
    ['no cards', round, { t: 'play', at: [] }],
    ['six cards', round, { t: 'play', at: [0, 1, 2, 3, 4, 5] }],
    ['the same card twice', round, { t: 'play', at: [1, 1] }],
    ['a place outside of the hand', round, { t: 'play', at: [8] }],
    ['a place below the hand', round, { t: 'swap', at: [-1] }],
    ['half a place', round, { t: 'play', at: [0.5] }],
    ['no place', round, { t: 'swap', at: [NaN] }],
    ['no swap left', { ...round, swaps: 0 }, { t: 'swap', at: [0] }],
    ['shopping during a round', round, { t: 'card', i: 0 }],
    ['new offers during a round', round, { t: 'reroll' }],
    ['the next round during a round', round, { t: 'next' }],
    ['playing in the shop', shop, { t: 'play', at: [0] }],
    ['swapping in the shop', shop, { t: 'swap', at: [0] }],
    ['a card that is not there', shop, { t: 'card', i: 3 }],
    ['a card that is too dear', { ...shop, money: 3 }, { t: 'card', i: 1 }],
    ['a 41st card', { ...shop, deck: Array(40).fill(25) }, { t: 'card', i: 0 }],
    ['a charm that is not there', shop, { t: 'charm', i: 2, over: null }],
    ['a charm that is too dear', { ...shop, money: 5 }, { t: 'charm', i: 0, over: null }],
    ['making room without need', { ...shop, charms: ['eviolite'] }, { t: 'charm', i: 0, over: 0 }],
    ['a sixth charm', { ...shop, charms: five }, { t: 'charm', i: 0, over: null }],
    ['room at a wrong place', { ...shop, charms: five }, { t: 'charm', i: 0, over: 5 }],
    ['selling nothing', shop, { t: 'sell', i: 0 }],
    ['evolving into a stranger', shop, { t: 'evolve', slot: 0, to: 6 }],
    ['evolving no card', shop, { t: 'evolve', slot: 99, to: 6 }],
    ['releasing nothing', shop, { t: 'release', slots: [] }],
    ['releasing three', shop, { t: 'release', slots: [0, 1, 2] }],
    ['releasing one card twice', shop, { t: 'release', slots: [1, 1] }],
    ['releasing no card', shop, { t: 'release', slots: [99] }],
    ['a deck of 19', { ...shop, deck: shop.deck.slice(0, 21) }, { t: 'release', slots: [0, 1] }],
    ['releasing without Marks', { ...shop, money: 1 }, { t: 'release', slots: [0] }],
    ['new offers without Marks', { ...shop, money: 1 }, { t: 'reroll' }],
    ['a 61st time', { ...shop, money: 99, shop: { ...SHOP, roll: 60 } }, { t: 'reroll' }],
    ['giving up twice', act(shop, { t: 'quit' }), { t: 'quit' }],
    ['playing on after the end', act(round, { t: 'quit' }), { t: 'play', at: [0] }],
  ];

  it.each(cases)('gives back the same object: %s', (_, state, action) => {
    expect(act(state, action)).toBe(state);
  });
});

describe('the same day played in two ways', () => {
  it('has the same bosses, the same first shuffle and the same order of charms', () => {
    const day = startPoker(SEED, 'grove', 1, ALL);
    const other = startPoker(SEED, 'grove', 1, ALL);
    expect(other).toEqual(day);
    const near = { score: 699 };
    // One wins with a single card, the other swaps, plays twice and then buys and evolves.
    const one = play({ ...day, ...near }, [0]);
    const lost = play(act(other, { t: 'swap', at: [5, 6] }), [7]);
    const two = play({ ...lost, ...near });
    expect(two.money).toBeLessThan(one.money);
    expect(two.shop).toEqual(one.shop);
    expect(one.shop!.charms).toEqual(charmOrder(SEED, 1, 0, CHARM_IDS).slice(0, 2));

    const next = act(one, { t: 'next' });
    const same = act(two, { t: 'next' });
    expect([same.hand, same.draw]).toEqual([next.hand, next.draw]);
    expect(handCtx(same, SEED).boss).toBe(handCtx(next, SEED).boss);

    const buyer = act({ ...two, money: 99 }, { t: 'charm', i: 0, over: null });
    const owned = buyer.charms[0]!;
    const shops = [next, act(buyer, { t: 'next' })].map((s) => play({ ...s, score: 899 }).shop!);
    const order = charmOrder(SEED, 2, 0, CHARM_IDS);
    expect(shops[0]!.charms).toEqual(order.slice(0, 2));
    expect(shops[1]!.charms).toEqual(order.filter((id) => id !== owned).slice(0, 2));
  });
});
