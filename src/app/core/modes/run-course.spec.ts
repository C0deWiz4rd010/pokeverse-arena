import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appStore } from '../storage/envelope-store';
import {
  COINS,
  CounterTab,
  GOAL,
  LOCK,
  MODE,
  dailyRun,
  freeRun,
  type Counter,
  type CounterMeta,
} from './counter-mode.testing';

const RUN = `pv:modes:${MODE}:run`;
const META = `pv:modes:${MODE}:meta`;
const DAILY = `pv:modes:${MODE}:daily`;
const LEDGER = 'pv:modes:coins';
const TODAY = 'safari:2026-12-23';
const FREE = 'safari:free:';

describe('RunCourse', () => {
  const tabs: CounterTab[] = [];
  /** Open the page; false = a mode that saves no free runs. */
  const open = (...options: ConstructorParameters<typeof CounterTab>) => {
    const tab = new CounterTab(...options);
    tabs.push(tab);
    return tab;
  };
  const at = (time: string) => vi.setSystemTime(new Date(time));
  /** The browser refuses to write this slot until the returned function is called. */
  const refuse = (slot: string) => {
    const write = Storage.prototype.setItem.bind(localStorage);
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
      if (key === slot) throw new DOMException('full', 'QuotaExceededError');
      write(key, value);
    });
    return () => spy.mockRestore();
  };
  /** The `storage` event the other tabs get. */
  const hear = (slot = RUN) => appStore.handleStorageEvent({ key: slot });
  const saves = () => JSON.stringify({ ...localStorage });
  const setLocks = (request: (name: string, ...rest: unknown[]) => Promise<unknown>) =>
    Object.defineProperty(navigator, 'locks', { value: { request }, configurable: true });

  beforeEach(() => {
    TestBed.resetTestingModule();
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-23T12:00:00Z');
  });

  afterEach(() => {
    for (const tab of tabs.splice(0)) tab.close();
    Reflect.deleteProperty(navigator, 'locks');
  });

  describe('a daily run', () => {
    it('books the day, saves every action and is the same after a reload in every phase', async () => {
      let tab = open();
      expect(tab.course.state()).toBeNull();
      expect(await tab.daily()).toBe('started');
      expect(tab.store.daily(MODE)).toMatchObject({ key: '2026-12-23', finished: false, days: 1 });
      for (let count = 0; count <= GOAL; count++) {
        const before = tab.course.run();
        expect(before).toMatchObject({ day: '2026-12-23', state: { rev: count, count } });
        tab.close();
        tab = open();
        expect(tab.course.run()).toEqual(before);
        await tab.course.settleStored();
        if (count < GOAL) await tab.add();
      }
      expect(tab.meta).toEqual({ settled: TODAY, runs: 1, given: [] });
      expect(tab.store.coins()).toBe(COINS);
    });

    it('hands the seed and the saved generator to the rules, so a reload rolls nothing anew', async () => {
      const straight = open();
      await straight.daily();
      await straight.add(GOAL);
      localStorage.clear();
      let tab = open();
      await tab.daily();
      for (let i = 0; i < GOAL; i++) {
        await tab.add();
        tab = open();
      }
      expect(tab.course.state()).toEqual(straight.course.state());
      expect(tab.course.state()!.seed).toBe(TODAY);
      expect(new Set(tab.course.state()!.rolls).size).toBe(GOAL);
    });

    it('consumes nothing when the data is missing', async () => {
      const tab = open();
      const before = saves();
      expect(await tab.course.startDaily(() => Promise.resolve(null))).toBe('offline');
      expect(saves()).toBe(before);
      tab.ready = false;
      expect(await tab.daily()).toBe('offline');
      expect(saves()).toBe(before);
      tab.ready = true;
      expect(await tab.daily()).toBe('started');
    });

    it('resumes the run of today instead of starting another', async () => {
      const tab = open();
      await tab.daily();
      await tab.add();
      const build = vi.fn(() => Promise.resolve(null));
      expect(await tab.course.startDaily(build)).toBe('started');
      expect(build).not.toHaveBeenCalled();
      expect(tab.shown).toBe(`${TODAY} 1`);
    });

    it('rebuilds a booked day that lost its run, without booking again', async () => {
      const tab = open();
      const restore = refuse(RUN);
      expect(await tab.daily()).toBe('blocked');
      expect(tab.store.daily(MODE).key).toBe('2026-12-23');
      expect(tab.course.run()).toBeNull();
      restore();
      expect(await open().daily()).toBe('started');
      expect(tab.store.daily(MODE).days).toBe(1);
    });

    it('does one start at a time', async () => {
      const tab = open();
      const both = [tab.daily(), tab.course.startFree(freeRun('a'))];
      expect(await Promise.all(both)).toEqual(['started', 'blocked']);
      expect(tab.slot).toBe(`${TODAY} 0`);
      // Also after a start that threw.
      at('2026-12-24T12:00:00Z');
      const broken = tab.course.startDaily(() => Promise.reject(new Error('broken')));
      await expect(broken).rejects.toThrow('broken');
      expect(await tab.daily()).toBe('started');
    });

    it('goes on over midnight and pays for the day it was started', async () => {
      at('2026-12-23T23:59:00Z');
      const tab = open();
      await tab.daily();
      at('2026-12-24T00:05:00Z');
      tab.course.refresh();
      expect(tab.course.today()).toBe('2026-12-24');
      expect(tab.course.notice()).toBeNull();
      await tab.add(GOAL);
      expect(tab.course.payout()).toEqual({ day: '2026-12-23', due: COINS, granted: COINS });
      expect(await tab.daily()).toBe('started');
      expect(tab.shown).toBe('safari:2026-12-24 0');
      expect(tab.course.payout()).toBeNull();
      expect(tab.meta).toMatchObject({ runs: 1, given: [] });
      expect(tab.store.daily(MODE)).toMatchObject({ key: '2026-12-24', streak: 2 });
    });

    it('closes an unfinished older day before it books the new one, and never pays it', async () => {
      const tab = open();
      await tab.daily();
      await tab.add();
      at('2026-12-24T12:00:00Z');
      const booked = vi.spyOn(tab.store, 'beginDaily').mockImplementation(() => {
        // The result still went to the older day, and its slot is empty.
        expect(tab.store.daily(MODE)).toMatchObject({ key: '2026-12-23', result: 1 });
        expect(tab.slot).toBeNull();
        return Promise.resolve(false);
      });
      expect(await tab.daily()).toBe('blocked');
      expect(tab.course.run()).toBeNull();
      expect(tab.meta.given).toEqual([`${TODAY} 1`]);
      booked.mockRestore();
      expect(await tab.daily()).toBe('started');
      expect(tab.store.coins()).toBe(0);
    });

    it('keeps an unfinished older day whose record is refused, and books nothing', async () => {
      const tab = open();
      await tab.daily();
      await tab.add();
      at('2026-12-24T12:00:00Z');
      const restore = refuse(META);
      expect(await tab.daily()).toBe('blocked');
      restore();
      expect([tab.shown, tab.slot]).toEqual([`${TODAY} 1`, `${TODAY} 1`]);
      expect(tab.store.daily(MODE)).toMatchObject({ key: '2026-12-23', finished: false });
      // Tried again once the browser saves, and it counts once.
      expect(await tab.daily()).toBe('started');
      expect(tab.meta.given).toEqual([`${TODAY} 1`]);
      expect(tab.slot).toBe('safari:2026-12-24 0');
    });

    it.each([
      ['the next day', () => at('2026-12-24T12:00:00Z'), (tab: CounterTab) => tab.daily()],
      ['a free run', () => {}, (tab: CounterTab) => tab.course.startFree(freeRun('a'))],
    ])('still pays a run that %s could not replace', async (_, wait, start) => {
      for (const slot of [META, DAILY]) {
        localStorage.clear();
        at('2026-12-23T12:00:00Z');
        const tab = open();
        await tab.daily();
        await tab.add();
        wait();
        const restore = refuse(slot);
        expect(await start(tab)).toBe('blocked');
        restore();
        expect([tab.shown, tab.slot]).toEqual([`${TODAY} 1`, `${TODAY} 1`]);
        await tab.add(GOAL - 1);
        expect(tab.course.payout()).toEqual({ day: '2026-12-23', due: COINS, granted: COINS });
        expect(tab.meta).toEqual({ settled: TODAY, runs: 1, given: [] });
        tab.close();
      }
    });

    it('takes the new day when it began while the data was loading', async () => {
      at('2026-12-23T23:59:59Z');
      const tab = open();
      const days: string[] = [];
      const build = (today: string) => {
        days.push(today);
        at('2026-12-24T00:00:01Z');
        return Promise.resolve(dailyRun(today));
      };
      expect(await tab.course.startDaily(build)).toBe('started');
      expect(days).toEqual(['2026-12-23', '2026-12-24']);
      expect(tab.course.run()!.day).toBe('2026-12-24');
      expect(tab.store.daily(MODE)).toMatchObject({ key: '2026-12-24', days: 1 });
    });

    it('takes the new day when it began while the day was booked', async () => {
      at('2026-12-23T23:59:59Z');
      const tab = open();
      const book = tab.store.beginDaily.bind(tab.store);
      const booked = vi.spyOn(tab.store, 'beginDaily').mockImplementation((mode) => {
        at('2026-12-24T00:00:01Z');
        return book(mode);
      });
      expect(await tab.daily()).toBe('started');
      expect(booked).toHaveBeenCalledTimes(1);
      expect(tab.slot).toBe('safari:2026-12-24 0');
      expect(tab.course.today()).toBe('2026-12-24');
      expect(tab.store.daily(MODE)).toMatchObject({ key: '2026-12-24', days: 1 });
      await tab.add(GOAL);
      expect(tab.store.coins()).toBe(COINS);
    });

    it('ignores a stored run without a day in a mode without free runs', async () => {
      await open().course.startFree(freeRun('a'));
      const tab = open(false);
      expect(tab.course.run()).toBeNull();
      expect(await tab.course.resume()).toBe(false);
      expect(await tab.daily()).toBe('started');
      expect(tab.meta.given).toEqual([]);
    });
  });

  describe('a finished run', () => {
    it('is settled once, however often and wherever it is asked for', async () => {
      const first = open();
      await first.daily();
      const second = open();
      await first.add(GOAL);
      expect(first.course.payout()).toEqual({ day: '2026-12-23', due: COINS, granted: COINS });
      await first.course.settleStored();
      await first.course.resume();
      expect(await first.daily()).toBe('started');
      // Nothing paid now, but what was paid stays on screen.
      expect(first.course.payout()).toMatchObject({ granted: COINS });
      await Promise.all([second.course.resume(), second.course.settleStored(), second.daily()]);
      await open().course.settleStored();
      expect(second.course.payout()).toBeNull();
      expect(first.store.coins()).toBe(COINS);
      expect(open().meta.runs).toBe(1);
    });

    it('is settled under the lock of the mode, and without it when locks are refused', async () => {
      const names: string[] = [];
      setLocks((name, ...rest) => {
        names.push(name);
        return Promise.resolve((rest.at(-1) as (lock: object) => unknown)({}));
      });
      const tab = open();
      await tab.daily();
      // Before and after the booking an open run may have to be sealed.
      expect(names).toEqual([LOCK, `pv-modes-daily:${MODE}`, LOCK]);
      names.length = 0;
      await tab.add(GOAL);
      expect(names).toEqual([LOCK]);
      expect(tab.store.coins()).toBe(COINS);

      at('2026-12-24T12:00:00Z');
      setLocks(() => Promise.reject(new DOMException('refused', 'SecurityError')));
      expect(await tab.daily()).toBe('started');
      await tab.add(GOAL);
      expect(tab.meta.runs).toBe(2);
      expect(tab.store.coins()).toBe(2 * COINS);
    });

    it('is sealed under the same lock, whatever takes its place', async () => {
      const tab = open();
      let isHeld = false;
      setLocks(async (name, ...rest) => {
        await Promise.resolve();
        isHeld = name === LOCK;
        const held = (rest.at(-1) as (lock: object) => unknown)({});
        isHeld = false;
        return held;
      });
      const write = Storage.prototype.setItem.bind(localStorage);
      const free: string[] = [];
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
        if (key === META && !isHeld) free.push(value);
        write(key, value);
      });
      await tab.course.startFree(freeRun('a'));
      await tab.course.startFree(freeRun('b'));
      await tab.daily();
      at('2026-12-24T12:00:00Z');
      await tab.daily();
      expect(tab.meta.given).toEqual([`${FREE}a 0`, `${FREE}b 0`, `${TODAY} 0`]);
      expect(free).toEqual([]);
      vi.restoreAllMocks();
    });

    it('waits for the data, also when the page was closed before it was settled', async () => {
      const tab = open();
      await tab.daily();
      await tab.add(GOAL - 1);
      const [meta, daily, coins] = [META, DAILY, 'pv:modes:coins'].map((slot) => ({
        slot,
        value: localStorage.getItem(slot),
      }));
      await tab.add();
      // As if the tab had died right after saving the run.
      for (const { slot, value } of [meta!, daily!, coins!]) {
        if (value === null) localStorage.removeItem(slot);
        else localStorage.setItem(slot, value);
      }
      const again = open();
      again.ready = false;
      await again.course.settleStored();
      await again.course.dispatch('add');
      expect(again.calls).toEqual([]);
      expect(again.course.payout()).toBeNull();
      again.ready = true;
      await again.course.settleStored();
      expect(again.course.payout()).toMatchObject({ granted: COINS });
      expect(again.meta.runs).toBe(1);
    });

    it('stays on screen until something takes its place', async () => {
      const tab = open();
      await tab.course.startFree(freeRun('a'));
      await tab.add(GOAL);
      for (const damage of [
        () => localStorage.removeItem(RUN),
        () => localStorage.setItem(RUN, '{"v":1,"data":{"mode":"safari"}}'),
      ]) {
        damage();
        hear();
        await tab.add();
        expect(tab.shown).toBe(`${FREE}a ${GOAL}`);
        expect(tab.course.notice()).toBeNull();
      }
      await open().course.startFree(freeRun('b'));
      hear();
      expect(tab.shown).toBe(`${FREE}b 0`);
      expect(tab.course.notice()).toEqual({ n: 1, kind: 'synced' });
    });

    it('is settled before a new run replaces it in the slot', async () => {
      const tab = open();
      await tab.course.startFree(freeRun('a'));
      await tab.add(GOAL);
      localStorage.removeItem(META);
      const next = open();
      expect(await next.course.startFree(freeRun('b'))).toBe('started');
      expect(next.calls).toEqual([`settle ${FREE}a`]);
      expect(next.meta).toEqual({ settled: `${FREE}a`, runs: 1, given: [] });
      expect(next.slot).toBe(`${FREE}b 0`);
    });
  });

  describe('a run whose last save was refused', () => {
    /** Finished on screen, one action short of it in the slot. */
    const finishUnsaved = async (tab: CounterTab) => {
      await tab.add(GOAL - 1);
      const restore = refuse(RUN);
      await tab.add();
      restore();
      tab.calls.length = 0;
    };

    it('is not given up as well when a free run replaces it', async () => {
      const tab = open();
      await tab.daily();
      await finishUnsaved(tab);
      expect(await tab.course.startFree(freeRun('a'))).toBe('started');
      expect(tab.meta).toEqual({ settled: TODAY, runs: 1, given: [] });
      await finishUnsaved(tab);
      expect(await tab.daily()).toBe('blocked');
      expect(await tab.course.startFree(freeRun('b'))).toBe('started');
      expect(tab.calls.filter((call) => call.startsWith('seal'))).toEqual([]);
      expect(tab.meta).toEqual({ settled: `${FREE}a`, runs: 2, given: [] });
      expect(tab.store.coins()).toBe(COINS);
    });

    it('is not given up as well when the next day begins', async () => {
      const tab = open();
      await tab.daily();
      await finishUnsaved(tab);
      at('2026-12-24T12:00:00Z');
      expect(await tab.daily()).toBe('started');
      expect(tab.calls.filter((call) => call.startsWith('seal'))).toEqual([]);
      expect(tab.meta).toEqual({ settled: TODAY, runs: 1, given: [] });
      expect(tab.slot).toBe('safari:2026-12-24 0');
    });

    it('is paid before the next day is booked, also when its settling still waits', async () => {
      const tab = open();
      await tab.daily();
      await tab.add(GOAL - 1);
      let release = () => {};
      let queue = new Promise<unknown>((resolve) => (release = () => resolve(null)));
      setLocks((name, ...rest) => {
        const work = rest.at(-1) as (lock: object) => unknown;
        return name === LOCK ? (queue = queue.then(() => work({}))) : Promise.resolve(work({}));
      });
      const restore = refuse(RUN);
      const last = tab.add();
      restore();
      at('2026-12-24T12:00:00Z');
      const start = tab.daily();
      await new Promise((resolve) => setTimeout(resolve));
      release();
      await last;
      expect(await start).toBe('started');
      expect(tab.store.coins()).toBe(COINS);
      expect(tab.store.daily(MODE)).toMatchObject({ key: '2026-12-24', finished: false });
    });
  });

  describe('a finished run whose coins cannot be saved', () => {
    it('keeps the slot until it is paid, also from a start on', async () => {
      const tab = open();
      await tab.daily();
      const restore = refuse(LEDGER);
      await tab.add(GOAL);
      const unsaved = { day: '2026-12-23', due: COINS, granted: 0, unsaved: true };
      expect(tab.course.payout()).toEqual(unsaved);
      expect(tab.meta.settled).toBeNull();
      expect(await tab.course.startFree(freeRun('a'))).toBe('blocked');
      at('2026-12-24T12:00:00Z');
      expect(await tab.daily()).toBe('blocked');
      expect(tab.slot).toBe(`${TODAY} ${GOAL}`);
      restore();
      expect(await tab.daily()).toBe('started');
      expect(tab.store.coins()).toBe(COINS);
      expect(tab.meta).toEqual({ settled: TODAY, runs: 1, given: [] });
      expect(tab.slot).toBe('safari:2026-12-24 0');
    });

    it('waits no longer once another tab has paid it', async () => {
      const tab = open();
      await tab.daily();
      const restore = refuse(LEDGER);
      await tab.add(GOAL);
      restore();
      await open().course.settleStored();
      await tab.course.settleStored();
      expect(tab.course.payout()).toBeNull();
      expect(await tab.course.startFree(freeRun('a'))).toBe('started');
    });
  });

  it('counts a run once when the tab dies while an older day is closed', async () => {
    const tab = open();
    await tab.daily();
    await tab.add();
    at('2026-12-24T12:00:00Z');
    const write = Storage.prototype.setItem.bind(localStorage);
    const left: Record<string, string>[] = [];
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
      write(key, value);
      if (tab.slot === `${TODAY} 1`) left.push({ ...localStorage } as Record<string, string>);
    });
    await tab.daily();
    spy.mockRestore();
    // The result of the day and the record of the run; then the slot is empty.
    expect(left).toHaveLength(2);
    for (const saved of left) {
      for (const goOn of [
        async (again: CounterTab) => {
          expect(await again.course.resume()).toBe(true);
          await again.add(GOAL);
        },
        async (again: CounterTab) => expect(await again.daily()).toBe('started'),
      ]) {
        localStorage.clear();
        for (const [slot, value] of Object.entries(saved)) write(slot, value);
        const again = open();
        await goOn(again);
        expect(again.meta.settled).toBe(TODAY);
        expect(again.meta.runs + again.meta.given.length).toBe(1);
        expect(again.store.coins()).toBe(0);
        again.close();
      }
    }
  });

  describe('a free run', () => {
    it('is saved like any other, books nothing and earns nothing', async () => {
      const tab = open();
      expect(await tab.course.startFree(freeRun('a'))).toBe('started');
      await tab.add();
      const again = open();
      expect(again.course.run()).toEqual(tab.course.run());
      expect(again.course.run()!.day).toBeUndefined();
      expect(await again.course.resume()).toBe(true);
      await again.add(GOAL - 1);
      expect(again.meta).toEqual({ settled: `${FREE}a`, runs: 1, given: [] });
      expect(again.course.payout()).toBeNull();
      expect(again.store.coins()).toBe(0);
      expect(again.store.daily(MODE).key).toBeNull();
    });

    it('replaces an open free run only once it is saved', async () => {
      const tab = open();
      await tab.course.startFree(freeRun('a'));
      await tab.add();
      const restore = refuse(RUN);
      expect(await tab.course.startFree(freeRun('b'))).toBe('blocked');
      restore();
      expect([tab.shown, tab.slot]).toEqual([`${FREE}a 1`, `${FREE}a 1`]);
      expect(tab.meta.given).toEqual([]);
      expect(await tab.course.startFree(freeRun('b'))).toBe('started');
      expect([tab.shown, tab.slot]).toEqual([`${FREE}b 0`, `${FREE}b 0`]);
      expect(tab.meta.given).toEqual([`${FREE}a 1`]);
    });

    it('brings an open run back when what it brought cannot be recorded', async () => {
      const tab = open();
      await tab.course.startFree(freeRun('a'));
      await tab.add();
      const restore = refuse(META);
      expect(await tab.course.startFree(freeRun('b'))).toBe('blocked');
      restore();
      expect([tab.shown, tab.slot]).toEqual([`${FREE}a 1`, `${FREE}a 1`]);
      expect(await tab.course.startFree(freeRun('b'))).toBe('started');
      expect(tab.meta.given).toEqual([`${FREE}a 1`]);
    });

    it('does not replace anything while data is missing', async () => {
      const tab = open();
      await tab.course.startFree(freeRun('a'));
      tab.ready = false;
      expect(await tab.course.startFree(freeRun('b'))).toBe('offline');
      expect(tab.slot).toBe(`${FREE}a 0`);
    });

    it('ends an open daily run, whose day stays used', async () => {
      const tab = open();
      await tab.daily();
      await tab.add(2);
      expect(await tab.course.startFree(freeRun('a'))).toBe('started');
      expect(tab.store.daily(MODE)).toMatchObject({ finished: true, result: 2 });
      expect(tab.store.coins()).toBe(0);
      expect(await tab.daily()).toBe('blocked');
      expect([tab.shown, tab.slot]).toEqual([`${FREE}a 0`, `${FREE}a 0`]);
    });

    it('leaves no second try of the day it ends, wherever the tab dies', async () => {
      const tab = open();
      await tab.daily();
      await tab.add(2);
      const write = Storage.prototype.setItem.bind(localStorage);
      const after: Record<string, string>[] = [];
      const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
        write(key, value);
        after.push({ ...localStorage } as Record<string, string>);
      });
      await tab.course.startFree(freeRun('a'));
      spy.mockRestore();
      expect(after.length).toBeGreaterThanOrEqual(3);
      for (const left of after) {
        localStorage.clear();
        for (const [slot, value] of Object.entries(left)) write(slot, value);
        const again = open();
        expect(again.store.daily(MODE)).toMatchObject({ finished: true, result: 2, days: 1 });
        await again.daily();
        expect(again.slot).not.toBe(`${TODAY} 0`);
        await again.add(GOAL);
        expect(again.store.coins()).toBe(0);
        again.close();
      }
    });

    it.each([
      ['the new run', RUN],
      ['the end of the day', DAILY],
      ['what the old one brought', META],
    ])('leaves an open daily run and its coins alone when %s is refused', async (_, slot) => {
      const tab = open();
      await tab.daily();
      await tab.add(2);
      const restore = refuse(slot);
      expect(await tab.course.startFree(freeRun('a'))).toBe('blocked');
      restore();
      expect([tab.shown, tab.slot]).toEqual([`${TODAY} 2`, `${TODAY} 2`]);
      expect(tab.store.daily(MODE)).toMatchObject({ finished: false, result: 0, best: 0 });
      await tab.add();
      expect(tab.store.coins()).toBe(COINS);
    });
  });

  describe('a daily start over an open free run', () => {
    let tab: CounterTab;
    const untouched = () => {
      expect([tab.shown, tab.slot]).toEqual([`${FREE}a 1`, `${FREE}a 1`]);
      expect(tab.meta.given).toEqual([]);
    };
    beforeEach(async () => {
      tab = open();
      await tab.course.startFree(freeRun('a'));
      await tab.add();
    });

    it('gives it up once the daily run is saved', async () => {
      expect(await tab.daily()).toBe('started');
      expect([tab.shown, tab.slot]).toEqual([`${TODAY} 0`, `${TODAY} 0`]);
      expect(tab.meta.given).toEqual([`${FREE}a 1`]);
      expect(tab.store.daily(MODE)).toMatchObject({ finished: false, days: 1 });
    });

    it('leaves it alone when the data is missing', async () => {
      expect(await tab.course.startDaily(() => Promise.resolve(null))).toBe('offline');
      untouched();
      expect(tab.store.daily(MODE).key).toBeNull();
    });

    it('leaves it alone when the day cannot be booked', async () => {
      const restore = refuse(DAILY);
      expect(await tab.daily()).toBe('blocked');
      restore();
      untouched();
      // Another tab holds the lock of the booking.
      setLocks((_name, ...rest) =>
        Promise.resolve((rest.at(-1) as (lock: object | null) => unknown)(null)),
      );
      expect(await tab.daily()).toBe('blocked');
      untouched();
    });

    it('leaves it alone when the daily run cannot be saved', async () => {
      const restore = refuse(RUN);
      expect(await tab.daily()).toBe('blocked');
      restore();
      untouched();
      expect(tab.store.daily(MODE)).toMatchObject({ key: '2026-12-23', finished: false });
      expect(await tab.daily()).toBe('started');
      expect(tab.store.daily(MODE).days).toBe(1);
    });

    it('can be done again when the tab dies between any two writes', async () => {
      const write = Storage.prototype.setItem.bind(localStorage);
      const before = { ...localStorage } as Record<string, string>;
      const after: Record<string, string>[] = [];
      const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
        write(key, value);
        after.push({ ...localStorage } as Record<string, string>);
      });
      await tab.daily();
      spy.mockRestore();
      // The day, the run, the record of the free run.
      expect(after).toHaveLength(3);
      for (const left of [before, ...after]) {
        localStorage.clear();
        for (const [slot, value] of Object.entries(left)) write(slot, value);
        const again = open();
        expect(await again.daily()).toBe('started');
        await again.add(GOAL);
        expect(again.meta).toMatchObject({ settled: TODAY, runs: 1 });
        expect(again.store.daily(MODE)).toMatchObject({ finished: true, days: 1 });
        expect(again.store.coins()).toBe(COINS);
        again.close();
      }
    });
  });

  describe('two tabs', () => {
    it('drops an action when the other tab is further and shows its state', async () => {
      const [a, b] = [open(), open()];
      await a.daily();
      hear();
      await b.add();
      a.calls.length = 0;
      await a.course.dispatch('add');
      expect(a.course.run()).toEqual(b.course.run());
      expect(a.calls).toEqual(['reread']);
      expect(a.course.notice()).toEqual({ n: 1, kind: 'synced' });
      await a.add();
      expect(b.slot).toBe(`${TODAY} 2`);
    });

    it('has the new run and the new progress before the notice, all at once', async () => {
      const [a, b] = [open(), open()];
      await a.course.startFree(freeRun('a'));
      hear();
      await b.add(GOAL);
      // What the page would see at the moment the progress is read again.
      const seen: unknown[] = [];
      const push = vi.spyOn(a.calls, 'push').mockImplementation((call) => {
        seen.push([call, a.shown, a.meta.runs, a.course.notice()?.n ?? 0]);
        return 0;
      });
      let order = a.watch();
      hear();
      // No waiting here: a page that hears the notice must find everything in place.
      expect([a.shown, a.meta.runs, a.course.notice()?.n]).toEqual([`${FREE}a ${GOAL}`, 1, 1]);
      expect(order).toEqual(['run', 'notice']);
      expect(seen).toEqual([['reread', `${FREE}a 0`, 1, 0]]);

      await b.course.startFree(freeRun('b'));
      await b.add(GOAL);
      order = a.watch();
      seen.length = 0;
      void a.course.dispatch('add');
      expect([a.shown, a.meta.runs, a.course.notice()?.n]).toEqual([`${FREE}b ${GOAL}`, 2, 2]);
      expect(order).toEqual(['run', 'notice']);
      expect(seen).toEqual([['reread', `${FREE}b ${GOAL}`, 2, 1]]);
      push.mockRestore();
    });

    it('takes another run for further, also with fewer actions', async () => {
      const [a, b] = [open(), open()];
      await a.course.startFree(freeRun('a'));
      hear();
      await a.add(2);
      hear();
      await b.course.startFree(freeRun('b'));
      await a.add();
      expect(a.shown).toBe(`${FREE}b 0`);
      expect(a.course.notice()?.kind).toBe('synced');
    });

    it('shows an empty slot when an open run is gone', async () => {
      const [a, b] = [open(), open()];
      await a.daily();
      hear();
      localStorage.removeItem(RUN);
      await a.add();
      b.course.refresh();
      for (const tab of [a, b]) {
        expect(tab.course.run()).toBeNull();
        expect(tab.course.notice()).toEqual({ n: 1, kind: 'synced' });
      }
      expect(a.slot).toBeNull();
      // Nothing was on screen any more, so there is nothing to say.
      b.course.refresh();
      expect(b.course.notice()?.n).toBe(1);
    });

    it('asks again when the open run has moved on since the player was asked', async () => {
      const [a, b] = [open(), open()];
      await a.course.startFree(freeRun('a'));
      hear();
      await b.add();
      expect(await a.course.startFree(freeRun('b'))).toBe('blocked');
      expect([a.shown, a.slot]).toEqual([`${FREE}a 1`, `${FREE}a 1`]);
      expect(a.course.notice()?.kind).toBe('synced');
      await b.add();
      expect(await a.daily()).toBe('blocked');
      expect(a.shown).toBe(`${FREE}a 2`);
      expect(a.store.daily(MODE).key).toBeNull();
      expect(a.meta.given).toEqual([]);
      expect(await a.daily()).toBe('started');
      expect(a.meta.given).toEqual([`${FREE}a 2`]);
    });

    it('does not end a daily run of the other tab that this one never showed', async () => {
      const [a, b] = [open(), open()];
      await b.daily();
      await b.add();
      expect(await a.course.startFree(freeRun('a'))).toBe('blocked');
      expect([a.shown, a.slot]).toEqual([`${TODAY} 1`, `${TODAY} 1`]);
    });

    it('adopts the run the other tab started while the data was loading', async () => {
      const [a, b] = [open(), open()];
      const start = a.course.startDaily(async (today) => {
        await b.daily();
        await b.add();
        return dailyRun(today);
      });
      expect(await start).toBe('started');
      expect(a.shown).toBe(`${TODAY} 1`);
      expect(a.store.daily(MODE)).toMatchObject({ finished: false, days: 1 });
      expect(a.meta.given).toEqual([]);
    });

    it('keeps what the other tab did to the free run while the day was booked', async () => {
      const [a, b] = [open(), open()];
      await a.course.startFree(freeRun('a'));
      hear();
      const book = a.store.beginDaily.bind(a.store);
      vi.spyOn(a.store, 'beginDaily').mockImplementation(async (mode) => {
        const booked = await book(mode);
        await b.add();
        hear();
        return booked;
      });
      expect(await a.daily()).toBe('blocked');
      expect([a.shown, a.slot]).toEqual([`${FREE}a 1`, `${FREE}a 1`]);
      // The day is booked and its run is built now.
      expect(await a.daily()).toBe('started');
      expect(a.store.daily(MODE)).toMatchObject({ finished: false, days: 1 });
    });

    it.each([false, true])(
      'asks again when the free run moves on while the data loads (event: %s)',
      async (event) => {
        const [a, b] = [open(), open()];
        await a.course.startFree(freeRun('a'));
        hear();
        const start = a.course.startDaily(async (today) => {
          await b.add();
          if (event) hear();
          return dailyRun(today);
        });
        expect(await start).toBe('blocked');
        expect([a.shown, a.slot]).toEqual([`${FREE}a 1`, `${FREE}a 1`]);
        expect(a.course.notice()).toEqual({ n: 1, kind: 'synced' });
        expect(a.store.daily(MODE).key).toBeNull();
        expect(b.calls.concat(a.calls).filter((call) => call.startsWith('seal'))).toEqual([]);
        expect(await a.daily()).toBe('started');
      },
    );

    it('keeps another free run that was started while the data was loading', async () => {
      const [a, b] = [open(), open()];
      await a.course.startFree(freeRun('a'));
      hear();
      const start = a.course.startDaily(async (today) => {
        await b.course.startFree(freeRun('b'));
        await b.add();
        hear();
        return dailyRun(today);
      });
      expect(await start).toBe('blocked');
      expect([a.shown, a.slot]).toEqual([`${FREE}b 1`, `${FREE}b 1`]);
      expect(b.meta.given).toEqual([`${FREE}a 0`]);
    });

    it('still knows what the player was asked about when a new day begins', async () => {
      at('2026-12-23T23:59:59Z');
      const [a, b] = [open(), open()];
      await a.course.startFree(freeRun('a'));
      hear();
      const start = a.course.startDaily(async (today) => {
        if (today === '2026-12-23') {
          await b.add();
          hear();
          at('2026-12-24T00:00:01Z');
        }
        return dailyRun(today);
      });
      expect(await start).toBe('blocked');
      expect(a.slot).toBe(`${FREE}a 1`);
    });

    it.each(['startFree', 'startDaily'] as const)(
      'keeps a run the other tab started while the finished one was settled (%s)',
      async (how) => {
        const [a, b] = [open(), open()];
        await a.course.startFree(freeRun('a'));
        await a.add(GOAL);
        hear();
        let waited = false;
        setLocks(async (name, ...rest) => {
          if (name === LOCK && !waited) {
            waited = true;
            await b.course.startFree(freeRun('b'));
            await b.add();
            hear();
          }
          return (rest.at(-1) as (lock: object) => unknown)({});
        });
        const start = how === 'startFree' ? a.course.startFree(freeRun('c')) : a.daily();
        expect(await start).toBe('blocked');
        expect(waited).toBe(true);
        expect([a.shown, a.slot]).toEqual([`${FREE}b 1`, `${FREE}b 1`]);
        expect(a.store.daily(MODE).key).toBeNull();
      },
    );

    it('does not overwrite a run the other tab has just finished and not yet settled', async () => {
      const [a, b] = [open(), open()];
      await a.course.startFree(freeRun('a'));
      hear();
      const book = a.store.beginDaily.bind(a.store);
      vi.spyOn(a.store, 'beginDaily').mockImplementationOnce(async (mode) => {
        const booked = await book(mode);
        await b.add(GOAL - 1);
        // The other tab saves its last action and dies while it waits for the lock.
        setLocks(() => new Promise(() => {}));
        void b.add();
        Reflect.deleteProperty(navigator, 'locks');
        return booked;
      });
      expect(await a.daily()).toBe('blocked');
      expect([a.shown, a.slot]).toEqual([`${FREE}a ${GOAL}`, `${FREE}a ${GOAL}`]);
      expect(await a.daily()).toBe('started');
      expect(a.meta).toEqual({ settled: `${FREE}a`, runs: 1, given: [] });
      expect(a.slot).toBe(`${TODAY} 0`);
    });

    it('does not settle a run again that the other tab has replaced long since', async () => {
      const [a, b] = [open(), open()];
      await a.course.startFree(freeRun('a'));
      await a.add(GOAL);
      // The event has not arrived yet, and giving up b has taken the mark of a.
      await b.course.startFree(freeRun('b'));
      await b.course.startFree(freeRun('c'));
      expect(b.meta.settled).toBe(`${FREE}b`);
      await a.course.settleStored();
      expect(open().meta).toEqual({ settled: `${FREE}b`, runs: 1, given: [`${FREE}b 0`] });
    });

    it('does not close the run of today that the other tab started meanwhile', async () => {
      const [a, b] = [open(), open()];
      await a.daily();
      await a.add(GOAL);
      hear();
      at('2026-12-24T12:00:00Z');
      let waited = false;
      setLocks(async (name, ...rest) => {
        if (name === LOCK && !waited) {
          waited = true;
          await b.daily();
          await b.add();
          hear();
        }
        return (rest.at(-1) as (lock: object) => unknown)({});
      });
      expect(await a.daily()).toBe('started');
      expect([a.shown, a.slot]).toEqual(['safari:2026-12-24 1', 'safari:2026-12-24 1']);
      expect(a.store.daily(MODE)).toMatchObject({ key: '2026-12-24', finished: false });
    });

    it('forgets the coins once another run is on screen', async () => {
      const [a, b] = [open(), open()];
      await a.daily();
      await a.add(GOAL);
      expect(a.course.payout()).not.toBeNull();
      await b.course.startFree(freeRun('b'));
      a.course.refresh();
      expect(a.shown).toBe(`${FREE}b 0`);
      expect(a.course.payout()).toBeNull();
    });

    it('stops listening when the page is left', async () => {
      const [a, b] = [open(), open()];
      await a.daily();
      a.calls.length = 0;
      a.close();
      await b.daily();
      hear();
      expect(a.calls).toEqual([]);
      expect(b.calls).toContain('reread');
    });
  });

  it('plays on when the browser refuses to save, and says so every time', async () => {
    const tab = open();
    await tab.daily();
    const restore = refuse(RUN);
    await tab.add(GOAL);
    restore();
    expect(tab.course.notice()).toEqual({ n: GOAL, kind: 'unsaved' });
    expect(tab.calls).toEqual([
      'moved 0-1, saved 0',
      'moved 1-2, saved 0',
      'moved 2-3, saved 0',
      `settle ${TODAY}`,
    ]);
    expect(tab.course.payout()).toMatchObject({ granted: COINS });
  });

  it('reports every accepted action once, after saving, and none that was refused', async () => {
    const tab = open();
    await tab.course.startFree(freeRun('a'));
    await tab.add();
    const before = saves();
    const run = tab.course.run();
    await tab.course.dispatch('wait');
    expect(saves()).toBe(before);
    expect(tab.course.run()).toBe(run);
    expect(tab.calls).toEqual(['moved 0-1, saved 1']);
  });

  it('practises in memory: nothing is saved, settled or announced', async () => {
    const tab = open();
    await tab.course.startFree(freeRun('a'));
    const before = saves();
    tab.course.startPractice(freeRun('p'));
    expect(tab.course.state()).toBe(tab.course.practice()!.state);
    await tab.add(GOAL + 1);
    expect(tab.course.state()).toMatchObject({ count: GOAL });
    expect(saves()).toBe(before);
    expect(tab.calls).toEqual([]);

    // The stored run moves on underneath, without a word.
    await open().add();
    hear();
    expect(tab.shown).toBe(`${FREE}a 1`);
    expect(tab.course.notice()).toBeNull();
    tab.course.leavePractice();
    expect(tab.course.state()).toMatchObject({ count: 1 });
    tab.course.startPractice(freeRun('p'));
    expect(await tab.daily()).toBe('started');
    expect(tab.course.practice()).toBeNull();
  });

  it('lets the mode put right what only the seed can tell, wherever the save is read', async () => {
    const fit = vi.fn((state: Counter, seed: string) =>
      seed.endsWith('gone') ? null : state.count > 1 ? { ...state, count: 1 } : state,
    );
    const first = open();
    await first.course.startFree(freeRun('a'));
    const tab = open(true, fit);
    expect(tab.shown).toBe(`${FREE}a 0`);
    expect(fit).toHaveBeenLastCalledWith(first.course.state(), `${FREE}a`, undefined);
    await first.add(2);
    hear();
    expect([tab.shown, tab.course.state()?.rev]).toEqual([`${FREE}a 1`, 2]);
    // What was put right is saved with the next action, and nothing else of the run is lost.
    await tab.add();
    expect(tab.slot).toBe(`${FREE}a 2`);
    expect(tab.course.state()).toMatchObject({ rev: 3, seed: `${FREE}a` });

    await first.course.resume();
    await first.course.startFree(freeRun('gone'));
    const again = open(true, fit);
    expect(again.course.run()).toBeNull();
    expect(await again.course.resume()).toBe(false);
    expect(await again.course.startFree(freeRun('b'))).toBe('started');
  });

  it('keeps the damaged run aside and starts anew', async () => {
    const tab = open();
    await tab.course.startFree(freeRun('a'));
    localStorage.setItem(RUN, '{"v":1,"data":{"mode":"safari","v":2}}');
    const again = open();
    expect(again.course.run()).toBeNull();
    expect(await again.course.resume()).toBe(false);
    expect(await again.course.startFree(freeRun('b'))).toBe('started');
    expect(localStorage.getItem(`${RUN}:corrupt`)).toContain('"v":2');
    expect(again.meta satisfies CounterMeta).toMatchObject({ runs: 0, given: [] });
  });
});
