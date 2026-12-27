/** The scored run of a day: booking, coins, midnight and what a crash or another start does to it. */
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ModesStore } from '../../core/modes/modes.store';
import { appStore } from '../../core/storage/envelope-store';
import { HATCHERY_DAILY_KEY, dailySeed } from '../../game/modes/hatchery/daily';
import { FAMILY, animal, order } from '../../game/modes/hatchery/hatchery.testing';
import {
  EMPTY_HATCHERY_META,
  HATCHERY_META_KEY,
  HATCHERY_RUN_KEY,
} from '../../game/modes/hatchery/meta';
import { BIG } from '../../game/modes/hatchery/order';
import type { HatcheryState } from '../../game/modes/hatchery/types';
import { MODES_COINS_KEY } from '../../game/modes/rewards';
import { readJournal } from '../../game/progress/store';
import { HatcheryAssets } from './hatchery-assets';
import { HatcheryService } from './hatchery.service';
import { SEED, hear, inRun, loaders, save, saveDaily, savedMeta, savedRun } from './page.testing';

const DAY = '2027-01-15';
const NEXT = '2027-01-16';

const gave = (no: number, kind: 0 | typeof BIG): HatcheryState['delivered'][number] => ({
  order: order('pikachu', [], { no, kind }),
  animal: animal('pikachu', 'm', [], { id: 90 + no, gen: 1 }),
  points: 100,
});
const ONE = [gave(1, 0)];
const ALL = [gave(1, 0), gave(2, BIG)];
/** The closing day of six weeks: only `finish` is left. */
const closing = (points: number, delivered = ONE, over: Partial<HatcheryState> = {}) =>
  inRun(FAMILY, [], {
    ...{ weeks: 6, week: 7, phase: 'closing', nextId: 200, orderNo: 3 },
    ...{ points, delivered },
    ...over,
  });
const early = (over: Partial<HatcheryState> = {}) =>
  inRun(FAMILY, [], { weeks: 6, week: 2, points: 100, delivered: ONE, nextId: 200, ...over });
const FINISH = { t: 'finish' } as const;

