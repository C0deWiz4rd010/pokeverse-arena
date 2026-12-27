/** The Daily Run beside the free one: one scored try a day, what it pays, and what a dying tab leaves. */
import { EnvironmentInjector, createEnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ModesStore } from '../../core/modes/modes.store';
import { appStore } from '../../core/storage/envelope-store';
import { readJournal } from '../../game/progress/store';
import { dailyHero, dailyRun, dailySeed } from '../../game/rift/daily';
import { EMPTY_RIFT_META, asRiftMeta } from '../../game/rift/meta';
import { shardsOf } from '../../game/rift/risk';
import type { RiftState } from '../../game/rift/types';
import type { DailyRunRecord } from '../../game/run/daily-run';
import { startSession } from '../../game/run/session';
import { RiftService } from './rift.service';
import { RiftRun } from './run/rift-run';
import { CLEARED, walkTo } from './run/walk.testing';

const FREE = 'pv:modes:rift:run';
const DAYRUN = 'pv:modes:rift:dayrun';
const DAILY = 'pv:modes:rift:daily';
const META = 'pv:modes:rift:meta';
const COINS = 'pv:modes:coins';
const DOWN = { t: 'down', ticks: 90, kills: 3 } as const;
const [YESTERDAY, TODAY, TOMORROW] = ['2026-12-26', '2026-12-27', '2026-12-28'] as const;

