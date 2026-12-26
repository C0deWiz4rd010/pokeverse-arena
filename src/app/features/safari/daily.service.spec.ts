/** The scored run of a day: booking, coins, midnight and what a crash or another start does to it. */
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ModesStore } from '../../core/modes/modes.store';
import { appStore } from '../../core/storage/envelope-store';
import { EMPTY_SAFARI_META, SAFARI_META_KEY } from '../../game/modes/safari/meta';
import { SAFARI_DAILY_KEY } from '../../game/modes/safari/daily';
import { MODES_COINS_KEY } from '../../game/modes/rewards';
import { EASY, PIKACHU, stateOf } from '../../game/modes/safari/safari.testing';
import type { Catch, SafariState } from '../../game/modes/safari/types';
import { readJournal } from '../../game/progress/store';
import { hear, loaders, save, saveDaily } from './page.testing';
import { SafariService } from './safari.service';

const DAY = '2027-01-15';
const NEXT = '2027-01-16';
const DONE: Catch[] = [
  { id: EASY, p: 30, a: 1 },
  { id: PIKACHU, p: 48, a: 2 },
];
/** At camp with this many safe points, so that `end` finishes the run with them. */
const camped = (banked: number): SafariState =>
  stateOf({ walks: 9, steps: 9, camps: 1, banked, done: DONE });