describe('the Daily Hatchery of the page', () => {
  let stubs: ReturnType<typeof loaders>;
  const at = (time: string) => vi.setSystemTime(new Date(time));
  beforeEach(() => {
    localStorage.clear();
    stubs = loaders();
    vi.useFakeTimers({ toFake: ['Date'] });
    at(`${DAY}T12:00:00Z`);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  /** A page load: everything but the storage is new. */
  const open = async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [HatcheryAssets, HatcheryService, ...stubs.providers],
    });
    const hatchery = TestBed.inject(HatcheryService);
    TestBed.tick();
    await hatchery.load();
    return hatchery;
  };
  const coins = () => TestBed.inject(ModesStore).coins();
  const booked = () => TestBed.inject(ModesStore).daily('hatchery');
  const diary = () => readJournal(appStore).days.flatMap(({ d, acts }) => acts.map((a) => [d, a]));

  /** The browser refuses to save these keys until the returned function is called. */
  const refuse = (...keys: string[]) => {
    const real = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
      if (keys.some((one) => key === `pv:${one}`)) throw new Error('quota');
      real(key, value);
    });
    return () => spy.mockRestore();
  };

  it('is the same run for everybody: six weeks, six animals, no gift and no heir', async () => {
    const hatchery = await open();
    expect(hatchery.daily()).toEqual({ state: 'open', run: null, points: 0, streak: 0 });
    expect(await hatchery.startDaily()).toBe('started');
    const mine = hatchery.run()!;
    expect(mine).toMatchObject({ seed: `hatchery:${DAY}`, day: DAY });
    expect(mine.state).toMatchObject({ weeks: 6, week: 1, phase: 'week', heir: null });
    expect(mine.state.stable).toHaveLength(6);
    expect(hatchery.daily()).toMatchObject({ state: 'running', streak: 1 });
    expect(booked()).toMatchObject({ key: DAY, finished: false });
    // Pressed again, also after a reload, it is the same run.
    const later = await open();
    expect(await later.startDaily()).toBe('started');
    expect(savedRun()!.state).toEqual(mine.state);
    expect(booked().days).toBe(1);
    // Somebody whose reputation opens every gift gets the same one.
    localStorage.clear();
    appStore.write(HATCHERY_META_KEY, { ...EMPTY_HATCHERY_META, points: 30_000 });
    const other = await open();
    await other.startDaily();
    expect(savedRun()!.state).toEqual(mine.state);
  });

  it.each([
    ['nothing delivered', 0, [], 0],
    ['no star', 399, ONE, 40],
    ['one star', 400, ONE, 50],
    ['two stars', 650, ONE, 60],
    ['two stars and the big order', 999, ALL, 70],
    ['three stars', 1000, ONE, 70],
    ['three stars and the big order', 1000, ALL, 80],
  ])('pays a run with %s, once', async (_, points, delivered, due) => {
    saveDaily(DAY, closing(points, delivered));
    const hatchery = await open();
    await hatchery.dispatch(FINISH);
    expect(hatchery.payout()).toEqual({ day: DAY, due, granted: due });
    expect(coins()).toBe(due);
    expect(hatchery.daily()).toMatchObject({ state: 'done', points, streak: 1 });
    // Without a delivery nothing was done that the diary could tell.
    expect(diary()).toEqual(due ? [[DAY, 'hatchery']] : []);
    hear();
    await hatchery.load();
    const later = await open();
    expect(await later.startDaily()).toBe('started');
    expect(later.state()!.phase).toBe('end');
    expect(coins()).toBe(due);
    // Its points count for the reputation like those of any finished run.
    expect(savedMeta()).toMatchObject({ runs: 1, points });
  });

  it('pays nothing after giving up in week 2, whatever was delivered, and the day is used', async () => {
    saveDaily(DAY, early());
    const hatchery = await open();
    await hatchery.dispatch({ t: 'end' });
    expect(hatchery.payout()).toEqual({ day: DAY, due: 0, granted: 0 });
    expect(coins()).toBe(0);
    expect(diary()).toEqual([]);
    expect(hatchery.daily()).toMatchObject({ state: 'done', points: 100 });
    expect(savedMeta()).toMatchObject({ runs: 0, points: 0, best: 0 });
    expect(booked()).toMatchObject({ finished: true, result: 100 });
  });

  it('pays nothing when a free run takes its place in week 2, and the day is used', async () => {
    saveDaily(DAY, early());
    const hatchery = await open();
    expect(await hatchery.start()).toBe('started');
    expect(hatchery.daily()).toMatchObject({ state: 'done', points: 100, run: null });
    expect(hatchery.payout()).toBeNull();
    expect(coins()).toBe(0);
    expect(diary()).toEqual([]);
    expect(savedMeta()).toMatchObject({ runs: 0, points: 0, settled: dailySeed(DAY) });
    const { seed } = hatchery.run()!;
    expect(await hatchery.startDaily()).toBe('blocked');
    expect(hatchery.run()!.seed).toBe(seed);
  });

  it('leaves no second try when a free run replaces it, wherever the tab dies', async () => {
    saveDaily(DAY, early({ week: 5, points: 450 }));
    const hatchery = await open();
    const steps: Record<string, string>[] = [];
    const real = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
      real(key, value);
      steps.push({ ...localStorage });
    });
    expect(await hatchery.start()).toBe('started');
    spy.mockRestore();
    // The day, the new run, the progress.
    expect(steps.length).toBeGreaterThanOrEqual(3);
    for (const step of steps) {
      localStorage.clear();
      for (const [key, value] of Object.entries(step)) localStorage.setItem(key, value);
      const later = await open();
      expect(later.daily()).toMatchObject({ state: 'done', points: 450 });
      await later.startDaily();
      // Whatever the slot has, it is not the run of the day from its beginning.
      expect(later.run()!.state).not.toMatchObject({ weeks: 6, week: 1 });
      expect(booked()).toMatchObject({ key: DAY, finished: true, days: 1 });
      expect(coins()).toBe(0);
    }
  });

  it('gives only what the daily limit of all modes leaves, and says so before', async () => {
    appStore.write(MODES_COINS_KEY, { total: 500, day: DAY, today: 130, milestones: {} });
    saveDaily(DAY, closing(1200, ALL));
    const hatchery = await open();
    expect(hatchery.coinsLeft()).toBe(20);
    await hatchery.dispatch(FINISH);
    expect(hatchery.payout()).toEqual({ day: DAY, due: 80, granted: 20 });
    expect(coins()).toBe(520);
    expect(hatchery.coinsLeft()).toBe(0);
    // The limit is one of the day.
    at(`${NEXT}T00:05:00Z`);
    hatchery.refresh();
    expect(hatchery.coinsLeft()).toBe(80);
  });

  it('pays nothing for a free run, which the diary notes when somebody got something', async () => {
    const free = closing(900, ONE, { weeks: 12, week: 13 });
    save(free);
    const hatchery = await open();
    await hatchery.dispatch(FINISH);
    expect(hatchery.payout()).toBeNull();
    expect(coins()).toBe(0);
    expect(diary()).toEqual([[DAY, 'hatchery']]);
    expect(hatchery.daily().state).toBe('open');
  });

  it('can be finished after midnight for its own day, before the next one', async () => {
    saveDaily(DAY, closing(700));
    const hatchery = await open();
    expect(hatchery.overdue()).toBe(false);
    at(`${NEXT}T00:05:00Z`);
    hatchery.refresh();
    expect(hatchery.overdue()).toBe(true);
    expect(hatchery.daily()).toMatchObject({ state: 'open', run: null, streak: 1 });
    await hatchery.dispatch(FINISH);
    expect(hatchery.payout()).toMatchObject({ day: DAY, granted: 60 });
    expect(booked()).toMatchObject({ key: DAY, result: 700, finished: true });
    // The diary says when it was finished.
    expect(diary()).toEqual([[NEXT, 'hatchery']]);
    expect(await hatchery.startDaily()).toBe('started');
    expect(hatchery.run()!.seed).toBe(dailySeed(NEXT));
    expect(hatchery.daily()).toMatchObject({ state: 'running', streak: 2 });
    expect(hatchery.payout()).toBeNull();
  });

  it('starts the run of the new day when midnight passes before the press', async () => {
    const hatchery = await open();
    at(`${NEXT}T00:00:01Z`);
    expect(await hatchery.startDaily()).toBe('started');
    expect(hatchery.run()).toMatchObject({ seed: dailySeed(NEXT), day: NEXT });
    expect(booked()).toMatchObject({ key: NEXT, days: 1 });
  });

  it('closes an open one of yesterday with its points, without coins', async () => {
    saveDaily(DAY, early({ week: 5, points: 450 }));
    at(`${NEXT}T09:00:00Z`);
    const hatchery = await open();
    expect(await hatchery.startDaily()).toBe('started');
    expect(booked()).toMatchObject({ key: NEXT, finished: false, best: 450, streak: 2 });
    expect(coins()).toBe(0);
    expect(diary()).toEqual([]);
    expect(savedMeta()).toMatchObject({ settled: dailySeed(DAY), runs: 0, points: 0 });
  });

  describe.each([
    ['the progress', HATCHERY_META_KEY],
    ['the end of its day', HATCHERY_DAILY_KEY],
  ])('while the browser refuses to save %s', (_, key) => {
    it('the one of yesterday stays and is paid at its end', async () => {
      saveDaily(DAY, closing(1000, ALL));
      at(`${NEXT}T09:00:00Z`);
      const hatchery = await open();
      const back = refuse(key);
      expect(await hatchery.startDaily()).toBe('blocked');
      back();
      expect(hatchery.run()!.day).toBe(DAY);
      expect(booked()).toMatchObject({ key: DAY, finished: false });
      const later = await open();
      expect(later.overdue()).toBe(true);
      await later.dispatch(FINISH);
      expect(later.payout()).toEqual({ day: DAY, due: 80, granted: 80 });
    });

    it('a free run does not take the place of the one of today', async () => {
      saveDaily(DAY, closing(1000, ALL));
      const hatchery = await open();
      const back = refuse(key);
      expect(await hatchery.start()).toBe('blocked');
      back();
      expect(hatchery.daily()).toMatchObject({ state: 'running', run: { day: DAY } });
      const later = await open();
      await later.dispatch(FINISH);
      expect(coins()).toBe(80);
      expect(savedMeta()).toMatchObject({ runs: 1, points: 1000 });
    });
  });

  it('gives an open free run up only once the daily one is saved', async () => {
    save(inRun(FAMILY, [], { week: 5, points: 300 }));
    const hatchery = await open();
    const back = refuse(HATCHERY_RUN_KEY);
    expect(await hatchery.startDaily()).toBe('blocked');
    expect(hatchery.run()!.seed).toBe(SEED);
    back();
    // The day is booked, and its lost run is built again.
    expect(hatchery.daily().state).toBe('open');
    expect(await hatchery.startDaily()).toBe('started');
    expect(booked().days).toBe(1);
    expect(savedMeta()).toMatchObject({ settled: SEED, runs: 0 });
  });

  it('is recorded after a crash between the coins and the progress, but not paid again', async () => {
    saveDaily(DAY, closing(1000, ALL));
    const hatchery = await open();
    const back = refuse(HATCHERY_META_KEY);
    await hatchery.dispatch(FINISH);
    expect(coins()).toBe(80);
    expect(hatchery.isUnsaved()).toBe(true);
    expect(savedMeta()?.settled ?? null).toBeNull();
    back();
    const later = await open();
    expect(later.payout()).toBeNull();
    expect(savedMeta()).toMatchObject({ runs: 1, points: 1000, big: 1, settled: dailySeed(DAY) });
    expect(later.daily().state).toBe('done');
    expect(coins()).toBe(80);
    expect(diary()).toEqual([[DAY, 'hatchery']]);
  });

  /** What the storage holds after each write of the end of a run, as a tab leaves it that dies. */
  it('never pays twice and only ever loses its coins, wherever the tab dies', async () => {
    saveDaily(DAY, closing(1000, ALL));
    const hatchery = await open();
    const steps: Record<string, string>[] = [];
    const real = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
      real(key, value);
      steps.push({ ...localStorage });
    });
    await hatchery.dispatch(FINISH);
    spy.mockRestore();
    // The run, the day, the coins, the diary, the progress.
    expect(steps.length).toBeGreaterThanOrEqual(5);
    const paid: number[] = [];
    for (const step of steps) {
      localStorage.clear();
      for (const [key, value] of Object.entries(step)) localStorage.setItem(key, value);
      await open();
      await open();
      paid.push(coins());
      expect(booked()).toMatchObject({ key: DAY, result: 1000, finished: true });
      expect(savedMeta()).toMatchObject({ runs: 1, points: 1000, settled: dailySeed(DAY) });
      expect(diary()).toEqual([[DAY, 'hatchery']]);
    }
    // Only between the end of the day and the coins they are lost: the other way round pays twice.
    expect(paid.filter((sum) => sum !== 80)).toEqual([0]);
  });

  it.each([
    ['that the day is over', HATCHERY_DAILY_KEY],
    ['the coins', MODES_COINS_KEY],
  ])('is paid later when the browser refused to save %s', async (_, key) => {
    saveDaily(DAY, closing(700));
    const hatchery = await open();
    const back = refuse(key);
    await hatchery.dispatch(FINISH);
    expect(hatchery.payout()).toEqual({ day: DAY, due: 60, granted: 0, unsaved: true });
    expect(coins()).toBe(0);
    expect(savedMeta()?.settled ?? null).toBeNull();
    expect(diary()).toEqual([]);
    // Nothing may take its place meanwhile, for the slot is all that knows of it.
    expect(await hatchery.start()).toBe('blocked');
    back();
    // The player comes back to the tab, which has never been closed.
    hatchery.refresh();
    await vi.waitFor(() => expect(coins()).toBe(60));
    expect(hatchery.payout()).toEqual({ day: DAY, due: 60, granted: 60 });
    expect(savedMeta()).toMatchObject({ runs: 1, points: 700 });
    expect(diary()).toEqual([[DAY, 'hatchery']]);
    expect((await open()).payout()).toBeNull();
    expect(coins()).toBe(60);
  });

  describe('when the record of the day is damaged but the run is not', () => {
    const DAMAGED = { key: 'x', result: -1 };

    it.each([
      ['damaged', DAMAGED, 1],
      ['of an earlier day', { key: '2027-01-14', result: 3, finished: true, streak: 4 }, 5],
    ])('books the day again and pays the open run (%s)', async (_, record, streak) => {
      saveDaily(DAY, closing(700));
      appStore.write(HATCHERY_DAILY_KEY, record);
      const hatchery = await open();
      expect(hatchery.daily()).toMatchObject({ state: 'running', streak });
      await hatchery.dispatch(FINISH);
      expect(hatchery.payout()).toEqual({ day: DAY, due: 60, granted: 60 });
      expect(booked()).toMatchObject({ key: DAY, result: 700, finished: true });
    });

    it('gives no second try to a run that is replaced', async () => {
      saveDaily(DAY, early());
      const hatchery = await open();
      appStore.write(HATCHERY_DAILY_KEY, DAMAGED);
      expect(await hatchery.start()).toBe('started');
      expect(hatchery.daily()).toMatchObject({ state: 'done', points: 100 });
      expect(coins()).toBe(0);
    });

    it('is done and not paid again when the run was recorded before', async () => {
      saveDaily(DAY, closing(1000, ALL));
      await (await open()).dispatch(FINISH);
      appStore.write(HATCHERY_DAILY_KEY, DAMAGED);
      const later = await open();
      expect(later.daily()).toMatchObject({ state: 'done', points: 1000 });
      expect(coins()).toBe(80);
      expect(savedMeta()).toMatchObject({ runs: 1 });
    });
  });

  it('is not used up when the data cannot be loaded', async () => {
    stubs.breeding.mockRejectedValueOnce(new Error('offline'));
    const hatchery = await open();
    stubs.breeding.mockRejectedValueOnce(new Error('offline'));
    expect(await hatchery.startDaily()).toBe('offline');
    expect(booked().key).toBeNull();
    expect(await hatchery.startDaily()).toBe('started');
  });

  it('takes over the run of the day that another tab has started and played', async () => {
    const hatchery = await open();
    saveDaily(DAY, early({ week: 4, rev: 9 }));
    expect(await hatchery.startDaily()).toBe('started');
    expect(savedRun()!.state).toMatchObject({ week: 4, rev: 9 });
    // The other tab dies before it has recorded the end: whoever looks next does, once.
    const over = closing(700, ONE, { phase: 'end', closed: true, rev: 30 });
    save(over, dailySeed(DAY), DAY);
    hear();
    await hatchery.load();
    expect(coins()).toBe(60);
    hear();
    expect((await open()).daily()).toMatchObject({ state: 'done', points: 700 });
    expect(coins()).toBe(60);
  });
});
