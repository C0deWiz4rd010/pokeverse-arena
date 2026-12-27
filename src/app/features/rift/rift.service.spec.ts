import { EnvironmentInjector, createEnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ModesStore } from '../../core/modes/modes.store';
import { appStore } from '../../core/storage/envelope-store';
import { BOON_IDS, familyOf } from '../../game/rift/boons';
import { ITEM_CAP, ITEM_IDS } from '../../game/rift/items';
import {
  EMPTY_RIFT_META,
  SEED_MOST,
  SETTLED_MOST,
  asRiftMeta,
  type RiftMeta,
} from '../../game/rift/meta';
import type { RiftState } from '../../game/rift/types';
import { startSession } from '../../game/run/session';
import { readJournal } from '../../game/progress/store';
import { RiftService } from './rift.service';
import { RiftRun, freshState } from './run/rift-run';
import { CLEARED, walkTo } from './run/walk.testing';

const RUN = 'pv:modes:rift:run';
const META = 'pv:modes:rift:meta';
const COINS = 'pv:modes:coins';
const PHASES = ['room', 'offer', 'fork', 'shop', 'rest', 'riddle'] as const;
const DOWN = { t: 'down', ticks: 90, kills: 3 } as const;

describe('RiftService', () => {
  const tabs: EnvironmentInjector[] = [];
  /** Opens the page in a tab of its own. */
  const open = (): RiftService => {
    const tab = createEnvironmentInjector(
      [ModesStore, RiftService],
      TestBed.inject(EnvironmentInjector),
    );
    tabs.push(tab);
    return tab.get(RiftService);
  };
  const flush = () => new Promise((resolve) => setTimeout(resolve));
  /** The `storage` event the other tabs get. */
  const hear = (key = RUN) => appStore.handleStorageEvent({ key });
  const data = <T>(key: string): T | null => {
    const text = localStorage.getItem(key);
    return text === null ? null : (JSON.parse(text) as { data: T }).data;
  };
  const slot = () => data<{ seed: string; state: RiftState }>(RUN);
  const kept = () => asRiftMeta(data(META)) ?? EMPTY_RIFT_META;
  /** What the modes have paid out so far. */
  const coins = () => data<{ total: number }>(COINS)?.total ?? 0;
  /** So many coins are left under the limit of today. */
  const leave = (left: number) => TestBed.inject(ModesStore).award('safari', 150 - left);
  /** A run in the slot, as a page left it. */
  const put = (seed: string, state: unknown) =>
    localStorage.setItem(
      RUN,
      JSON.stringify({ v: 1, data: startSession('rift', seed, () => state as RiftState) }),
    );
  const started = async (species = 25) => {
    const rift = open();
    expect(await rift.start(species)).toBeNull();
    return { rift, run: rift.play()! };
  };
  /** The browser refuses to write this key until the returned function is called. */
  const refuse = (...keys: string[]) => {
    const write = Storage.prototype.setItem.bind(localStorage);
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
      if (keys.includes(key)) throw new DOMException('full', 'QuotaExceededError');
      write(key, value);
    });
    return () => spy.mockRestore();
  };

  beforeEach(() => localStorage.clear());
  afterEach(() => {
    for (const tab of tabs.splice(0)) tab.destroy();
    localStorage.clear();
  });

  describe('saves', () => {
    it('every run from its first room on, and who plays it', async () => {
      const { rift, run } = await started(4);
      expect(slot()).toMatchObject({ seed: run.seed, state: { phase: 'room', room: 0, rev: 0 } });
      expect(kept().last).toBe(4);
      expect(rift.open()?.state).toEqual(run.state());
      expect((await started(4)).run.seed).not.toBe(run.seed);
    });

    it('every accepted action, and nothing that was refused', async () => {
      const { run } = await started();
      expect(run.act(CLEARED)).toBe(true);
      expect(slot()!.state).toEqual(run.state());
      const before = localStorage.getItem(RUN);
      expect(run.act(CLEARED)).toBe(false);
      expect(localStorage.getItem(RUN)).toBe(before);
    });

    it.each(PHASES)('%s, so that it is the same after two reloads', async (phase) => {
      // Every room has cards after it, but not every run a trader early on.
      put('a', walkTo(new RiftRun('a', freshState()), phase).state());
      const before = slot()!.state;
      for (const time of [1, 2]) {
        const rift = open();
        await flush();
        expect(await rift.resume()).toBe(true);
        const now = rift.play()!;
        // Only a room begins anew; whoever chooses cards has lost nothing.
        const again = phase === 'room' ? time : 0;
        expect(now.state()).toEqual({
          ...before,
          restarts: before.restarts + again,
          roomRestarts: before.roomRestarts + again,
          rev: before.rev + again,
        });
        expect(slot()!.state).toEqual(now.state());
      }
    });

    it('help that comes in the middle of a room, and still nothing of the fight', async () => {
      const { run } = await started();
      const before = run.state();
      const assist = { tempo: 85, warnPct: 100, damagePct: 100 } as const;
      expect(run.act({ t: 'assist', assist })).toBe(true);
      const rift = open();
      await rift.resume();
      expect(rift.play()!.state()).toMatchObject({
        phase: 'room',
        room: before.room,
        hp: before.hp,
        path: before.path,
        assist,
        eased: assist,
        roomRestarts: 1,
      });
    });

    it('less than 2 kB, also in the biggest case', async () => {
      // As long as the seeds of real runs get.
      const seed = 'z'.repeat(14);
      const run = walkTo(new RiftRun(seed, freshState(448)), 'offer');
      while (run.state().room < 13 || run.state().phase !== 'offer') {
        walkTo(run, 'room');
        run.act(CLEARED);
        if (run.state().phase === 'end') break;
      }
      const all = BOON_IDS.filter((id) => run.map.families.includes(familyOf(id)));
      const items = ITEM_IDS.slice(0, ITEM_CAP);
      const count = 999_999;
      put(seed, {
        ...run.state(),
        build: { boons: all.map((id) => ({ id, rank: 2 })), items },
        perks: { hp: 3, rerolls: 3, sparks: 3, items: ITEM_IDS },
        ...{ sparks: count, shards: count, ticks: count, kills: count, rev: count },
        ...{ restarts: count, roomRestarts: count },
        assist: { tempo: 100, warnPct: 160, damagePct: 100 },
        eased: { tempo: 100, warnPct: 160, damagePct: 100 },
      });
      const rift = open();
      expect(rift.open()).not.toBeNull();
      expect(rift.open()!.state.build.boons.length).toBe(all.length);
      await rift.resume();
      rift.play()!.act({ t: 'quit' });
      const { length } = localStorage.getItem(RUN)!;
      expect(length).toBeLessThan(2000);
      // What stays between the runs is small as well.
      expect(localStorage.getItem(META)!.length).toBeLessThan(2000);
    });
  });

  describe('a run that is over', () => {
    it.each<[string, (run: RiftRun) => void, Partial<RiftMeta>]>([
      ['won', (run) => walkTo(run, 'end'), { wins: 1, best: 15, won: [25] }],
      ['lost', (run) => run.act(DOWN), { wins: 0, best: 1, won: [] }],
      ['given up', (run) => run.act({ t: 'quit' }), { wins: 0, best: 1, won: [] }],
    ])('and %s keeps its shards and counts once', async (_, end, meta) => {
      const { rift, run } = await started();
      end(run);
      await flush();
      const { shards } = run.state();
      expect(kept()).toMatchObject({ settled: [run.seed], runs: 1, shards, ...meta });
      expect(rift.meta()).toEqual(kept());
      expect([rift.open(), rift.over()?.state]).toEqual([null, run.state()]);

      // Twice loaded anew: the result is still there, and nothing counts again.
      for (let n = 0; n < 2; n++) {
        const again = open();
        await flush();
        expect(again.over()?.state).toEqual(run.state());
        expect(kept().runs).toBe(1);
      }
      await rift.putAway();
      expect([slot(), rift.over()]).toEqual([null, null]);
      expect(open().over()).toBeNull();
      expect(kept()).toMatchObject({ runs: 1, shards });
    });

    it.each([
      ['the longest seed that can be kept', SEED_MOST, 1],
      ['a longer one, which is none', SEED_MOST + 20, 0],
    ])('counts at most once with %s, and lets the next one start', async (_, length, times) => {
      for (const phase of ['offer', 'end'] as const) {
        localStorage.clear();
        const { state } = walkTo(new RiftRun('a', freshState()), 'offer');
        put(phase[0]!.repeat(length), { ...state(), phase });
        for (let n = 0; n < 3; n++) {
          const rift = open();
          await flush();
          expect(await rift.start(25)).toBeNull();
        }
        // The two that were started here gave way to the next one.
        expect(kept()).toMatchObject({ runs: times + 2, shards: 2 * times });
      }
    });

    it('gives way to the next one without being put away', async () => {
      const { rift, run } = await started();
      run.act(DOWN);
      expect(await rift.start(1)).toBeNull();
      expect(slot()).toMatchObject({ state: { species: 1, phase: 'room' } });
      expect(slot()!.seed).not.toBe(run.seed);
      expect(kept()).toMatchObject({ runs: 1, last: 1 });
    });

    it('counts everybody, and writes down what was seen on the way', async () => {
      const { rift, run } = await started();
      walkTo(run, 'offer');
      const cards = run.offers().flatMap((card) => (card.t === 'boon' ? [card.id] : []));
      expect(kept().seen.boons).toEqual(expect.arrayContaining(cards));
      expect(kept().seen.foes.length).toBeGreaterThan(0);
      expect(rift.meta().seen).toEqual(kept().seen);
      expect(kept().runs).toBe(0);
    });
  });

  describe('a tab that dies after any single write', () => {
    /** Everything in the store after each write, one after the other. */
    async function record(work: () => Promise<unknown>): Promise<Record<string, string>[]> {
      const all: Record<string, string>[] = [];
      const write = Storage.prototype.setItem.bind(localStorage);
      const drop = Storage.prototype.removeItem.bind(localStorage);
      const note = () => all.push({ ...localStorage });
      const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
        write(key, value);
        note();
      });
      const remove = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation((key) => {
        drop(key);
        note();
      });
      note();
      await work();
      await flush();
      set.mockRestore();
      remove.mockRestore();
      return all;
    }
    const goBack = (to: Record<string, string>) => {
      localStorage.clear();
      for (const [key, value] of Object.entries(to)) localStorage.setItem(key, value);
    };

    it('has counted the run exactly once in the end, whether it was lost or won', async () => {
      for (const end of ['down', 'won'] as const) {
        localStorage.clear();
        const { rift, run } = await started();
        if (end === 'won') {
          while (run.state().room < 14 || run.state().phase !== 'room') {
            if (run.state().phase === 'room') run.act(CLEARED);
            walkTo(run, 'room');
          }
        } else {
          walkTo(run, 'offer');
          walkTo(run, 'room');
        }
        const writes = await record(async () => {
          run.act(end === 'won' ? CLEARED : DOWN);
          await flush();
          await rift.putAway();
        });
        const { shards } = run.state();
        expect(shards).toBeGreaterThan(0);
        // The end, what stays of it, and the empty slot.
        expect(writes.length).toBeGreaterThanOrEqual(4);
        for (const state of writes.slice(1)) {
          goBack(state);
          for (let n = 0; n < 2; n++) {
            const rift = open();
            await flush();
            await rift.putAway();
            expect(kept()).toMatchObject({ runs: 1, shards, wins: Number(end === 'won') });
            expect(coins()).toBe(end === 'won' ? 100 : 0);
          }
          expect(slot()).toBeNull();
        }
      }
    });

    it('never has two runs, and loses the old one at most between its two writes', async () => {
      const { rift, run } = await started();
      walkTo(run, 'offer');
      const old = run.seed;
      const { shards } = run.state();
      const writes = await record(() => rift.start(7));
      const ends: string[] = [];
      for (const state of writes) {
        goBack(state);
        const again = open();
        await flush();
        const isOld = again.open()?.seed === old;
        const isBanked = kept().settled.includes(old);
        expect(isOld && isBanked).toBe(false);
        expect(kept().shards).toBe(isBanked ? shards : 0);
        ends.push(isOld ? 'old' : isBanked ? 'kept' : 'lost');
      }
      // The one gap that the shared course has as well: the other order would lose far more.
      expect(ends.filter((one) => one === 'lost')).toHaveLength(1);
      expect([ends[0], ends.at(-1)]).toEqual(['old', 'kept']);
    });
  });

  describe('a browser that refuses to save', () => {
    it('starts nothing, and leaves the open run where it is', async () => {
      const { rift, run } = await started();
      run.act(CLEARED);
      for (const key of [RUN, META]) {
        const allow = refuse(key);
        expect(await rift.start(4)).toBe('unsaved');
        allow();
        expect(slot()).toMatchObject({ seed: run.seed, state: run.state() });
        expect(rift.open()?.seed).toBe(run.seed);
      }
      expect(kept().runs).toBe(0);
    });

    it('lets you play on, says it, and has everything as soon as it saves again', async () => {
      const { rift, run } = await started();
      const allow = refuse(RUN);
      run.act(CLEARED);
      expect([rift.isBehind(), rift.notice()?.kind]).toEqual([true, 'unsaved']);
      expect(slot()!.state.phase).toBe('room');
      allow();
      walkTo(run, 'room');
      expect(rift.isBehind()).toBe(false);
      expect(slot()!.state).toEqual(run.state());
    });

    it('keeps a run that is over until its shards are counted', async () => {
      const { rift, run } = await started();
      walkTo(run, 'offer');
      const allow = refuse(META);
      run.act({ t: 'quit' });
      await flush();
      expect(rift.isUnsaved()).toBe(true);
      // Reading it does not empty the slot, and no other run may take its place.
      await rift.putAway();
      expect(slot()!.seed).toBe(run.seed);
      expect(await rift.start(4)).toBe('unsaved');
      allow();
      document.dispatchEvent(new Event('visibilitychange'));
      await flush();
      expect(rift.isUnsaved()).toBe(false);
      expect(kept()).toMatchObject({ runs: 1, shards: run.state().shards });
    });

    it('settles an end that only this tab knows before the next run', async () => {
      const { rift, run } = await started();
      const allow = refuse(RUN, META);
      run.act(DOWN);
      await flush();
      expect(await rift.start(4)).toBe('unsaved');
      allow();
      expect(await rift.start(4)).toBeNull();
      expect(kept()).toMatchObject({ runs: 1, settled: [run.seed] });
    });

    it('can play without saving, and nothing stays of that', async () => {
      const allow = refuse(RUN, META);
      const rift = open();
      expect(await rift.start(4)).toBe('unsaved');
      rift.startTrial(4);
      const run = rift.play()!;
      walkTo(run, 'end');
      await flush();
      allow();
      expect([rift.isTrial(), rift.isBehind(), rift.isUnsaved()]).toEqual([true, false, false]);
      expect([slot(), data(META)]).toEqual([null, null]);
      rift.leaveTrial();
      expect([rift.isTrial(), rift.over()]).toEqual([false, null]);
    });
  });

  describe('the first win', () => {
    const win = async () => {
      const { rift, run } = await started();
      walkTo(run, 'end');
      await flush();
      return rift;
    };

    it('pays 100 coins once, and no other end pays anything', async () => {
      const { rift: loser, run } = await started();
      run.act(DOWN);
      await flush();
      expect([coins(), loser.firstWin()]).toEqual([0, null]);
      const rift = await win();
      expect(rift.firstWin()).toMatchObject({ due: 100, granted: 100 });
      expect(coins()).toBe(100);
      // The result of the next run says nothing about it any more.
      expect(await rift.start(1)).toBeNull();
      expect(rift.firstWin()).toBeNull();
      walkTo(rift.play()!, 'end');
      await flush();
      expect([kept().wins, coins(), rift.firstWin()]).toEqual([2, 100, null]);
    });

    it('is cut by the limit of the day, and every visit asks for the rest', async () => {
      vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T12:00:00Z') });
      leave(30);
      const rift = await win();
      expect(rift.firstWin()).toMatchObject({ due: 100, granted: 30 });
      const later = open();
      await flush();
      expect(later.firstWin()).toMatchObject({ due: 70, granted: 0 });
      vi.setSystemTime(new Date('2026-12-24T12:00:00Z'));
      // Also a tab that was open all night.
      document.dispatchEvent(new Event('visibilitychange'));
      await flush();
      expect(coins()).toBe(120 + 100);
      expect(rift.firstWin()).toMatchObject({ due: 100, granted: 100 });
      const last = open();
      await flush();
      expect(last.firstWin()).toBeNull();
      vi.useRealTimers();
    });

    it('comes later when the browser refuses to save it', async () => {
      const allow = refuse(COINS);
      const rift = await win();
      expect(rift.firstWin()).toMatchObject({ due: 100, granted: 0, unsaved: true });
      allow();
      document.dispatchEvent(new Event('visibilitychange'));
      await flush();
      expect(rift.firstWin()).toMatchObject({ due: 100, granted: 100 });
      expect(rift.firstWin()).not.toHaveProperty('unsaved');
    });

    it('is no win before it is recorded, and never one of a run that is only tried out', async () => {
      const allow = refuse(META);
      const rift = await win();
      expect([rift.firstWin(), coins()]).toEqual([null, 0]);
      allow();
      await rift.settleAgain();
      expect(coins()).toBe(100);
      localStorage.clear();
      const other = open();
      other.startTrial(25);
      walkTo(other.play()!, 'end');
      await flush();
      expect([other.firstWin(), coins()]).toEqual([null, 0]);
    });
  });

  it('writes a run into the diary that came to its end, not one that was ended', async () => {
    const acts = () => readJournal(appStore).days.flatMap((day) => day.acts);
    const { run } = await started();
    run.act({ t: 'quit' });
    await flush();
    expect([kept().runs, acts()]).toEqual([1, []]);
    const { run: next } = await started();
    next.act(DOWN);
    // The diary has a chunk of its own.
    await vi.waitFor(() => expect(acts()).toEqual(['rift']), { timeout: 8000, interval: 20 });
  });

  describe('two tabs', () => {
    it('go on where the other one is, and the older one does nothing any more', async () => {
      const { rift: a, run: old } = await started();
      const b = open();
      await b.resume();
      const run = b.play()!;
      run.act(CLEARED);
      // Not even without the message of the browser.
      expect(old.act(DOWN)).toBe(false);
      expect(a.notice()?.kind).toBe('synced');
      expect(slot()!.state).toEqual(run.state());
      expect(old.act({ t: 'quit' })).toBe(false);
      expect(a.open()?.state).toEqual(run.state());
      expect(kept().runs).toBe(0);
    });

    it('hear of each other, but not in the middle of a trial', async () => {
      const { rift: a } = await started();
      const b = open();
      await b.resume();
      hear();
      expect(a.notice()?.kind).toBe('synced');
      const c = open();
      c.startTrial(25, 'a');
      b.play()!.act(CLEARED);
      hear();
      expect([c.notice(), c.play()!.seed]).toEqual([null, 'a']);
    });

    it('ask again when the run has moved on since the question', async () => {
      const { rift: a } = await started();
      const b = open();
      await b.resume();
      b.play()!.act(CLEARED);
      expect(await a.start(4)).toBe('elsewhere');
      expect(a.open()?.state.phase).toBe('offer');
      expect(await a.start(4)).toBeNull();
      expect(kept()).toMatchObject({ runs: 1, best: 1 });
    });

    it('count a run once that ends in both', async () => {
      const { rift: a, run } = await started();
      run.act(DOWN);
      const b = open();
      await Promise.all([a.settleAgain(), b.settleAgain(), flush()]);
      await Promise.all([a.putAway(), b.putAway()]);
      expect(kept()).toMatchObject({ runs: 1 });
      expect(slot()).toBeNull();
    });

    it('leave the new run of the other one alone when the old result is put away', async () => {
      const { rift: a, run } = await started();
      run.act(DOWN);
      const b = open();
      await flush();
      expect(await b.start(4)).toBeNull();
      const { seed } = slot()!;
      await a.putAway();
      expect(slot()!.seed).toBe(seed);
    });
  });

  describe('a save that is damaged or old', () => {
    it('is put right where that is possible', async () => {
      const run = walkTo(new RiftRun('a', freshState()), 'offer');
      put('a', { ...run.state(), hp: 99_999, sparks: -4, daily: true, cheat: 1 });
      const rift = open();
      expect(rift.open()!.state).toMatchObject({ phase: 'offer', sparks: 0, daily: false });
      expect(rift.open()!.state.hp).toBeLessThan(1000);
      await rift.resume();
      expect(rift.play()!.act({ t: 'pick', i: 0 })).toBe(true);
      expect(slot()!.state).toMatchObject({ phase: 'fork', daily: false });
    });

    it.each<[string, () => void]>([
      ['no JSON', () => localStorage.setItem(RUN, '{"v":1,"data"')],
      ['another mode', () => put('a', { rounds: 3 })],
      ['a room that is not on the map', () => put('a', { ...freshState(), room: 40 })],
    ])('is no run when it is %s, and a new one can start', async (_, damage) => {
      damage();
      const rift = open();
      expect([rift.open(), rift.over(), await rift.resume()]).toEqual([null, null, false]);
      expect(await rift.start(25)).toBeNull();
      expect(slot()!.state.phase).toBe('room');
    });

    it('does not bring back a run that has been counted', async () => {
      const { run } = await started();
      const before = localStorage.getItem(RUN)!;
      run.act(DOWN);
      await flush();
      localStorage.setItem(RUN, before);
      const rift = open();
      expect(rift.open()).toBeNull();
      expect(await rift.resume()).toBe(false);
      expect(await rift.start(25)).toBeNull();
      expect(kept().runs).toBe(1);
    });

    it('loses of the progress only what is broken', async () => {
      const meta = { ...EMPTY_RIFT_META, shards: 80, runs: 3, wins: 'x', settled: ['old'] };
      localStorage.setItem(META, JSON.stringify({ v: 1, data: meta }));
      const { rift, run } = await started();
      expect(rift.meta()).toMatchObject({ shards: 80, runs: 3, wins: 0, last: 25 });
      run.act(DOWN);
      expect(kept()).toMatchObject({ shards: 80, runs: 4, settled: ['old', run.seed] });
      expect(kept().settled.length).toBeLessThanOrEqual(SETTLED_MOST);
    });
  });
});
