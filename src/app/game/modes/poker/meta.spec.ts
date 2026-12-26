import { EMPTY_BOOK } from './book';
import { TRAITS, run } from './cards.testing';
import { DECK_IDS } from './decks';
import {
  EMPTY_META,
  applyRun,
  asPokerMeta,
  dailyCoins,
  learn,
  missedStar,
  peekPoker,
  pickStake,
} from './meta';
import type { PokerState } from './types';

const book = (start: string) => start + '0'.repeat(55 - start.length);
const over = (part: Partial<PokerState> = {}) =>
  run({ phase: 'end', round: 7, cleared: 6, bestHand: 900, book: book('304'), ...part });
const victory = (part: Partial<PokerState> = {}) =>
  over({ round: 15, cleared: 15, won: true, ...part });
const apply = (state: PokerState, meta = EMPTY_META, seed = 'a') =>
  applyRun(meta, seed, state, TRAITS);

describe('recording a run', () => {
  it('adds its rounds, its combos and its best hand', () => {
    const one = apply(over());
    expect(one).toEqual({
      ...EMPTY_META,
      settled: 'a',
      runs: 1,
      rounds: 6,
      bestHand: 900,
      book: book('304'),
    });
    const two = apply(over({ cleared: 2, bestHand: 500, book: book('435') }), one, 'b');
    expect(two).toMatchObject({ settled: 'b', runs: 2, rounds: 8, bestHand: 900, wins: 0 });
    expect(two.book).toBe(book('435'));
  });

  it('counts a run once, however often it is settled or sealed', () => {
    // Replaced twice, because a refused save may repeat it.
    const open = over({ phase: 'shop', round: 6 });
    const sealed = apply(open);
    expect(sealed).toMatchObject({ settled: 'a', rounds: 6, runs: 0 });
    expect(apply(open, sealed)).toBe(sealed);
    // Resumed after its seal and played to the end, or the other way round.
    expect(apply(victory(), sealed)).toBe(sealed);
    const settled = apply(victory());
    expect(apply(victory(), settled)).toBe(settled);
    expect(apply(open, settled)).toBe(settled);
  });

  it('keeps the rounds of a run that was given up', () => {
    expect(apply(over({ quit: true }))).toMatchObject({ runs: 1, rounds: 6, wins: 0 });
  });

  it('opens the next stake of this deck with a win, up to 8', () => {
    const stakes = (meta = EMPTY_META) => meta.stake;
    expect(stakes(apply(over()))).toEqual(EMPTY_META.stake);
    const won = apply(victory({ deckId: 'sky' }));
    expect(won.wins).toBe(1);
    expect(stakes(won)).toEqual({ ...EMPTY_META.stake, sky: 2 });
    const high = { ...EMPTY_META, stake: { ...EMPTY_META.stake, sky: 5 } };
    expect(stakes(apply(victory({ deckId: 'sky', stake: 2 }), high)).sky).toBe(5);
    expect(stakes(apply(victory({ deckId: 'sky', stake: 5 }), high)).sky).toBe(6);
    expect(stakes(apply(victory({ deckId: 'sky', stake: 8 }), high)).sky).toBe(8);
  });

  it('keeps the chosen stake when a win opens a higher one', () => {
    const meta = pickStake(apply(victory({ deckId: 'sky' })), 'sky', 2);
    expect(meta.pick).toEqual({ ...EMPTY_META.pick, sky: 2 });
    const next = apply(victory({ deckId: 'sky', stake: 2 }), meta, 'b');
    expect([next.stake.sky, next.pick.sky]).toEqual([3, 2]);
  });

  it('takes no stake that is not open yet', () => {
    const meta = apply(victory({ deckId: 'sky' }));
    expect(pickStake(meta, 'sky', 5).pick.sky).toBe(2);
    expect(pickStake(meta, 'tide', 2)).toBe(meta);
    expect(pickStake(meta, 'sky', 0)).toBe(meta);
  });

  it('counts a win with one type for all cards, also as a second type', () => {
    // Bulbasaur, Gloom and Gengar are all part Poison.
    const pure = (deck: number[], won = true) => apply((won ? victory : over)({ deck })).pure;
    expect(pure([1, 44, 94, 23])).toBe(1);
    expect(pure([1, 44, 94, 25])).toBe(0);
    expect(pure([1, 44, 94, 23], false)).toBe(0);
  });

  it('never counts more rounds than a run can take as its pool', () => {
    expect(apply(over(), { ...EMPTY_META, rounds: 999_998 }).rounds).toBe(999_999);
  });
});