describe('the daily Safari of the page', () => {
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
    TestBed.configureTestingModule({ providers: [SafariService, ...stubs.providers] });
    const safari = TestBed.inject(SafariService);
    TestBed.tick();
    await safari.load();
    return safari;
  };
  const coins = () => TestBed.inject(ModesStore).coins();
  const booked = () => TestBed.inject(ModesStore).daily('safari');
  const diary = () => readJournal(appStore).days.map(({ d, acts }) => [d, ...acts]);
  const runs = () => appStore.read(SAFARI_META_KEY, EMPTY_SAFARI_META, (v) => v as never).runs;

  /** The browser refuses to save these keys until the returned function is called. */
  const refuse = (...keys: string[]) => {
    const real = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
      if (keys.some((one) => key === `pv:${one}`)) throw new Error('quota');
      real(key, value);
    });
    return () => spy.mockRestore();
  };

  it('is the same run for everybody, on rank 1 and without equipment', async () => {
    // Whoever has earned a lot starts it like a beginner.
    appStore.write(SAFARI_META_KEY, { ...EMPTY_SAFARI_META, stars: 60, rank: 5 });
    const safari = await open();
    const { region } = safari.daily();
    expect(safari.daily()).toMatchObject({ state: 'open', streak: 0, run: null });
    expect(await safari.startDaily()).toBe('started');
    expect(safari.run()).toMatchObject({ seed: `safari:${DAY}`, day: DAY });
    expect(safari.state()).toMatchObject({ region, rank: 1, kit: 0, balls: 20, bait: 4 });
    expect(safari.daily()).toMatchObject({ state: 'running', streak: 1 });
    expect(booked()).toMatchObject({ key: DAY, finished: false });
    // Pressed again, also after a reload, it is the same run.
    const { state } = safari.run()!;
    const later = await open();
    expect(await later.startDaily()).toBe('started');
    expect(later.state()).toEqual(state);
    expect(booked().days).toBe(1);
  });

  it.each([
    [900, 70],
    [650, 60],
    [120, 40],
    [0, 0],
  ])('pays %i points with %i coins, once', async (banked, due) => {
    saveDaily(DAY, banked ? camped(banked) : stateOf({ walks: 9, steps: 9 }));
    const safari = await open();
    await safari.dispatch({ t: 'end' });
    expect(safari.payout()).toEqual({ day: DAY, due, granted: due });
    expect(coins()).toBe(due);
    expect(safari.daily()).toMatchObject({ state: 'done', points: banked, streak: 1 });
    expect(diary()).toEqual([[DAY, 'safari']]);
    hear();
    await safari.load();
    const later = await open();
    expect(await later.startDaily()).toBe('started');
    expect(later.state()!.phase).toBe('end');
    expect(coins()).toBe(due);
    expect(runs()).toBe(1);
  });

  it('gives only what the daily limit of all modes leaves', async () => {
    appStore.write(MODES_COINS_KEY, { total: 500, day: DAY, today: 130, milestones: {} });
    saveDaily(DAY, camped(900));
    const safari = await open();
    await safari.dispatch({ t: 'end' });
    expect(safari.payout()).toMatchObject({ due: 70, granted: 20 });
    expect(coins()).toBe(520);
  });

  it('pays nothing for a free run, which the diary notes all the same', async () => {
    save(camped(900));
    const safari = await open();
    await safari.dispatch({ t: 'end' });
    expect(safari.payout()).toBeNull();
    expect(coins()).toBe(0);
    expect(diary()).toEqual([[DAY, 'safari']]);
    expect(safari.daily().state).toBe('open');
  });

  it('can be finished after midnight for its own day, before the next one', async () => {
    saveDaily(DAY, camped(700));
    const safari = await open();
    expect(safari.overdue()).toBe(false);
    at(`${NEXT}T00:05:00Z`);
    safari.refresh();
    expect(safari.overdue()).toBe(true);
    expect(safari.daily()).toMatchObject({ state: 'open', run: null, streak: 1 });
    await safari.dispatch({ t: 'end' });
    expect(safari.payout()).toMatchObject({ day: DAY, granted: 60 });
    expect(booked()).toMatchObject({ key: DAY, result: 700, finished: true });
    // The diary says when it was finished.
    expect(diary()).toEqual([[NEXT, 'safari']]);
    expect(await safari.startDaily()).toBe('started');
    expect(safari.daily()).toMatchObject({ state: 'running', streak: 2 });
    expect(safari.payout()).toBeNull();
  });

  it('closes an open one of yesterday with what was safe, without coins', async () => {
    saveDaily(DAY, camped(700));
    at(`${NEXT}T09:00:00Z`);
    const safari = await open();
    expect(await safari.startDaily()).toBe('started');
    expect(booked()).toMatchObject({ key: NEXT, finished: false, best: 700, streak: 2 });
    expect(coins()).toBe(0);
    expect(diary()).toEqual([]);
    expect(safari.meta()).toMatchObject({ settled: `safari:${DAY}`, runs: 0, stars: 0 });
  });

  describe.each([
    ['its points', SAFARI_META_KEY],
    ['the end of its day', SAFARI_DAILY_KEY],
  ])('while the browser refuses to save %s', (_, key) => {
    it('the one of yesterday stays and is paid at its end', async () => {
      saveDaily(DAY, camped(900));
      at(`${NEXT}T09:00:00Z`);
      const safari = await open();
      const back = refuse(key);
      expect(await safari.startDaily()).toBe('blocked');
      back();
      expect(booked()).toMatchObject({ key: DAY, finished: false });
      expect(safari.overdue()).toBe(true);
      const later = await open();
      await later.dispatch({ t: 'end' });
      expect(later.payout()).toEqual({ day: DAY, due: 70, granted: 70 });
    });

    it('a free run does not take the place of the one of today', async () => {
      saveDaily(DAY, camped(900));
      const safari = await open();
      const back = refuse(key);
      expect(await safari.start('johto')).toBe('blocked');
      back();
      expect(safari.daily().state).toBe('running');
      await safari.dispatch({ t: 'end' });
      expect(coins()).toBe(70);
      expect(runs()).toBe(1);
    });
  });

  it('stays used when a free run replaces it, with its safe points and without coins', async () => {
    saveDaily(DAY, camped(500));
    const safari = await open();
    expect(await safari.start('johto')).toBe('started');
    expect(safari.daily()).toMatchObject({ state: 'done', points: 500, run: null });
    expect(coins()).toBe(0);
    expect(diary()).toEqual([]);
    const { seed } = safari.run()!;
    expect(await safari.startDaily()).toBe('blocked');
    expect(safari.run()!.seed).toBe(seed);
  });

  it('gives an open free run up only once the daily one is saved', async () => {
    save(camped(500));
    const safari = await open();
    const free = refuse('modes:safari:run');
    expect(await safari.startDaily()).toBe('blocked');
    expect(safari.run()!.seed).toBe('safari:free:test');
    free();
    // The day is booked, and its lost run is built again.
    expect(safari.daily().state).toBe('open');
    expect(await safari.startDaily()).toBe('started');
    expect(booked().days).toBe(1);
    expect(safari.meta()).toMatchObject({ settled: 'safari:free:test', runs: 0 });
  });

  it('is recorded after a crash between the coins and the progress, but not paid again', async () => {
    saveDaily(DAY, camped(900));
    const safari = await open();
    const back = refuse(SAFARI_META_KEY);
    await safari.dispatch({ t: 'end' });
    expect(coins()).toBe(70);
    expect(runs()).toBe(0);
    back();
    const later = await open();
    expect(later.payout()).toBeNull();
    expect(later.meta()).toMatchObject({ runs: 1, stars: 3, settled: `safari:${DAY}` });
    expect(later.daily().state).toBe('done');
    expect(coins()).toBe(70);
    expect(diary()).toEqual([[DAY, 'safari']]);
  });

  it.each([
    ['that the day is over', SAFARI_DAILY_KEY],
    ['the coins', MODES_COINS_KEY],
  ])('is paid later when the browser refused to save %s', async (_, key) => {
    saveDaily(DAY, camped(900));
    const safari = await open();
    const back = refuse(key);
    await safari.dispatch({ t: 'end' });
    expect(safari.payout()).toEqual({ day: DAY, due: 70, granted: 0, unsaved: true });
    expect(coins()).toBe(0);
    expect(runs()).toBe(0);
    back();
    await safari.load();
    expect(safari.payout()).toEqual({ day: DAY, due: 70, granted: 70 });
    expect(runs()).toBe(1);
  });

  describe('when the record of the day is damaged but the run is not', () => {
    const DAMAGED = { key: 'x', result: -1 };

    it.each([
      ['damaged', DAMAGED],
      ['of an earlier day', { key: '2027-01-14', result: 300, finished: true, streak: 4 }],
    ])('books the day again and pays the open run (%s)', async (_, record) => {
      saveDaily(DAY, camped(900));
      appStore.write(SAFARI_DAILY_KEY, record);
      const safari = await open();
      expect(safari.daily()).toMatchObject({
        state: 'running',
        streak: 'streak' in record ? 5 : 1,
      });
      await safari.dispatch({ t: 'end' });
      expect(safari.payout()).toEqual({ day: DAY, due: 70, granted: 70 });
      expect(coins()).toBe(70);
      expect(safari.daily()).toMatchObject({ state: 'done', points: 900 });
      expect(booked()).toMatchObject({ key: DAY, result: 900, finished: true });
    });

    it('also when that happens while the page is open', async () => {
      saveDaily(DAY, camped(900));
      const safari = await open();
      appStore.write(SAFARI_DAILY_KEY, DAMAGED);
      await safari.dispatch({ t: 'end' });
      expect(coins()).toBe(70);
      expect(safari.daily().state).toBe('done');
    });

    it('waits with the coins while the browser refuses to book it', async () => {
      saveDaily(DAY, camped(900));
      appStore.write(SAFARI_DAILY_KEY, DAMAGED);
      const back = refuse(SAFARI_DAILY_KEY);
      const safari = await open();
      await safari.dispatch({ t: 'end' });
      expect(coins()).toBe(0);
      expect(runs()).toBe(0);
      back();
      await safari.load();
      expect(coins()).toBe(70);
      expect(runs()).toBe(1);
    });

    it('gives no second try to a run that is given up', async () => {
      saveDaily(DAY, camped(500));
      const safari = await open();
      appStore.write(SAFARI_DAILY_KEY, DAMAGED);
      expect(await safari.start('johto')).toBe('started');
      expect(safari.daily()).toMatchObject({ state: 'done', points: 500 });
      expect(coins()).toBe(0);
    });

    it('knows an open run of yesterday as overdue and pays it', async () => {
      saveDaily(DAY, camped(700));
      appStore.write(SAFARI_DAILY_KEY, DAMAGED);
      at(`${NEXT}T09:00:00Z`);
      const safari = await open();
      expect(safari.overdue()).toBe(true);
      await safari.dispatch({ t: 'end' });
      expect(safari.payout()).toMatchObject({ day: DAY, granted: 60 });
    });

    it('is done and not paid again when the run was recorded before', async () => {
      saveDaily(DAY, camped(900));
      await (await open()).dispatch({ t: 'end' });
      appStore.write(SAFARI_DAILY_KEY, DAMAGED);
      const later = await open();
      expect(later.daily()).toMatchObject({ state: 'done', points: 900 });
      expect(coins()).toBe(70);
      expect(runs()).toBe(1);
    });
  });

  it('is not open any more when only the last save of its run was refused', async () => {
    saveDaily(DAY, camped(500));
    const safari = await open();
    const back = refuse('modes:safari:run');
    await safari.dispatch({ t: 'end' });
    expect(safari.daily().run!.phase).toBe('end');
    back();
    // The slot still has the run before its end, but it is recorded and paid.
    const later = await open();
    expect(later.state()!.phase).not.toBe('end');
    expect(later.open()).toBeNull();
    expect(later.daily()).toMatchObject({ state: 'done', points: 500, run: null });
    expect(await later.start('johto')).toBe('started');
    expect(later.open()).not.toBeNull();
    expect(coins()).toBe(50);
    expect(runs()).toBe(1);
  });

  it('is not used up when its region cannot be loaded', async () => {
    const safari = await open();
    stubs.region.mockRejectedValueOnce(new Error('offline'));
    expect(await safari.startDaily()).toBe('offline');
    expect(booked().key).toBeNull();
    expect(await safari.startDaily()).toBe('started');
  });

  it('takes over the run that another tab started while the region was loading', async () => {
    const safari = await open();
    const { region } = safari.daily();
    let arrive!: () => void;
    const shipped = await stubs.region(region);
    stubs.region.mockImplementationOnce(
      () => new Promise((done) => (arrive = () => done(shipped))),
    );
    const result = safari.startDaily();
    saveDaily(DAY, stateOf({ walks: 4, steps: 26 }));
    hear();
    arrive();
    expect(await result).toBe('started');
    expect(safari.state()!.walks).toBe(4);
  });
});
