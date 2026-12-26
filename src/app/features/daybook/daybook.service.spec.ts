import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nService } from '../../core/i18n/i18n.service';
import { ModesStore } from '../../core/modes/modes.store';
import { appStore } from '../../core/storage/envelope-store';
import { solution } from '../../game/modes/daybook/page.testing';
import { readJournal } from '../../game/progress/store';
import { daybookDaily, daybookResume } from '../play/mode-status';
import { peek } from '../play/peek';
import { DaybookAssets } from './daybook-assets';
import { DaybookService } from './daybook.service';
import { loaders } from './daybook.testing';

describe('DaybookService', () => {
  let stubs: ReturnType<typeof loaders>;

  /** A page load: everything but the storage is new. */
  const open = async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [DaybookAssets, DaybookService, ...stubs.providers],
    });
    const book = TestBed.inject(DaybookService);
    await book.load();
    return book;
  };
  const store = () => TestBed.inject(ModesStore);
  const diary = () => readJournal(appStore).days.map(({ d, acts }) => [d, ...acts]);
  const at = (time: string) => vi.setSystemTime(new Date(time));

  /** Solve the puzzle on screen and stay on the answer. */
  const solve = async (book: DaybookService) => {
    for (const action of solution(book.state()!)) await book.dispatch(action);
  };
  const fillPage = async (book: DaybookService) => {
    while (book.state()!.screen !== 'result') {
      if (book.state()!.screen === 'solve') await solve(book);
      await book.dispatch({ t: 'next' });
    }
  };

  beforeEach(() => {
    localStorage.clear();
    stubs = loaders();
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-12-23T12:00:00Z');
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  it('books the day when the page starts and resumes it after a reload', async () => {
    const book = await open();
    expect(book.state()).toBeNull();
    expect(store().daily('daybook').key).toBeNull();
    expect(await book.start()).toBe('started');
    expect(store().daily('daybook')).toMatchObject({ key: '2026-12-23', finished: false });
    const reloaded = await open();
    expect(reloaded.state()).toEqual(book.state());
    expect(reloaded.resumePuzzle()).toBe(1);
  });

  it('restores every point of a page and pays it exactly once', async () => {
    let book = await open();
    await book.start();
    while (book.state()!.screen !== 'result') {
      const actions =
        book.state()!.screen === 'solve' ? solution(book.state()!) : [{ t: 'next' } as const];
      for (const action of actions) {
        await book.dispatch(action);
        const before = book.state();
        book = await open();
        expect(book.state()).toEqual(before);
      }
    }
    expect(store().coins()).toBe(60);
    expect(store().daily('daybook')).toMatchObject({ finished: true, result: 400 });
    expect(book.meta()).toMatchObject({ pages: 1, streak: 1, perfect: 1, shortBridges: 1 });
    await book.load();
    await book.resume();
    expect(await book.start()).toBe('started');
    expect(store().coins()).toBe(60);
    expect(book.meta().pages).toBe(1);
  });

  it('pays when the last puzzle closes and says what was granted', async () => {
    const book = await open();
    await book.start();
    for (let step = 0; step < 3; step++) {
      await solve(book);
      await book.dispatch({ t: 'next' });
    }
    expect(book.payout()).toBeNull();
    await solve(book);
    expect(book.state()!.screen).toBe('solved');
    expect(book.payout()).toEqual({ day: '2026-12-23', due: 60, granted: 60 });
  });

  it.each(['daily', 'coins'])(
    'is paid later when the browser refused to save it (%s)',
    async (slot) => {
      const key = slot === 'coins' ? 'pv:modes:coins' : 'pv:modes:daybook:daily';
      const book = await open();
      await book.start();
      const write = localStorage.setItem.bind(localStorage);
      const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((name, value) => {
        if (name === key) throw new Error('quota');
        write(name, value);
      });
      await fillPage(book);
      expect(book.payout()).toEqual({ day: '2026-12-23', due: 60, granted: 0, unsaved: true });
      expect(book.meta().pages).toBe(0);
      // The page of the next day may not take its place meanwhile.
      at('2026-12-24T12:00:00Z');
      expect(await book.start()).toBe('blocked');
      spy.mockRestore();
      expect(await book.start()).toBe('started');
      expect(store().coins()).toBe(60);
      expect(book.meta().history[0]).toMatchObject({ day: '2026-12-23', complete: true });
      expect(book.run()!.day).toBe('2026-12-24');
    },
  );

  it('finishes a page over midnight for the day it was started', async () => {
    at('2026-12-23T23:59:00Z');
    const book = await open();
    await book.start();
    at('2026-12-24T00:05:00Z');
    book.refresh();
    expect(book.staleDay()).toBe('2026-12-23');
    expect(diary()).toEqual([]);
    await fillPage(book);
    expect(book.meta().history[0]).toMatchObject({ day: '2026-12-23', complete: true });
    expect(book.meta().streak).toBe(1);
    // The diary says when it was finished.
    expect(diary()).toEqual([['2026-12-24', 'daybook']]);
    expect(store().coins()).toBe(60);

    expect(await book.start()).toBe('started');
    expect(book.state()!.date).toBe('2026-12-24');
    await fillPage(book);
    expect(book.meta().streak).toBe(2);
  });

  it('closes an unfinished older page with its points and without coins', async () => {
    let book = await open();
    await book.start();
    await solve(book);
    at('2026-12-24T09:00:00Z');
    book = await open();
    expect(book.staleDay()).toBe('2026-12-23');
    expect(await book.start()).toBe('started');
    expect(book.state()).toMatchObject({ date: '2026-12-24', rev: 0 });
    expect(book.meta().history).toEqual([
      { day: '2026-12-23', scores: [100, 0, 0, 0], complete: false },
    ]);
    expect(book.meta()).toMatchObject({ streak: 0, pages: 0 });
    expect(store().coins()).toBe(0);
    expect(diary()).toEqual([]);
  });

  it('drops an action when another tab is further and adopts its page', async () => {
    const book = await open();
    await book.start();
    const other = TestBed.runInInjectionContext(() => new DaybookService());
    await other.dispatch({ t: 'hint' });
    await book.dispatch({ t: 'giveUp' });
    expect(book.state()).toEqual(other.state());
    expect(book.state()!.dossier).toMatchObject({ hints: 1, status: 'open' });
    expect(book.notice()?.kind).toBe('synced');
  });

  it('does not use up the day when the data is missing', async () => {
    stubs.traits.mockRejectedValue(new Error('offline'));
    const book = await open();
    expect(book.status()).toBe('offline');
    expect(await book.start()).toBe('offline');
    expect(store().daily('daybook').key).toBeNull();
    stubs.traits.mockRestore();
    stubs = loaders();
    expect(await (await open()).start()).toBe('started');
  });

  it('rebuilds a booked day that lost its run, without booking again', async () => {
    const book = await open();
    await book.start();
    const page = book.state();
    store().clearRun('daybook');
    const again = await open();
    expect(await again.start()).toBe('started');
    expect(again.state()).toEqual(page);
    expect(store().daily('daybook').days).toBe(1);
  });

  it('says so when the page can be neither booked nor saved', async () => {
    const book = await open();
    vi.spyOn(store(), 'beginDaily').mockResolvedValue(false);
    expect(await book.start()).toBe('blocked');
    expect(book.state()).toBeNull();
  });

  it('practises in memory: nothing is booked, saved or paid', async () => {
    at('2026-12-25T12:00:00Z');
    const book = await open();
    expect(await book.practise('2026-12-25')).toBe(false);
    expect(await book.practise('2026-12-22')).toBe(false);
    const saved = () => JSON.stringify({ ...localStorage });
    const before = saved();
    expect(await book.practise('2026-12-23')).toBe(true);
    expect(book.state()!.date).toBe('2026-12-23');
    await fillPage(book);
    expect(book.practice()).toBe(true);
    expect(await book.practise()).toBe(true);
    expect(book.state()).toMatchObject({ date: '2026-12-25', rev: 0 });
    expect(saved()).toBe(before);
    book.leavePractice();
    expect(book.state()).toBeNull();
  });

  it('keeps the language of the file text when the UI changes', async () => {
    const book = await open();
    await book.start();
    expect(book.state()!.dossier.textLang).toBe('en');
    await TestBed.inject(I18nService).set('de');
    await book.load();
    const data = TestBed.inject(DaybookAssets).data()!;
    expect(data.uiLang).toBe('de');
    expect(data.flavor.en).toBeDefined();
    expect(book.state()!.dossier.textLang).toBe('en');
  });

  it('shows Play today where the page stands, from the saves alone', async () => {
    const read = () => {
      const ctx = { peek, day: '2026-12-23', locks: new Set<string>() };
      return { ...daybookDaily(ctx), runs: daybookResume(ctx).map((r) => r.detail.text) };
    };
    const book = await open();
    expect(read()).toMatchObject({ state: 'open', runs: [] });
    await book.start();
    expect(read()).toMatchObject({
      state: 'running',
      result: { text: 'Puzzle {0} of 4', params: [1] },
      runs: ['Puzzle {0} of 4'],
    });
    await fillPage(book);
    expect(read()).toMatchObject({
      state: 'done',
      result: { text: '{0} of 400', params: [400] },
      streak: 1,
      runs: [],
    });
  });
  it('does not practise the day of a page that is still unfinished', async () => {
    let book = await open();
    await book.start();
    at('2026-12-24T12:00:00Z');
    book = await open();
    expect(await book.practise('2026-12-23')).toBe(false);
    expect(book.practice()).toBe(false);
    await book.resume();
    await fillPage(book);
    expect(await book.practise('2026-12-23')).toBe(true);
  });

  it('forgets the coins of an older page once another one is on screen', async () => {
    const book = await open();
    await book.start();
    await fillPage(book);
    expect(book.payout()).toMatchObject({ day: '2026-12-23', granted: 60 });
    at('2026-12-24T12:00:00Z');
    const first = TestBed.inject(ModesStore);
    const next = { ...first.run('daybook', 1, (s) => s)!, day: '2026-12-24' };
    first.saveRun(next);
    book.refresh();
    expect(book.run()!.day).toBe('2026-12-24');
    expect(book.payout()).toBeNull();
  });
});
