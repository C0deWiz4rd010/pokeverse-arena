import { SeededRng } from '../../../core/utils/rng';
import { bossesFor } from './bosses';
import { TRAITS, run } from './cards.testing';
import { GAP, HAND_SIZE, dealRound, focusOf, refill } from './deck';
import type { PokerState } from './types';

const SEED = 'poker:2027-02-01';
const slots = (state: PokerState) => [...state.hand, ...state.draw, ...state.used];
const all = (state: PokerState) => state.deck.map((_, slot) => slot);

/** What playing or swapping these positions does to the cards. */
const take = (seed: string, state: PokerState, at: readonly number[]): PokerState =>
  refill(seed, {
    ...state,
    used: [...state.used, ...at.map((i) => state.hand[i]!)],
    hand: state.hand.map((slot, i) => (at.includes(i) ? GAP : slot)),
  });

describe('dealing a round', () => {
  it('puts 8 cards into the hand and all others on the pile', () => {
    const state = dealRound(SEED, run());
    expect(state.hand).toHaveLength(HAND_SIZE);
    expect(slots(state).sort((a, b) => a - b)).toEqual(all(state));
    expect(state).toMatchObject({ hands: 4, swaps: 3, used: [], score: 0, prev: null, streak: 0 });
  });

  it('starts fresh whatever happened in the round before', () => {
    const fresh = dealRound(SEED, run({ round: 2 }));
    const played = take(SEED, dealRound(SEED, run()), [0, 1, 2]);
    const after = { ...played, round: 2, score: 900, prev: 'color', streak: 3, hands: 1 } as const;
    expect(dealRound(SEED, after)).toEqual(fresh);
    expect(fresh.hand).not.toEqual(dealRound(SEED, run()).hand);
  });

  it('gives the hands and swaps of the boss and of the charms', () => {
    // A seed for each of the two bosses of round 3 that change them.
    const starts = (boss: string) =>
      Array.from({ length: 50 }, (_, i) => `s${i}`).find(
        (s) => bossesFor(s, 'meadow')[0] === boss,
      )!;
    const third = run({ round: 3, charms: ['leftovers'] });
    expect(dealRound(starts('short'), third)).toMatchObject({ hands: 3, swaps: 5 });
    expect(dealRound(starts('sticky'), third)).toMatchObject({ hands: 4, swaps: 1 });
  });
});

describe('drawing', () => {
  it('fills the gaps in place, from the top of the pile', () => {
    const before = dealRound(SEED, run());
    const after = take(SEED, before, [1, 6]);
    expect(after.hand).toEqual(
      before.hand.map((slot, i) => (i === 1 ? before.draw[0] : i === 6 ? before.draw[1] : slot)),
    );
    expect(after.draw).toEqual(before.draw.slice(2));
    expect(after.used).toEqual([before.hand[1], before.hand[6]]);
    expect(after.again).toBe(0);
  });

  it('shuffles the used cards into a new pile when it is empty, also in the middle of a draw', () => {
    let state = dealRound(SEED, run({ deck: Array.from({ length: 20 }, () => 25) }));
    state = take(SEED, state, [0, 1, 2, 3, 4]);
    state = take(SEED, state, [0, 1, 2, 3, 4]);
    expect([state.draw.length, state.used.length, state.again]).toEqual([2, 10, 0]);
    state = take(SEED, state, [0, 1, 2, 3, 4]);
    // Two from the old pile, three from the new one of 15.
    expect([state.draw.length, state.used.length, state.again]).toEqual([12, 0, 1]);
  });

  it('never loses or doubles a card in 200 random plays', () => {
    for (const size of [20, 27, 32, 40]) {
      const rng = new SeededRng(`plays:${size}`);
      // Every species twice: equal cards are still two cards.
      const deck = Array.from({ length: size }, (_, i) => 1 + (i >> 1));
      let state = dealRound(SEED, run({ deck }));
      for (let play = 0; play < 200; play++) {
        const at = rng.shuffle(state.hand.map((_, i) => i)).slice(0, rng.int(1, 5));
        state = take(SEED, state, at);
        expect(state.hand).toHaveLength(HAND_SIZE);
        expect(slots(state).sort((a, b) => a - b)).toEqual(all(state));
      }
      expect(state.again).toBeGreaterThan(10);
    }
  });

  it('gives the same new pile for the same seed, and another one each time', () => {
    const empty = run({ hand: [GAP], used: Array.from({ length: 30 }, (_, i) => i) });
    expect(refill(SEED, empty)).toEqual(refill(SEED, empty));
    expect(refill(SEED, { ...empty, again: 1 }).draw).not.toEqual(refill(SEED, empty).draw);
  });

  it('leaves the hand smaller when no card is left at all', () => {
    expect(refill(SEED, run({ hand: [3, GAP] })).hand).toEqual([3]);
  });
});

describe('the focus of a deck', () => {
  it('is the most frequent word per feature, the first of the list if two are equal', () => {
    // Squirtle and Blastoise are blue, Charmander and Charmeleon are red.
    expect(focusOf([7, 4, 9, 5], TRAITS)).toEqual({
      color: 'red',
      type: 'fire',
      shape: 'upright',
      egg: 'monster',
    });
    expect(focusOf([9, 4, 7], TRAITS)).toMatchObject({ color: 'blue', type: 'water' });
  });

  it('is empty where no card has a word', () => {
    expect(focusOf([150], TRAITS)).toMatchObject({ type: 'psychic', egg: null });
    expect(focusOf([], TRAITS).color).toBeNull();
  });
});
