/** The rules of the Safari in the shared course of a run, wired as the page will do it. */
import { TestBed } from '@angular/core/testing';
import { ModesStore } from '../../../core/modes/modes.store';
import { createRunCourse, type RunCourse } from '../../../core/modes/run-course';
import { startSession } from '../../run/session';
import { EMPTY_SAFARI_META, addToBook, applyRun, asSafariMeta } from './meta';
import { reduce, startSafari } from './reduce';
import { CTX, TINY, freeSeed } from './safari.testing';
import { dailyCoins } from './score';
import { parseSafariState } from './state';
import type { SafariAction, SafariMeta, SafariState } from './types';

const run = (seed: string, day?: string) =>
  startSession('safari', seed, () => startSafari(seed, TINY), { day });

describe('the Safari in the course of a run', () => {
  let store: ModesStore;
  let course: RunCourse<SafariState, SafariAction>;

  const meta = () => store.meta('safari', EMPTY_SAFARI_META, asSafariMeta);
  const change = (how: (old: SafariMeta) => SafariMeta) =>
    store.updateMeta('safari', EMPTY_SAFARI_META, asSafariMeta, how);
  const open = () =>
    TestBed.runInInjectionContext(() =>
      createRunCourse<SafariState, SafariAction>({
        mode: 'safari',
        v: 1,
        settleLock: 'pv-safari-settle',
        free: true,
        parse: parseSafariState,
        ready: () => true,
        reduce: (state, action, _, seed) => reduce(state, action, seed, CTX),
        isOver: (state) => state.phase === 'end',
        settle: ({ seed, state, day }) => {
          if (meta().settled === seed) return null;
          const due = dailyCoins(state.banked);
          const paid = day && store.finishDaily('safari', state.banked, day);
          const payout = paid ? { day, due, granted: store.award('safari', due) } : null;
          change((old) => applyRun(old, seed, state, TINY));
          return payout;
        },
        seal: ({ seed, state, day }) => {
          if (meta().settled === seed) return;
          if (day) store.finishDaily('safari', state.banked, day);
          change((old) => applyRun(old, seed, state, TINY));
        },
        moved: (before, { state }) => {
          if (state.done !== before.done) change((old) => addToBook(old, state.done, TINY));
        },
      }),
    );
  const press = async (...actions: SafariAction['t'][]) => {
    for (const t of actions) await course.dispatch({ t } as SafariAction);
  };
  /** Throw until something is in the backpack. */
  const catchOne = async () => {
    while (!course.state()!.bag.length) await press('walk', 'ball', 'ball', 'ball');
  };

  beforeEach(() => {
    // The daily seed hangs on the day, and with it the luck of these runs.
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2027-01-15T12:00:00Z') });
    store = TestBed.inject(ModesStore);
    course = open();
  });

  it('goes on after a reload where it was', async () => {
    await course.startFree(run(freeSeed(1)));
    await catchOne();
    expect(open().state()).toEqual(course.state());
  });

  it('records a free run once and pays nothing', async () => {
    await course.startFree(run(freeSeed(1)));
    await catchOne();
    await press('end');
    expect(meta()).toMatchObject({ runs: 1, settled: freeSeed(1) });
    await open().settleStored();
    await course.settleStored();
    expect(meta().runs).toBe(1);
    expect(store.coins()).toBe(0);
  });

  it('keeps what was safe when an open free run is replaced, but not its points', async () => {
    await course.startFree(run(freeSeed(1)));
    await catchOne();
    await press('camp');
    const { done } = course.state()!;
    expect(done.length).toBeGreaterThan(0);
    await course.startFree(run(freeSeed(2)));
    expect(meta()).toMatchObject({ runs: 0, best: 0, settled: freeSeed(1) });
    expect(Object.values(meta().book).flat()).toEqual(expect.arrayContaining([done[0]!.id]));
    expect(course.run()?.seed).toBe(freeSeed(2));
  });

  it('pays the daily run once', async () => {
    await course.startDaily((day) => Promise.resolve(run(`safari:${day}`, day)));
    await catchOne();
    await press('end');
    const due = dailyCoins(course.state()!.banked);
    expect(due).toBeGreaterThanOrEqual(40);
    expect(course.payout()).toMatchObject({ due, granted: due });
    await open().settleStored();
    expect(store.coins()).toBe(due);
  });
});
