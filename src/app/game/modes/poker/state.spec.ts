import { dealRound } from './deck';
import { TRAITS, run } from './cards.testing';
import { reduce, startPoker } from './reduce';
import { MAX_REV, parsePokerState } from './state';
import type { PokerAction, PokerState } from './types';

const SEED = 'poker:2027-02-01';
const act = (state: PokerState, action: PokerAction) => reduce(state, action, SEED, TRAITS);
const load = (state: unknown) => parsePokerState(JSON.parse(JSON.stringify(state)));

const PLAY: PokerAction = { t: 'play', at: [0, 1, 2, 3, 4] };
const start = startPoker(SEED, 'meadow', 1, 0);
/** One point before the end of a round, so that any hand wins it. */
const almost = (round: number) => dealRound(SEED, { ...start, round, cleared: round - 1 });
const winning = (round: number) => ({ ...almost(round), score: 8699 });

/** One state per column of the phase table; the end has four ways. */
const play = act(start, PLAY);
const shop = act(winning(4), PLAY);
const won = act(winning(15), PLAY);
const lost = act({ ...almost(9), hands: 1 }, { t: 'play', at: [7] });
const quitRound = act(play, { t: 'quit' });
const quitShop = act(shop, { t: 'quit' });

describe('loading a run', () => {
  it('takes one valid state of every phase as it is', () => {
    const phases = [start, play, shop, won, lost, quitRound, quitShop].map((state) => {
      expect(load(state)).toEqual(state);
      return `${state.phase} ${state.round}/${state.cleared} ${state.hand.length}`;
    });
    expect(phases).toEqual([
      'play 1/0 8',
      'play 1/0 8',
      'shop 4/4 0',
      'end 15/15 3',
      'end 9/8 7',
      'end 1/0 8',
      'end 4/4 0',
    ]);
    expect([won.won, lost.won, quitRound.quit, quitShop.quit]).toEqual([true, false, true, true]);
  });

  it('takes a won run whose last hand went far above the target', () => {
    expect(load({ ...won, score: 13_725 })).toMatchObject({ score: 13_725, won: true });
    expect(load({ ...won, score: 99_999 })).not.toBeNull();
  });

  it('takes the highest count of actions, and the run still loads after the next ones', () => {
    for (const state of [play, shop]) {
      const top = load({ ...state, rev: MAX_REV })!;
      const next = act(top, state === play ? { t: 'swap', at: [0] } : { t: 'next' });
      expect(next).not.toBe(top);
      expect(load(next)).toEqual(next);
      const over = act(next, { t: 'quit' });
      expect(load(over)).toEqual(over);
    }
  });

  it('still loads after one more new pile, however many it was saved with', () => {
    let most = 0;
    for (let again = 0; again <= 30; again++) {
      // One hand and one swap are used up; the pile is empty before every further one.
      let state = load({ ...start, hands: 3, swaps: 2, again, draw: [], used: start.draw });
      if (!state) continue;
      most = again;
      for (const action of [{ t: 'swap', at: [0, 1, 2] }, PLAY] as const) {
        const before: PokerState = {
          ...state!,
          draw: [],
          used: [...state!.draw, ...state!.used],
        };
        const next = act(before, action);
        expect(next).toMatchObject({ phase: 'play', again: before.again + 1 });
        state = load(next);
        expect(state, `${again} piles, then ${action.t}`).toEqual(next);
      }
    }
    // As many as hands and swaps used, of the 4 and 5 that a round can have.
    expect(most).toBe(4);
  });

  it('drops what it does not know', () => {
    expect(load({ ...play, extra: 1 })).toEqual(play);
  });

  it('stays small, also with 40 cards and a full shop', () => {
    const deck = Array.from({ length: 40 }, (_, i) => 1000 - i);
    const big = dealRound(SEED, run({ deck, pool: 999_999, rev: 110, money: 21, round: 15 }));
    expect(JSON.stringify(big).length).toBeLessThan(1200);
    const full = {
      ...shop,
      deck,
      charms: ['metal-powder', 'soothe-bell', 'binding-band', 'float-stone', 'quick-claw'],
    };
    expect(JSON.stringify(full).length).toBeLessThan(1200);
  });
});