describe('reading the progress', () => {
  it('knows every deck and takes a good save as it is', () => {
    expect(Object.keys(EMPTY_META.stake)).toEqual(DECK_IDS);
    const meta = apply(victory());
    expect(asPokerMeta(JSON.parse(JSON.stringify(meta)))).toEqual(meta);
  });

  it('keeps the good fields of a damaged save', () => {
    const good = apply(victory());
    const read = asPokerMeta({
      ...good,
      runs: -1,
      rounds: 1e9,
      settled: 7,
      stake: { meadow: 99, tide: 'x', sky: 3 },
      extra: 1,
    });
    expect(read).toEqual({
      ...good,
      runs: 0,
      rounds: 999_999,
      settled: null,
      stake: { ...EMPTY_META.stake, meadow: 8, sky: 3 },
    });
    expect(asPokerMeta({ ...good, book: '9', stake: null })).toEqual({
      ...good,
      book: EMPTY_BOOK,
      stake: EMPTY_META.stake,
    });
    for (const bad of [null, [], 'x', {}, { v: 2 }]) expect(asPokerMeta(bad)).toBeUndefined();
  });

  it('reads the chosen stakes, never above the open ones; an old save has chosen the first', () => {
    const good = pickStake(apply(victory({ deckId: 'sky' })), 'sky', 2);
    const { pick, ...old } = good;
    expect(asPokerMeta(old)).toEqual({ ...old, pick: EMPTY_META.pick });
    const read = asPokerMeta({ ...good, pick: { ...pick, sky: 7, tide: 3, dusk: 'x' } });
    expect(read!.pick).toEqual({ ...EMPTY_META.pick, sky: 2 });
  });
});

describe('the first hints', () => {
  it('are over once they were followed, and a run keeps that', () => {
    const star = learn(EMPTY_META, 'star', 'a');
    expect(star.hints).toEqual({ star: 'a', swap: false, buy: false });
    expect(learn(star, 'star', 'a')).toBe(star);
    expect(learn(star, 'star', 'b').hints.star).toBe('b');
    const all = learn(learn(star, 'swap', 'a'), 'buy', 'a');
    expect(learn(all, 'swap', 'b')).toBe(all);
    expect(apply(over(), all).hints).toEqual({ star: 'a', swap: true, buy: true });
    expect(asPokerMeta(JSON.parse(JSON.stringify(all)))).toEqual(all);
  });

  it('start anew for a save that is older than they are, or damaged', () => {
    const { hints, ...old } = apply(victory());
    expect(asPokerMeta(old)).toEqual({ ...old, hints });
    const read = asPokerMeta({ ...old, hints: { star: 7, swap: 'yes', buy: true } });
    expect(read!.hints).toEqual({ star: null, swap: false, buy: true });
  });

  it('come back after an early loss without the star in that run', () => {
    const lost = over({ round: 4, cleared: 3 });
    const starred = learn(EMPTY_META, 'star', 'a');
    expect(missedStar(EMPTY_META, 'a', lost)).toBe(true);
    expect(missedStar(starred, 'a', lost)).toBe(false);
    expect(missedStar(starred, 'b', lost)).toBe(true);
    for (const run of [
      over({ round: 5, cleared: 4 }),
      { ...lost, quit: true },
      { ...lost, phase: 'play' as const },
      victory(),
    ]) {
      expect(missedStar(EMPTY_META, 'a', run)).toBe(false);
    }
  });
});

describe('the coins of a daily run', () => {
  it('are 30 from 5 rounds, 60 from 10 and 100 for all 15, but none after giving up', () => {
    expect([0, 4, 5, 9, 10, 14, 15].map((n) => dailyCoins(n, false))).toEqual([
      0, 0, 30, 30, 60, 60, 100,
    ]);
    expect(dailyCoins(14, true)).toBe(0);
  });
});

describe('a glance at the open run', () => {
  const save = (state: Partial<PokerState>, day?: string) => ({
    v: 1,
    mode: 'poker',
    seed: 'a',
    rng: 1,
    ...(day && { day }),
    state: run(state),
  });

  it('shows the round to play next', () => {
    const play = save({ round: 7, cleared: 6, deckId: 'tide' }, '2027-02-01');
    expect(peekPoker(undefined, play)).toEqual({ deckId: 'tide', day: '2027-02-01', round: 7 });
    const shop = save({ phase: 'shop', round: 7, cleared: 7 });
    expect(peekPoker(EMPTY_META, shop)).toEqual({ deckId: 'meadow', day: null, round: 8 });
  });

  it('shows nothing when there is none', () => {
    const open = save({});
    expect(peekPoker({ ...EMPTY_META, settled: 'a' }, open)).toBeNull();
    for (const raw of [
      undefined,
      { ...open, mode: 'safari' },
      { ...open, v: 2 },
      { ...open, seed: 1 },
      { ...open, state: null },
      save({ phase: 'end' }),
      { ...open, state: { ...open.state, deckId: 'x' } },
      { ...open, state: { ...open.state, cleared: 15 } },
    ])
      expect(peekPoker(undefined, raw)).toBeNull();
  });
});
