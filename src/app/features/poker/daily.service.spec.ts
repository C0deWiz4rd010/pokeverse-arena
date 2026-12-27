/** The scored run of a day: booking, coins, midnight and what a crash or another start does to it. */
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ModesStore } from '../../core/modes/modes.store';
import { appStore } from '../../core/storage/envelope-store';
import { POKER_DAILY_KEY, dailySeed } from '../../game/modes/poker/daily';
import { dailyDeck } from '../../game/modes/poker/decks';
import { EMPTY_META, POKER_META_KEY, POKER_RUN_KEY } from '../../game/modes/poker/meta';
import { DAILY_POOL } from '../../game/modes/poker/state';
import { ROUNDS } from '../../game/modes/poker/targets';
import type { PokerState } from '../../game/modes/poker/types';
import { MODES_COINS_KEY } from '../../game/modes/rewards';
import { readJournal } from '../../game/progress/store';
import {
  dealt,
  hear,
  inShop,
  loaders,
  lost,
  nearly,
  save,
  saveDaily,
  savedMeta,
} from './page.testing';
import { PokerAssets } from './poker-assets';
import { PokerService } from './poker.service';

const DAY = '2027-01-15';
const NEXT = '2027-01-16';
const DECK = dailyDeck(DAY);
/** The next hand of one card ends the run with this many rounds won. */
const last = (won: number): PokerState => {
  const over = { deckId: DECK, hands: 1 };
  return won === ROUNDS
    ? nearly({ ...over, round: ROUNDS })
    : dealt({ ...over, round: won + 1 }, dailySeed(DAY));
};
const HAND = { t: 'play', at: [0] } as const;