describe('a damaged run', () => {
  const [first, ...rest] = play.draw;
  const damaged: readonly (readonly [string, unknown])[] = [
    ['no object', null],
    ['another shape', { ...play, gen: 2 }],
    ['a missing number', { ...play, rev: undefined }],
    ['more actions than a run can have', { ...play, rev: 100_000 }],
    ['more new piles than hands and swaps used', { ...play, again: 10 - play.hands - play.swaps }],
    ['a broken number', { ...play, money: 1.5 }],
    ['a number as text', { ...play, score: '700' }],
    ['a deck nobody knows', { ...play, deckId: 'casino' }],
    ['a deck name of every object', { ...play, deckId: 'toString' }],
    ['stake 0', { ...play, stake: 0 }],
    ['stake 9', { ...play, stake: 9 }],
    ['too few cards', { ...play, deck: play.deck.slice(0, 19) }],
    ['too many cards', { ...shop, deck: Array(41).fill(1) }],
    ['a species that does not exist', { ...shop, deck: [...shop.deck.slice(1), 1026] }],
    ['a charm that does not exist', { ...play, charms: ['dice'] }],
    ['the same charm twice', { ...play, charms: ['leftovers', 'leftovers'] }],
    [
      'six charms',
      {
        ...play,
        charms: ['leftovers', 'eviolite', 'big-root', 'iron-ball', 'everstone', 'life-orb'],
      },
    ],
    ['more egg rounds than rounds', { ...play, eggs: 1 }],
    ['too many Marks', { ...play, money: 10_000 }],
    ['a book that is too short', { ...play, book: '0' }],
    ['a book with a wrong digit', { ...play, book: play.book.replace(/.$/, '2') }],
    ['a last hand without cards', { ...play, last: { ids: [], points: 0 } }],
    ['a last hand that is no hand', { ...play, last: 5 }],
    ['an unknown phase', { ...play, phase: 'bonus' }],
    ['a round that is not the next one', { ...play, cleared: 3 }],
    ['round 16', { ...play, round: 16, cleared: 15 }],
    ['a card in two places', { ...play, draw: [play.hand[0], ...rest] }],
    ['a card that is nowhere', { ...play, draw: rest }],
    ['a card outside of the deck', { ...play, draw: [first, ...rest.slice(1), 39] }],
    ['a gap in the hand', { ...play, hand: [-1, ...play.hand.slice(1)] }],
    ['a round without a hand left', { ...play, hands: 0 }],
    ['a row without a feature', { ...play, prev: null, streak: 1 }],
    ['a feature without a row', { ...play, prev: 'color', streak: 0 }],
    ['a feature that does not exist', { ...play, prev: 'size', streak: 1 }],
    ['won in the middle', { ...play, won: true }],
    ['a shop during a round', { ...play, shop: shop.shop }],
    ['a shop phase without a shop', { ...shop, shop: null }],
    ['a damaged shop', { ...shop, shop: { ...shop.shop, cards: [1, 2] } }],
    ['too many new offers', { ...shop, shop: { ...shop.shop, roll: 61 } }],
    ['a charm on offer that one owns', { ...shop, charms: [shop.shop!.charms[0]] }],
    ['cards on the table in the shop', { ...shop, hand: [1] }],
    ['a shop after the last round', { ...shop, round: 15, cleared: 15 }],
    ['points in the shop', { ...shop, score: 5 }],
    ['won and given up', { ...won, quit: true }],
    ['won too early', { ...won, round: 14, cleared: 14 }],
    ['won with a full hand', { ...quitRound, quit: false, won: true, round: 15, cleared: 15 }],
    ['lost, but the round counts', { ...lost, cleared: 9 }],
    ['lost with a full hand', { ...quitRound, quit: false }],
    ['given up in a round without cards', { ...quitShop, cleared: 3 }],
  ];

  it.each(damaged)('is refused: %s', (_, state) => {
    expect(load(state)).toBeNull();
  });
});