describe('the Daily Run', () => {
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
  const goTo = (day: string, time = '12:00:00') => vi.setSystemTime(new Date(`${day}T${time}Z`));
  const hear = (key = DAYRUN) => appStore.handleStorageEvent({ key });
  const data = <T>(key: string): T | null => {
    const text = localStorage.getItem(key);
    return text === null ? null : (JSON.parse(text) as { data: T }).data;
  };
  const slot = (key = DAYRUN) => data<{ seed: string; day?: string; state: RiftState }>(key);
  const kept = () => asRiftMeta(data(META)) ?? EMPTY_RIFT_META;
  const record = () => data<DailyRunRecord>(DAILY);
  const coins = () => data<{ total: number }>(COINS)?.total ?? 0;
  /** The first win is paid already, so only the coins of the day are counted. */
  const paidBefore = () => TestBed.inject(ModesStore).milestone('rift:first-win', 100);
  const put = (day: string, state: unknown, seed = dailySeed(day)) =>
    localStorage.setItem(
      DAYRUN,
      JSON.stringify({ v: 1, data: startSession('rift', seed, () => state as RiftState, { day }) }),
    );
  const refuse = (...keys: string[]) => {
    const write = Storage.prototype.setItem.bind(localStorage);
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
      if (keys.includes(key)) throw new DOMException('full', 'QuotaExceededError');
      write(key, value);
    });
    return () => spy.mockRestore();
  };
  const started = async () => {
    const rift = open();
    expect(await rift.startDaily()).toBeNull();
    return { rift, run: rift.play()! };
  };
  /** Through all rooms before `room`, and into it. */
  const walkInto = (run: RiftRun, room: number) => {
    for (let n = 0; n < 99 && run.state().room < room; n++) {
      if (run.state().phase === 'room') run.act(CLEARED);
      walkTo(run, 'room');
    }
    expect(run.state()).toMatchObject({ room, phase: 'room' });
    return run;
  };

  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    goTo(TODAY);
  });
  afterEach(() => {
    for (const tab of tabs.splice(0)) tab.destroy();
    localStorage.clear();
    vi.useRealTimers();
  });

  describe('today', () => {
    it('is the same for two profiles, whatever they own', async () => {
      const runs = [];
      for (const own of [
        {},
        {
          camp: { hp: 3, rerolls: 3, sparks: 3, heroes: [105], packs: [1, 2] },
          risk: 5,
          wins: 9,
          runs: 9,
          last: 105,
        },
      ]) {
        localStorage.clear();
        const meta = { ...EMPTY_RIFT_META, ...own };
        localStorage.setItem(META, JSON.stringify({ v: 1, data: meta }));
        const { rift, run } = await started();
        expect(rift.daily()).toMatchObject({ state: 'running', hero: dailyHero(TODAY) });
        const first = run.state();
        walkTo(run, 'offer');
        runs.push({ seed: run.seed, first, map: run.map, offers: run.offers() });
      }
      expect(runs[1]).toEqual(runs[0]);
      expect(runs[0]!.first).toMatchObject({ species: dailyHero(TODAY), risk: 1, daily: true });
    });

    it('is booked before the run begins, and can be played once', async () => {
      const { rift, run } = await started();
      expect(record()).toMatchObject({ key: TODAY, finished: false, days: 1, streak: 1 });
      expect(slot()).toMatchObject({ seed: 'rift-2026-12-27', day: TODAY });
      expect([rift.isDaily(), rift.daily().state]).toEqual([true, 'running']);
      paidBefore();
      walkInto(run, 6).act(DOWN);
      await flush();
      expect(rift.payout()).toMatchObject({ day: TODAY, due: 20, granted: 20 });
      expect(record()).toMatchObject({ finished: true, result: 6 });
      expect(rift.daily()).toMatchObject({
        state: 'done',
        rooms: 6,
        best: 6,
        streak: 1,
        run: null,
      });
      const { shards } = kept();
      expect(shards).toBe(shardsOf(run.state()));

      expect(await rift.startDaily()).toBe('done');
      await rift.putAway();
      expect(slot()).toBeNull();
      for (const again of [rift, open()]) expect(await again.startDaily()).toBe('done');
      expect([coins(), kept().shards, kept().runs]).toEqual([120, shards, 1]);
      expect([slot(), open().daily().state]).toEqual([null, 'done']);
    });

    it('stays done when only the record of the day is lost', async () => {
      const { rift, run } = await started();
      paidBefore();
      walkInto(run, 5).act(DOWN);
      await flush();
      await rift.putAway();
      localStorage.removeItem(DAILY);
      const other = open();
      expect(other.daily().state).toBe('done');
      expect(await other.startDaily()).toBe('done');
      expect(coins()).toBe(120);
    });

    it('leaves who you played last and the levels of risk alone', async () => {
      const { rift, run } = await started();
      expect(kept().last).toBeNull();
      walkTo(run, 'end');
      await flush();
      expect(kept()).toMatchObject({ wins: 1, risk: 0, best: 15, won: [dailyHero(TODAY)] });
      expect(rift.daily().rooms).toBe(15);
    });
  });

  describe('beside a free run', () => {
    it('leaves it as it is, and the other way round', async () => {
      const rift = open();
      expect(await rift.start(4)).toBeNull();
      const free = rift.play()!;
      free.act(CLEARED);
      const before = localStorage.getItem(FREE);
      expect(await rift.startDaily()).toBeNull();
      const day = rift.play()!;
      expect([day.seed, day.state().daily]).toEqual([dailySeed(TODAY), true]);
      expect(localStorage.getItem(FREE)).toBe(before);
      expect(rift.open()!.seed).toBe(free.seed);
      day.act(CLEARED);
      const own = localStorage.getItem(DAYRUN);

      expect(await rift.resume()).toBe(true);
      expect([rift.isDaily(), rift.play()!.seed]).toEqual([false, free.seed]);
      rift.play()!.act({ t: 'pick', i: 0 });
      expect(await rift.start(7)).toBeNull();
      expect(localStorage.getItem(DAYRUN)).toBe(own);
      expect(rift.daily()).toMatchObject({ state: 'running', isOld: false });

      expect(await rift.resumeDaily()).toBe(true);
      expect(rift.play()!.state()).toEqual(day.state());
      rift.play()!.act({ t: 'quit' });
      await flush();
      expect(rift.open()!.state.species).toBe(7);
      expect(kept().runs).toBe(2);
    });

    it('does not bring old news of the other one on screen', async () => {
      const { rift } = await started();
      const other = open();
      await other.resumeDaily();
      hear();
      expect(rift.notice()?.kind).toBe('synced');
      expect(await rift.start(4)).toBeNull();
      expect(rift.notice()).toBeNull();
      await rift.resumeDaily();
      // The same news, heard before.
      expect(rift.notice()).toBeNull();
      const { state } = slot()!;
      put(TODAY, { ...state, rev: state.rev + 1 });
      hear();
      expect(rift.notice()?.kind).toBe('synced');
    });

    it('shows one result after the other when nobody has read either', async () => {
      const { rift, run } = await started();
      run.act(DOWN);
      await rift.start(4);
      rift.play()!.act(DOWN);
      await flush();
      const later = open();
      await flush();
      const seen = [];
      while (later.showUnread()) {
        seen.push([later.isDaily(), later.play()!.state().species]);
        await later.putAway();
      }
      expect(seen).toEqual([
        [false, 4],
        [true, dailyHero(TODAY)],
      ]);
      expect([slot(), slot(FREE), kept().runs]).toEqual([null, null, 2]);
    });
  });

  describe('a room that begins anew', () => {
    it('is free once, then costs half the HP, then the run', async () => {
      const { run } = await started();
      paidBefore();
      walkInto(run, 5);
      const { hp } = run.state();
      const seen = [];
      for (let n = 0; n < 3; n++) {
        // Loaded anew each time.
        const rift = open();
        await flush();
        const { next } = rift.daily();
        expect(await rift.resumeDaily()).toBe(true);
        const { phase, room, roomRestarts, hp: now } = rift.play()!.state();
        seen.push([next, phase, room, roomRestarts, now]);
      }
      expect(seen).toEqual([
        ['free', 'room', 5, 1, hp],
        ['half', 'room', 5, 2, Math.floor(hp / 2)],
        ['defeat', 'end', 5, 3, 0],
      ]);
      await flush();
      // A defeat like any other: the first zone is paid, and the day is over.
      expect(record()).toMatchObject({ finished: true, result: 5 });
      expect(coins()).toBe(120);
      const last = open();
      expect([await last.resumeDaily(), last.showUnread()]).toEqual([false, true]);
    });

    it('counts for each room of its own, and never while you choose', async () => {
      const { run } = await started();
      const rift = open();
      await rift.resumeDaily();
      const now = rift.play()!;
      now.act(CLEARED);
      for (let n = 0; n < 4; n++) expect(await rift.resumeDaily()).toBe(true);
      expect(rift.play()!.state()).toMatchObject({ phase: 'offer', restarts: 1 });
      walkTo(rift.play()!, 'room');
      expect(rift.daily().next).toBe('free');
      expect(run.act(DOWN)).toBe(false);
    });
  });

  describe('its coins', () => {
    it('come with the first win on top, the limit keeps back only what is paid later', async () => {
      const { rift, run } = await started();
      walkTo(run, 'end');
      await flush();
      expect(rift.payout()).toMatchObject({ due: 80, granted: 80 });
      expect(rift.firstWin()).toMatchObject({ due: 100, granted: 70 });
      expect(coins()).toBe(150);
      for (let n = 0; n < 2; n++) open();
      await flush();
      expect(coins()).toBe(150);
      goTo(TOMORROW);
      open();
      await flush();
      expect(coins()).toBe(180);
      open();
      await flush();
      expect(coins()).toBe(180);
    });

    it('do not bring the first win a second time', async () => {
      const rift = open();
      await rift.start(25);
      walkTo(rift.play()!, 'end');
      await flush();
      expect(coins()).toBe(100);
      expect(await rift.startDaily()).toBeNull();
      expect([rift.payout(), rift.firstWin()]).toEqual([null, null]);
      expect(rift.coinsLeft()).toBe(50);
      walkTo(rift.play()!, 'end');
      await flush();
      expect(rift.payout()).toMatchObject({ due: 80, granted: 50 });
      expect(rift.firstWin()).toBeNull();
      expect([coins(), kept().wins]).toEqual([150, 2]);
    });

    it('are none for a run you end yourself, and the day is used up', async () => {
      const { rift, run } = await started();
      paidBefore();
      walkInto(run, 6).act({ t: 'quit' });
      await flush();
      expect(rift.payout()).toMatchObject({ due: 0, granted: 0 });
      expect(rift.daily()).toMatchObject({ state: 'done', rooms: 6 });
      expect(await rift.startDaily()).toBe('done');
      expect(coins()).toBe(100);
      expect(kept()).toMatchObject({ runs: 1, shards: shardsOf(run.state()) });
      expect(readJournal(appStore).days.flatMap((day) => day.acts)).toEqual([]);
    });

    it('come with a line in the diary when the run came to its end', async () => {
      const { run } = await started();
      run.act(DOWN);
      const acts = () => readJournal(appStore).days.flatMap((day) => day.acts);
      await vi.waitFor(() => expect(acts()).toEqual(['rift']), { timeout: 8000, interval: 20 });
    });
  });

  describe('a run of yesterday', () => {
    const left = async (room = 11) => {
      goTo(YESTERDAY);
      const { run } = await started();
      walkInto(run, room);
      paidBefore();
      goTo(TODAY);
      return run;
    };

    it('can be finished and is paid for its own day', async () => {
      await left();
      const rift = open();
      await flush();
      expect(rift.daily()).toMatchObject({ state: 'open', isOld: true, next: 'free', rooms: 0 });
      expect(await rift.resumeDaily()).toBe(true);
      rift.play()!.act(DOWN);
      await flush();
      expect(rift.payout()).toMatchObject({ day: YESTERDAY, due: 40, granted: 40 });
      expect(record()).toMatchObject({ key: YESTERDAY, finished: true, result: 11 });
      // Today is still to come.
      expect(await rift.startDaily()).toBeNull();
      expect(rift.payout()).toBeNull();
      expect(record()).toMatchObject({ key: TODAY, finished: false, streak: 2 });
      expect(kept().runs).toBe(1);
    });

    it('gives way to the one of today: its shards stay, and it earns nothing', async () => {
      const old = await left();
      const rift = open();
      await flush();
      const before = coins();
      expect(await rift.startDaily()).toBeNull();
      expect(slot()).toMatchObject({ day: TODAY, seed: dailySeed(TODAY) });
      expect(kept()).toMatchObject({
        runs: 1,
        shards: shardsOf(old.state()),
        settled: [dailySeed(YESTERDAY)],
      });
      expect(record()).toMatchObject({ key: TODAY, finished: false, best: 11, streak: 2 });
      expect(coins()).toBe(before);
      expect(old.act(DOWN)).toBe(false);
      expect(kept().runs).toBe(1);
    });

    it('goes on over midnight', async () => {
      goTo(TODAY, '23:59:50');
      const { rift, run } = await started();
      paidBefore();
      walkInto(run, 6);
      goTo(TOMORROW, '00:00:10');
      document.dispatchEvent(new Event('visibilitychange'));
      expect(rift.notice()).toBeNull();
      expect(rift.daily()).toMatchObject({ isOld: true, state: 'open', hero: dailyHero(TOMORROW) });
      expect(run.act(DOWN)).toBe(true);
      await flush();
      expect(rift.payout()).toMatchObject({ day: TODAY, granted: 20 });
      expect(record()).toMatchObject({ key: TODAY, finished: true });
      expect(await rift.startDaily()).toBeNull();
      expect(rift.play()!.state().species).toBe(dailyHero(TOMORROW));
    });

    it('does not begin with another Pokémon than the one you were shown', async () => {
      goTo(TODAY, '23:59:59');
      const rift = open();
      expect(rift.daily().hero).toBe(dailyHero(TODAY));
      goTo(TOMORROW, '00:00:01');
      expect(await rift.startDaily()).toBe('elsewhere');
      expect([slot(), record()]).toEqual([null, null]);
      expect(rift.daily().hero).toBe(dailyHero(TOMORROW));
      expect(await rift.startDaily()).toBeNull();
      expect(slot()!.day).toBe(TOMORROW);
    });
  });

  describe('a tab that dies after any single write', () => {
    /** Everything in the store after each write, one after the other. */
    async function writesOf(work: () => Promise<unknown>): Promise<Record<string, string>[]> {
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

    it('at the end has counted the run once, and never paid it twice', async () => {
      const { rift, run } = await started();
      walkInto(run, 14);
      const writes = await writesOf(async () => {
        run.act(CLEARED);
        await flush();
        await rift.putAway();
      });
      const shards = shardsOf(run.state());
      expect(writes.length).toBeGreaterThanOrEqual(6);
      const paid = [];
      for (const state of writes.slice(1)) {
        goBack(state);
        for (let n = 0; n < 2; n++) {
          const again = open();
          await flush();
          if (again.showUnread()) await again.putAway();
          expect(again.daily()).toMatchObject({ state: 'done', rooms: 15 });
          expect(await again.startDaily()).toBe('done');
          expect(kept()).toMatchObject({ runs: 1, wins: 1, shards });
        }
        expect(slot()).toBeNull();
        paid.push(coins());
      }
      // Between the day and its coins a tab can lose them, and only there: it is the price for never
      // paying twice. The first win comes all the same.
      expect(paid.filter((one) => one !== 150)).toEqual([100]);
    });

    it('at the start has one try for today, and no two runs', async () => {
      goTo(YESTERDAY);
      const { run } = await started();
      walkInto(run, 6);
      const shards = shardsOf(run.state());
      goTo(TODAY);
      const rift = open();
      await flush();
      const writes = await writesOf(() => rift.startDaily());
      for (const state of writes) {
        goBack(state);
        const again = open();
        await flush();
        const isOld = again.daily().isOld;
        expect(kept().shards).toBe(isOld ? 0 : shards);
        expect(
          await (again.daily().state === 'running' ? again.resumeDaily() : again.startDaily()),
        ).toBeOneOf([true, null]);
        expect(slot()).toMatchObject({ day: TODAY, state: { room: 0 } });
        expect(record()).toMatchObject({ key: TODAY, finished: false, days: 2 });
        expect(kept()).toMatchObject({ runs: 1, shards });
        expect(coins()).toBe(0);
      }
      // And whoever wants to go on with the older run can do that only as long as it can still be paid.
      const ends = [];
      for (const state of writes) {
        goBack(state);
        const again = open();
        await flush();
        if (!again.daily().isOld) continue;
        expect(await again.resumeDaily()).toBe(true);
        again.play()!.act(DOWN);
        await flush();
        ends.push([again.payout()?.due, coins(), kept().runs]);
        expect(record()).toMatchObject({ key: YESTERDAY, finished: true });
      }
      expect(ends).toEqual([[20, 20, 1]]);
    });

    it('while the older run gives way is not offered it again in another tab either', async () => {
      goTo(YESTERDAY);
      const { run } = await started();
      walkInto(run, 6);
      goTo(TODAY);
      const other = open();
      await flush();
      // The tab that closed the day is gone before it has counted the run.
      const closed = { ...record()!, finished: true, result: 6 };
      localStorage.setItem(DAILY, JSON.stringify({ v: 1, data: closed }));
      expect(await other.resumeDaily()).toBe(false);
      expect(kept()).toMatchObject({ runs: 1, shards: shardsOf(run.state()) });
      expect([slot(), other.daily().run, other.daily().state]).toEqual([null, null, 'open']);
    });
  });

  it('cannot be practised with its seed in the address', async () => {
    const { rift, run } = await started();
    rift.startTrial(dailyHero(TODAY), run.seed);
    expect(rift.isTrial()).toBe(true);
    expect(rift.play()!.map).not.toEqual(run.map);
    // Any other seed is the run it always was.
    rift.startTrial(25, 'a');
    expect(rift.play()!.seed).toBe('a');
  });

  it('looks at the clock when it is asked to, for a page that stays open', () => {
    const rift = open();
    goTo(TOMORROW);
    expect(rift.daily().hero).toBe(dailyHero(TODAY));
    rift.lookAtDay();
    expect(rift.daily().hero).toBe(dailyHero(TOMORROW));
  });

  describe('two tabs', () => {
    it('share the one run of today; whoever comes second goes on with it', async () => {
      const a = open();
      const b = open();
      expect(await a.startDaily()).toBeNull();
      a.play()!.act(CLEARED);
      walkTo(a.play()!, 'room');
      hear();
      expect(b.daily().state).toBe('running');
      expect(await b.startDaily()).toBeNull();
      // It is no way around the count of the restarts.
      expect(b.play()!.state()).toMatchObject({ room: 1, roomRestarts: 1 });
      expect(a.play()!.act(DOWN)).toBe(false);
      expect(record()).toMatchObject({ days: 1, finished: false });
    });

    it('also when the second one has heard nothing yet', async () => {
      const [a, b] = [open(), open()];
      const results = await Promise.all([a.startDaily(), b.startDaily()]);
      expect(results).toContain(null);
      expect(record()).toMatchObject({ days: 1 });
      expect(slot()!.seed).toBe(dailySeed(TODAY));
    });

    it('count and pay an end in both once', async () => {
      const { rift: a, run } = await started();
      paidBefore();
      walkInto(run, 5).act(DOWN);
      const b = open();
      await Promise.all([a.settleAgain(), flush()]);
      b.showUnread();
      await Promise.all([a.putAway(), b.putAway()]);
      expect([kept().runs, coins(), slot()]).toEqual([1, 120, null]);
    });
  });

  describe('a browser that refuses to save', () => {
    it('begins nothing', async () => {
      for (const key of [DAYRUN, DAILY]) {
        localStorage.clear();
        const allow = refuse(key);
        const rift = open();
        expect(await rift.startDaily(), key).toBe('unsaved');
        allow();
        expect([slot(), rift.isDaily()]).toEqual([null, false]);
        // The day may be booked, but its run can still be had.
        expect(await rift.startDaily()).toBeNull();
        expect(record()).toMatchObject({ days: 1 });
      }
    });

    it('says so also when the run of yesterday is closed by then', async () => {
      goTo(YESTERDAY);
      const { run } = await started();
      walkInto(run, 6);
      goTo(TODAY);
      const rift = open();
      await flush();
      const allow = refuse(DAYRUN);
      expect(await rift.startDaily()).toBe('unsaved');
      allow();
      expect(kept()).toMatchObject({ runs: 1, shards: shardsOf(run.state()) });
      expect([slot(), rift.daily().state]).toEqual([null, 'open']);
      // Today is booked, and its run can still be had.
      expect(await rift.startDaily()).toBeNull();
      expect(record()).toMatchObject({ key: TODAY, days: 2 });
    });

    it('leaves the run of yesterday where it is when it cannot be counted', async () => {
      goTo(YESTERDAY);
      const { run } = await started();
      walkInto(run, 6);
      goTo(TODAY);
      const rift = open();
      const allow = refuse(META);
      expect(await rift.startDaily()).toBe('unsaved');
      allow();
      expect(slot()!.state).toEqual(run.state());
      expect(record()).toMatchObject({ key: YESTERDAY, finished: false });
      expect(rift.daily()).toMatchObject({ isOld: true, state: 'open' });
    });

    it.each([
      ['the day', DAILY],
      ['the coins', COINS],
      ['what stays of the run', META],
    ])('keeps a run that is over until %s can be saved', async (_, key) => {
      paidBefore();
      const { rift, run } = await started();
      walkInto(run, 6);
      const allow = refuse(key);
      run.act(DOWN);
      await flush();
      expect(rift.isUnsaved()).toBe(true);
      await rift.putAway();
      expect(slot()!.state.phase).toBe('end');
      expect(await rift.startDaily()).toBe('unsaved');
      allow();
      document.dispatchEvent(new Event('visibilitychange'));
      await flush();
      expect(rift.isUnsaved()).toBe(false);
      expect([coins(), kept().runs]).toEqual([120, 1]);
      expect(record()).toMatchObject({ finished: true, result: 6 });
    });
  });

  describe('a slot that is damaged', () => {
    it.each<[string, () => void]>([
      ['no JSON', () => localStorage.setItem(DAYRUN, '{"v":1,"data"')],
      ['another mode', () => put(TODAY, { rounds: 3 })],
      ['a run with a seed of its own', () => put(TODAY, dailyRun(TODAY), 'abc')],
      ['of a day that does not exist', () => put('2027-13-45', dailyRun(TODAY))],
      [
        'a free run',
        () => {
          const session = startSession('rift', dailySeed(TODAY), () => dailyRun(TODAY));
          localStorage.setItem(DAYRUN, JSON.stringify({ v: 1, data: session }));
        },
      ],
    ])('is no run when it is %s, and the booked day is built once more', async (_, damage) => {
      const { run } = await started();
      const first = run.state();
      damage();
      const rift = open();
      await flush();
      expect(rift.daily()).toMatchObject({ state: 'open', run: null });
      expect(await rift.resumeDaily()).toBe(false);
      expect(await rift.startDaily()).toBeNull();
      expect(rift.play()!.state()).toEqual(first);
      expect(record()).toMatchObject({ days: 1 });
    });

    it('has its day booked again when the record names one that does not exist', async () => {
      const { rift, run } = await started();
      const [key, value] = [DAILY, { ...record()!, key: '2027-13-45' }];
      localStorage.setItem(key, JSON.stringify({ v: 1, data: value }));
      const later = open();
      await flush();
      expect(record()).toMatchObject({ key: TODAY, finished: false });
      expect(later.daily().run!.seed).toBe(run.seed);
      expect(rift.daily().state).toBe('running');
    });

    it('gets back what is the same for everybody', async () => {
      const { run } = await started();
      walkTo(run, 'offer');
      const perks = { hp: 3, rerolls: 3, sparks: 3, items: [] };
      put(TODAY, { ...run.state(), daily: false, risk: 5, perks });
      const rift = open();
      expect(rift.daily().run!.state).toEqual(run.state());
    });

    it('books the day again when only its record is lost', async () => {
      await started();
      localStorage.removeItem(DAILY);
      open();
      expect(record()).toMatchObject({ key: TODAY, finished: false });
    });

    it('is not played from the place of the free run', async () => {
      await started();
      localStorage.setItem(FREE, localStorage.getItem(DAYRUN)!);
      const rift = open();
      await flush();
      expect(rift.open()).toBeNull();
      expect(record()).toMatchObject({ key: TODAY, finished: false });
    });
  });

  it('loads what v3.11.2 has saved', async () => {
    // As that version wrote it: no level of risk, and no Daily Run.
    const { risk, ...meta } = {
      ...EMPTY_RIFT_META,
      shards: 42,
      runs: 5,
      wins: 2,
      last: 4,
      won: [4],
    };
    expect(risk).toBe(0);
    localStorage.setItem(META, JSON.stringify({ v: 1, data: { ...meta, settled: ['abc'] } }));
    const state = {
      ...{
        rev: 1,
        daily: false,
        phase: 'offer',
        room: 0,
        path: [0],
        species: 4,
        hp: 80,
        sparks: 10,
      },
      ...{ build: { boons: [], items: [] }, risk: 0, revived: false, rerolled: 0, restarts: 0 },
      perks: { hp: 0, rerolls: 0, sparks: 0, items: [] },
      assist: { tempo: 100, warnPct: 100, damagePct: 100 },
      eased: { tempo: 100, warnPct: 100, damagePct: 100 },
      ...{ roomRestarts: 0, ticks: 600, kills: 9, shards: 2, won: false },
    };
    const raw = JSON.stringify({ v: 1, data: { v: 1, mode: 'rift', seed: 'xyz', rng: 7, state } });
    localStorage.setItem(FREE, raw);
    const rift = open();
    await flush();
    expect(rift.open()).toMatchObject({ seed: 'xyz', state });
    expect(localStorage.getItem(FREE)).toBe(raw);
    expect(rift.meta()).toEqual({ ...meta, settled: ['abc'], risk: 1 });
    expect(rift.daily()).toMatchObject({ state: 'open', run: null, streak: 0, best: 0 });
  });

  describe('the level of a free run', () => {
    it('is told as news when a win has opened it, and only then', async () => {
      const rift = open();
      const seen: (number | null)[] = [];
      const win = async () => {
        walkTo(rift.play()!, 'end');
        await flush();
        seen.push(rift.opened());
      };
      await rift.start(4);
      await win();
      await rift.start(4, 1);
      seen.push(rift.opened());
      await win();
      // Below the highest one nothing opens, and the Daily Run opens nothing either.
      await rift.start(4, 1);
      await win();
      await rift.startDaily();
      await win();
      expect(seen).toEqual([1, null, 2, null, null]);
      expect(rift.meta().risk).toBe(2);
    });

    it('is the one that was asked for, or the highest that is open', async () => {
      const rift = open();
      await rift.start(25, 3);
      expect(rift.play()!.state().risk).toBe(0);
      walkTo(rift.play()!, 'end');
      await flush();
      expect(rift.meta().risk).toBe(1);
      await rift.start(25, 3);
      expect(rift.play()!.state().risk).toBe(1);
      walkTo(rift.play()!, 'end');
      await flush();
      expect(rift.meta().risk).toBe(2);
      await rift.start(25);
      expect(rift.play()!.state().risk).toBe(0);
    });
  });
});