describe('the Daily Dex Poker of the page', () => {
  let stubs: ReturnType<typeof loaders>;
  const at = (time: string) => vi.setSystemTime(new Date(time));
  beforeEach(() => {
    localStorage.clear();
    stubs = loaders();
    vi.useFakeTimers({ toFake: ['Date'] });
    at(`${DAY}T12:00:00Z`);
  });
  afterEach(() => vi.useRealTimers());

  /** A page load: everything but the storage is new. */
  const open = async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [PokerAssets, PokerService, ...stubs.providers] });
    const poker = TestBed.inject(PokerService);
    TestBed.tick();
    await poker.load();
    return poker;
  };
  const coins = () => TestBed.inject(ModesStore).coins();
  const booked = () => TestBed.inject(ModesStore).daily('poker');
  const diary = () => readJournal(appStore).days.map(({ d, acts }) => [d, ...acts]);

  /** The browser refuses to save these keys until the returned function is called. */
  const refuse = (...keys: string[]) => {
    const real = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
      if (keys.some((one) => key === `pv:${one}`)) throw new Error('quota');
      real(key, value);
    });
    return () => spy.mockRestore();
  };

  it('is the same run for everybody: the deck of the day, stake 1 and all charms', async () => {
    const poker = await open();
    expect(poker.daily()).toMatchObject({ state: 'open', deckId: DECK, streak: 0, run: null });
    expect(await poker.startDaily()).toBe('started');
    const mine = poker.run()!;
    expect(mine).toMatchObject({ seed: `poker:${DAY}`, day: DAY });
    expect(mine.state).toMatchObject({ deckId: DECK, stake: 1, pool: DAILY_POOL, cleared: 0 });
    expect(poker.daily()).toMatchObject({ state: 'running', streak: 1 });
    expect(booked()).toMatchObject({ key: DAY, finished: false });
    // Pressed again, also after a reload, it is the same run.
    const later = await open();
    expect(await later.startDaily()).toBe('started');
    expect(later.state()).toEqual(mine.state);
    expect(booked().days).toBe(1);
    // Somebody who has won a lot gets the same one.
    localStorage.clear();
    appStore.write(POKER_META_KEY, { ...EMPTY_META, rounds: 400 });
    const other = await open();
    await other.startDaily();
    expect(other.state()).toEqual(mine.state);
  });

  it.each([
    [0, 0],
    [4, 0],
    [5, 30],
    [9, 30],
    [10, 60],
    [14, 60],
    [15, 100],
  ])('pays %i rounds with %i coins, once', async (won, due) => {
    saveDaily(DAY, last(won));
    const poker = await open();
    await poker.dispatch(HAND);
    expect(poker.state()).toMatchObject({ phase: 'end', cleared: won });
    expect(poker.payout()).toEqual({ day: DAY, due, granted: due });
    expect(coins()).toBe(due);
    expect(poker.daily()).toMatchObject({ state: 'done', rounds: won, streak: 1 });
    expect(diary()).toEqual([[DAY, 'poker']]);
    hear();
    await poker.load();
    const later = await open();
    expect(await later.startDaily()).toBe('started');
    expect(later.state()!.phase).toBe('end');
    expect(coins()).toBe(due);
    expect(savedMeta()).toMatchObject({ runs: 1, rounds: won });
  });

  it('pays nothing after giving up, and the day is used', async () => {
    saveDaily(DAY, dealt({ deckId: DECK, round: 12 }));
    const poker = await open();
    await poker.dispatch({ t: 'quit' });
    expect(poker.payout()).toEqual({ day: DAY, due: 0, granted: 0 });
    expect(coins()).toBe(0);
    expect(diary()).toEqual([]);
    expect(poker.daily()).toMatchObject({ state: 'done', rounds: 11 });
    expect(savedMeta()).toMatchObject({ runs: 1, rounds: 11 });
  });

  it('gives only what the daily limit of all modes leaves, and says so before', async () => {
    appStore.write(MODES_COINS_KEY, { total: 500, day: DAY, today: 130, milestones: {} });
    saveDaily(DAY, last(15));
    const poker = await open();
    expect(poker.coinsLeft()).toBe(20);
    await poker.dispatch(HAND);
    expect(poker.payout()).toMatchObject({ due: 100, granted: 20 });
    expect(coins()).toBe(520);
    expect(poker.coinsLeft()).toBe(0);
    // The limit is one of the day.
    at(`${NEXT}T00:05:00Z`);
    poker.refresh();
    expect(poker.coinsLeft()).toBe(100);
  });

  it('pays nothing for a free run, which the diary notes all the same', async () => {
    save(nearly({ round: ROUNDS }));
    const poker = await open();
    await poker.dispatch(HAND);
    expect(poker.payout()).toBeNull();
    expect(coins()).toBe(0);
    expect(diary()).toEqual([[DAY, 'poker']]);
    expect(poker.daily().state).toBe('open');
  });

  it('can be finished after midnight for its own day, before the next one', async () => {
    saveDaily(DAY, last(10));
    const poker = await open();
    expect(poker.overdue()).toBe(false);
    at(`${NEXT}T00:05:00Z`);
    poker.refresh();
    expect(poker.overdue()).toBe(true);
    expect(poker.daily()).toMatchObject({ state: 'open', run: null, streak: 1 });
    await poker.dispatch(HAND);
    expect(poker.payout()).toMatchObject({ day: DAY, granted: 60 });
    expect(booked()).toMatchObject({ key: DAY, result: 10, finished: true });
    // The diary says when it was finished.
    expect(diary()).toEqual([[NEXT, 'poker']]);
    expect(await poker.startDaily()).toBe('started');
    expect(poker.daily()).toMatchObject({ state: 'running', streak: 2 });
    expect(poker.payout()).toBeNull();
  });

  it('closes an open one of yesterday with its rounds, without coins', async () => {
    saveDaily(DAY, dealt({ deckId: DECK, round: 8, bestHand: 1200 }));
    at(`${NEXT}T09:00:00Z`);
    const poker = await open();
    expect(await poker.startDaily()).toBe('started');
    expect(booked()).toMatchObject({ key: NEXT, finished: false, best: 7, streak: 2 });
    expect(coins()).toBe(0);
    expect(diary()).toEqual([]);
    expect(savedMeta()).toMatchObject({ settled: `poker:${DAY}`, runs: 0, rounds: 7 });
  });

  describe.each([
    ['its rounds', POKER_META_KEY],
    ['the end of its day', POKER_DAILY_KEY],
  ])('while the browser refuses to save %s', (_, key) => {
    it('the one of yesterday stays and is paid at its end', async () => {
      saveDaily(DAY, last(15));
      at(`${NEXT}T09:00:00Z`);
      const poker = await open();
      const back = refuse(key);
      expect(await poker.startDaily()).toBe('blocked');
      back();
      expect(poker.run()!.day).toBe(DAY);
      expect(booked()).toMatchObject({ key: DAY, finished: false });
      expect(poker.overdue()).toBe(true);
      const later = await open();
      expect(later.overdue()).toBe(true);
      await later.dispatch(HAND);
      expect(later.payout()).toEqual({ day: DAY, due: 100, granted: 100 });
    });

    it('a free run does not take the place of the one of today', async () => {
      saveDaily(DAY, last(15));
      const poker = await open();
      const back = refuse(key);
      expect(await poker.start('meadow')).toBe('blocked');
      back();
      expect(poker.daily()).toMatchObject({ state: 'running', run: { day: DAY } });
      const later = await open();
      expect(later.daily().state).toBe('running');
      await later.dispatch(HAND);
      expect(coins()).toBe(100);
      expect(savedMeta()).toMatchObject({ runs: 1, rounds: 15 });
    });
  });

  it('stays used when a free run replaces it, with its rounds and without coins', async () => {
    saveDaily(DAY, inShop({}, { deckId: DECK, round: 6 }));
    const poker = await open();
    expect(await poker.start('tide')).toBe('started');
    expect(poker.daily()).toMatchObject({ state: 'done', rounds: 6, run: null });
    expect(coins()).toBe(0);
    expect(diary()).toEqual([]);
    const { seed } = poker.run()!;
    expect(await poker.startDaily()).toBe('blocked');
    expect(poker.run()!.seed).toBe(seed);
  });

  it('leaves no second try when a free run replaces it, wherever the tab dies', async () => {
    saveDaily(DAY, inShop({}, { deckId: DECK, round: 6 }));
    const poker = await open();
    const steps: Record<string, string>[] = [];
    const real = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
      real(key, value);
      steps.push({ ...localStorage });
    });
    expect(await poker.start('tide')).toBe('started');
    spy.mockRestore();
    // The day, the new run, the progress.
    expect(steps.length).toBeGreaterThanOrEqual(3);
    for (const step of steps) {
      localStorage.clear();
      for (const [key, value] of Object.entries(step)) localStorage.setItem(key, value);
      const later = await open();
      expect(later.daily()).toMatchObject({ state: 'done', rounds: 6 });
      await later.startDaily();
      // Whatever the slot has, it is not the run of the day from its beginning.
      expect([later.run()!.day, later.state()!.round]).not.toEqual([DAY, 1]);
      expect(booked()).toMatchObject({ key: DAY, finished: true, days: 1 });
      expect(coins()).toBe(0);
    }
  });

  it('gives an open free run up only once the daily one is saved', async () => {
    save(dealt({ round: 5 }));
    const poker = await open();
    const back = refuse(POKER_RUN_KEY);
    expect(await poker.startDaily()).toBe('blocked');
    expect(poker.run()!.seed).toBe('poker:free:test');
    back();
    // The day is booked, and its lost run is built again.
    expect(poker.daily().state).toBe('open');
    expect(await poker.startDaily()).toBe('started');
    expect(booked().days).toBe(1);
    expect(savedMeta()).toMatchObject({ settled: 'poker:free:test', runs: 0, rounds: 4 });
  });

  it('is recorded after a crash between the coins and the progress, but not paid again', async () => {
    saveDaily(DAY, last(15));
    const poker = await open();
    const back = refuse(POKER_META_KEY);
    await poker.dispatch(HAND);
    expect(coins()).toBe(100);
    expect(savedMeta()).toBeNull();
    back();
    const later = await open();
    expect(later.payout()).toBeNull();
    expect(savedMeta()).toMatchObject({ runs: 1, rounds: 15, settled: `poker:${DAY}` });
    expect(later.daily().state).toBe('done');
    expect(coins()).toBe(100);
    expect(diary()).toEqual([[DAY, 'poker']]);
  });

  it.each([
    ['that the day is over', POKER_DAILY_KEY],
    ['the coins', MODES_COINS_KEY],
  ])('is paid later when the browser refused to save %s', async (_, key) => {
    saveDaily(DAY, last(10));
    const poker = await open();
    const back = refuse(key);
    await poker.dispatch(HAND);
    expect(poker.payout()).toEqual({ day: DAY, due: 60, granted: 0, unsaved: true });
    expect(coins()).toBe(0);
    expect(savedMeta()).toBeNull();
    expect(diary()).toEqual([]);
    // Nothing may take its place meanwhile, for the slot is all that knows of it.
    expect(await poker.start('meadow')).toBe('blocked');
    back();
    const later = await open();
    expect(later.payout()).toEqual({ day: DAY, due: 60, granted: 60 });
    expect(savedMeta()).toMatchObject({ runs: 1 });
    expect(diary()).toEqual([[DAY, 'poker']]);
    expect((await open()).payout()).toBeNull();
    expect(coins()).toBe(60);
  });

  describe('when the record of the day is damaged but the run is not', () => {
    const DAMAGED = { key: 'x', result: -1 };

    it.each([
      ['damaged', DAMAGED, 1],
      ['of an earlier day', { key: '2027-01-14', result: 3, finished: true, streak: 4 }, 5],
    ])('books the day again and pays the open run (%s)', async (_, record, streak) => {
      saveDaily(DAY, last(10));
      appStore.write(POKER_DAILY_KEY, record);
      const poker = await open();
      expect(poker.daily()).toMatchObject({ state: 'running', streak });
      await poker.dispatch(HAND);
      expect(poker.payout()).toEqual({ day: DAY, due: 60, granted: 60 });
      expect(booked()).toMatchObject({ key: DAY, result: 10, finished: true });
    });

    it('gives no second try to a run that is given up', async () => {
      saveDaily(DAY, dealt({ deckId: DECK, round: 8 }));
      const poker = await open();
      appStore.write(POKER_DAILY_KEY, DAMAGED);
      expect(await poker.start('meadow')).toBe('started');
      expect(poker.daily()).toMatchObject({ state: 'done', rounds: 7 });
      expect(coins()).toBe(0);
    });

    it('is done and not paid again when the run was recorded before', async () => {
      saveDaily(DAY, last(15));
      await (await open()).dispatch(HAND);
      appStore.write(POKER_DAILY_KEY, DAMAGED);
      const later = await open();
      expect(later.daily()).toMatchObject({ state: 'done', rounds: 15 });
      expect(coins()).toBe(100);
      expect(savedMeta()).toMatchObject({ runs: 1 });
    });
  });

  it('is not used up when the cards cannot be loaded', async () => {
    stubs.traits.mockRejectedValueOnce(new Error('offline'));
    const poker = await open();
    stubs.traits.mockRejectedValueOnce(new Error('offline'));
    expect(await poker.startDaily()).toBe('offline');
    expect(booked().key).toBeNull();
    expect(await poker.startDaily()).toBe('started');
  });

  it('takes over the run of the day that another tab has started and played', async () => {
    const poker = await open();
    saveDaily(DAY, dealt({ deckId: DECK, round: 4, rev: 9 }));
    expect(await poker.startDaily()).toBe('started');
    expect(poker.state()).toMatchObject({ round: 4, rev: 9 });
    // The other tab dies before it has recorded the end: whoever looks next does, once.
    save(lost({ deckId: DECK, round: 11, rev: 30 }, dailySeed(DAY)), dailySeed(DAY), DAY);
    hear();
    await poker.load();
    expect(coins()).toBe(60);
    hear();
    expect((await open()).daily()).toMatchObject({ state: 'done', rounds: 10 });
    expect(coins()).toBe(60);
  });
});
