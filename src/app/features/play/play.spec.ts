import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DE } from '../../core/i18n/de.bundle';
import { DE_C3_PROGRESS } from '../../core/i18n/de.c3-progress';
import { pageByPath } from '../../core/pages/app-pages';
import { appStore } from '../../core/storage/envelope-store';
import { EMPTY_JOURNAL, JOURNAL_KEY, type DayStat } from '../../game/progress/journal';
import { weekDays, weekKey, weekTasks } from '../../game/progress/week';
import { STAMPS_KEY } from '../../game/progress/stamps';
import { FAMILY, running } from '../../game/modes/hatchery/hatchery.testing';
import { startPoker } from '../../game/modes/poker/reduce';
import { sanitizeSave } from '../../game/rpg/save';
import { parseOdysseyRun, parseSpireRun } from '../../game/run/run-snapshot';
import { MODE_CARDS } from './mode-cards';
import {
  DAILY_BATTLE_LOCK,
  adventureNews,
  adventureResume,
  battleDaily,
  hatcheryDaily,
  hatcheryResume,
  odysseyDaily,
  odysseyResume,
  pokerDaily,
  pokerResume,
  riftDaily,
  riftRecord,
  riftResume,
  safariDaily,
  safariResume,
  spireDaily,
  spireResume,
  tournamentResume,
  type ReadContext,
} from './mode-status';
import { peek, type Peek } from './peek';
import { PlayComponent } from './play';
import { TASK_VIEWS, weekPass } from './week-pass';

const DAY = '2026-12-23';

function context(data: Record<string, unknown>, locks: string[] = []): ReadContext {
  return { peek: (key) => data[key], day: DAY, locks: new Set(locks) };
}

const member = {
  id: 6,
  name: 'charizard',
  level: 50,
  types: ['fire'],
  moves: [{}],
  stats: { hp: 100 },
};
const spireRun = {
  seed: 's',
  coins: 0,
  party: [member],
  floor: 4,
  choices: [{ id: 'a', type: 'battle' }],
};
const odysseyRun = { seed: 's', coins: 0, party: [member], wave: 7, balls: 3 };
const dailyRecord = {
  key: DAY,
  result: 0,
  finished: false,
  best: 5,
  days: 2,
  streak: 2,
};

describe('mode status', () => {
  it('shows everything open on an empty profile', () => {
    const ctx = context({});
    for (const read of [
      battleDaily,
      spireDaily,
      odysseyDaily,
      safariDaily,
      pokerDaily,
      hatcheryDaily,
      riftDaily,
    ])
      expect(read(ctx)).toEqual({ state: 'open', result: null, streak: 0, best: null });
    for (const read of [
      spireResume,
      odysseyResume,
      tournamentResume,
      adventureResume,
      pokerResume,
      hatcheryResume,
      riftResume,
    ])
      expect(read(ctx)).toEqual([]);
  });

  it('shows damaged saves as open and offers nothing to continue', () => {
    const ctx = context({
      'daily:record': 'nonsense',
      'daily:pending': 42,
      'spire:daily': [1],
      'spire:run': { ...spireRun, party: [] },
      'odyssey:daily': null,
      'odyssey:run': { ...odysseyRun, wave: 'x' },
      'tournaments:run': { modeId: 'classic' },
      'rpg:save': { name: 'Red' },
      'modes:safari:daily': { key: 'today', result: -1 },
      'modes:safari:run': { mode: 'safari', day: DAY },
      'modes:poker:daily': { key: 'today', result: -1 },
      'modes:poker:run': { mode: 'poker', day: DAY },
      'modes:hatchery:daily': { key: 'today', result: -1 },
      'modes:hatchery:run': {
        ...{ v: 1, mode: 'hatchery', seed: 'x', day: DAY },
        state: { gen: 1, week: 99 },
      },
      'modes:rift:daily': { key: 'today', result: -1 },
      'modes:rift:run': { mode: 'rift', day: DAY },
      'modes:rift:dayrun': { mode: 'rift', day: DAY },
    });
    for (const read of [
      battleDaily,
      spireDaily,
      odysseyDaily,
      safariDaily,
      pokerDaily,
      hatcheryDaily,
      riftDaily,
    ])
      expect(read(ctx).state).toBe('open');
    for (const read of [
      spireResume,
      odysseyResume,
      tournamentResume,
      adventureResume,
      pokerResume,
      hatcheryResume,
      riftResume,
    ])
      expect(read(ctx)).toEqual([]);
  });

  it('agrees with the run parsers on what a usable run is', () => {
    expect(parseSpireRun(spireRun)).not.toBeNull();
    expect(parseOdysseyRun(odysseyRun)).not.toBeNull();
    expect(spireResume(context({ 'spire:run': spireRun }))).toHaveLength(1);
    expect(odysseyResume(context({ 'odyssey:run': odysseyRun }))).toHaveLength(1);
    const broken = { ...spireRun, party: [{ ...member, stats: { hp: 0 } }] };
    const damaged = [
      broken,
      { ...spireRun, party: [{ ...member, level: undefined }] },
      { ...spireRun, choices: [{ id: 1, type: 'battle' }] },
      { ...spireRun, choices: [{ id: 'a' }] },
    ];
    for (const run of damaged) {
      expect(parseSpireRun(run)).toBeNull();
      expect(spireResume(context({ 'spire:run': run }))).toEqual([]);
    }
  });

  it('reads a finished Daily Challenge with its streak', () => {
    const record = { lastKey: DAY, lastWonKey: DAY, streak: 3, best: 6, wins: 9, plays: 9 };
    expect(battleDaily(context({ 'daily:record': record }))).toEqual({
      state: 'done',
      result: { text: 'Won today' },
      streak: 3,
      best: { text: 'Best streak {0}', params: [6] },
    });
  });

  it('counts a started and abandoned Daily Challenge as lost, a held one as running', () => {
    const data = { 'daily:pending': DAY };
    expect(battleDaily(context(data)).result).toEqual({ text: 'Lost today' });
    expect(battleDaily(context(data, [DAILY_BATTLE_LOCK])).state).toBe('running');
  });

  it('tells a resumable daily climb from a spent one', () => {
    const running = {
      'spire:daily': dailyRecord,
      'spire:run': { ...spireRun, isDaily: true, dailyKey: DAY },
    };
    expect(spireDaily(context(running))).toMatchObject({
      state: 'running',
      result: { text: 'On floor {0}', params: [4] },
      streak: 2,
    });
    expect(spireResume(context(running))[0]!.detail.text).toBe('Daily climb paused on floor {0}');
    expect(spireDaily(context({ 'spire:daily': dailyRecord }))).toMatchObject({
      state: 'done',
      result: { text: 'Attempt spent' },
    });
    const done = { 'odyssey:daily': { ...dailyRecord, finished: true, result: 12 } };
    expect(odysseyDaily(context(done)).result).toEqual({ text: 'Reached wave {0}', params: [12] });
  });

  it('offers only adventure saves the game would load', () => {
    const save = { name: 'Red', map: 'route-1', party: [], bag: {}, flags: {} };
    expect(sanitizeSave(save)).not.toBeNull();
    for (const field of ['bag', 'flags']) {
      const broken = { ...save, [field]: undefined };
      expect(sanitizeSave(broken)).toBeNull();
      expect(adventureResume(context({ 'rpg:save': broken }))).toEqual([]);
    }
  });

  it('names a saved cup and every adventure slot', () => {
    const cup = {
      modeId: 'classic',
      format: 'swiss',
      field: [{ isPlayer: true }, {}],
      league: {},
    };
    expect(tournamentResume(context({ 'tournaments:run': cup }))[0]!.detail.params).toEqual([
      'Classic Cup',
      'Swiss',
    ]);
    const save = {
      name: 'Red',
      map: 'route-1',
      party: [],
      bag: {},
      flags: {},
      badges: ['a'],
      caught: [1, 4],
    };
    const rows = adventureResume(context({ 'rpg:save:2': save }));
    expect(rows.map((r) => [r.id, r.detail.params])).toEqual([['rpg:2', ['Red', 1, 2]]]);
  });

  it('names an open safari and forgets it once it is over or recorded', () => {
    const seed = 'safari:free:a';
    const state = { region: 'unova', phase: 'trail', steps: 1, balls: 9, banked: 240 };
    const run = { v: 1, mode: 'safari', seed, rng: 1, state };
    const rows = (data: object) => safariResume(context({ ...data }));
    expect(rows({ 'modes:safari:run': run })).toEqual([
      {
        id: 'modes:safari:run',
        detail: {
          text: '{0} · Steps {1} · Safe points {2}',
          params: ['Unova', 1, 240],
          translate: [0],
        },
      },
    ]);
    const over = { ...run, state: { ...state, phase: 'end' } };
    expect(rows({ 'modes:safari:run': over })).toEqual([]);
    const meta = { v: 1, settled: seed };
    expect(rows({ 'modes:safari:run': run, 'modes:safari:meta': meta })).toEqual([]);
    expect(rows({ 'modes:safari:run': 'nonsense' })).toEqual([]);
  });

  it('tells where the daily safari stands', () => {
    const state = { region: 'kalos', phase: 'trail', steps: 12, balls: 9, banked: 240 };
    const run = { v: 1, mode: 'safari', seed: `safari:${DAY}`, rng: 1, day: DAY, state };
    const at = (data: object) => context({ 'modes:safari:daily': dailyRecord, ...data });
    const running = at({ 'modes:safari:run': run });
    const line = {
      text: '{0} · Steps {1} · Safe points {2}',
      params: ['Kalos', 12, 240],
      translate: [0],
    };
    expect(safariDaily(running)).toMatchObject({ state: 'running', result: line, streak: 2 });
    expect(safariResume(running)).toMatchObject([
      { title: { text: 'Daily Safari' }, detail: line },
    ]);
    // Booked, but its run got lost: the page builds it again.
    expect(safariDaily(at({}))).toMatchObject({ state: 'open', result: null });
    const done = { ...dailyRecord, finished: true, result: 712, best: 712 };
    expect(safariDaily(at({ 'modes:safari:daily': done }))).toMatchObject({
      state: 'done',
      result: { text: '{0} points · {1} of 3 stars', params: [712, 2] },
      best: { text: 'Most points {0}', params: [712] },
    });
    // The run of yesterday can be continued, but today has its own.
    const old = { ...run, day: '2026-12-22' };
    const next = at({
      'modes:safari:daily': { ...dailyRecord, key: '2026-12-22' },
      'modes:safari:run': old,
    });
    expect(safariDaily(next)).toMatchObject({ state: 'open', streak: 2 });
    expect(safariResume(next)).toHaveLength(1);
  });

  it('names an open Dex Poker and forgets it once it is over or recorded', () => {
    const state = startPoker('poker:free:a', 'tide', 1, 0);
    const run = { v: 1, mode: 'poker', seed: 'poker:free:a', rng: 1, state };
    const rows = (data: object) => pokerResume(context({ ...data }));
    const detail = { text: 'Deck {0} · Round {1} of 15', params: ['Tide', 1], translate: [0] };
    expect(rows({ 'modes:poker:run': run })).toEqual([{ id: 'modes:poker:run', detail }]);
    // From the shop it goes on with the next round.
    const shop = { ...run, state: { ...state, phase: 'shop', cleared: 1 } };
    expect(rows({ 'modes:poker:run': shop })[0]!.detail.params).toEqual(['Tide', 2]);
    const over = { ...run, state: { ...state, phase: 'end' } };
    expect(rows({ 'modes:poker:run': over })).toEqual([]);
    const meta = { settled: run.seed };
    expect(rows({ 'modes:poker:run': run, 'modes:poker:meta': meta })).toEqual([]);
  });

  it('tells where the Daily Dex Poker stands', () => {
    const seed = `poker:${DAY}`;
    const run = {
      v: 1,
      mode: 'poker',
      seed,
      rng: 1,
      day: DAY,
      state: startPoker(seed, 'sky', 1, 0),
    };
    const at = (data: object) => context({ 'modes:poker:daily': dailyRecord, ...data });
    const running = at({ 'modes:poker:run': run });
    expect(pokerDaily(running)).toMatchObject({
      state: 'running',
      result: { text: 'Round {0} of 15', params: [1] },
      streak: 2,
    });
    expect(pokerResume(running)).toMatchObject([{ title: { text: 'Daily Dex Poker' } }]);
    // Booked, but its run got lost: the page builds it again.
    expect(pokerDaily(at({}))).toMatchObject({ state: 'open', result: null });
    const done = { ...dailyRecord, finished: true, result: 11, best: 13 };
    expect(pokerDaily(at({ 'modes:poker:daily': done }))).toMatchObject({
      state: 'done',
      result: { text: '{0} of 15 rounds won', params: [11] },
      best: { text: 'Most rounds won {0}', params: [13] },
    });
    // The run of yesterday can be continued, but today has its own.
    const next = at({
      'modes:poker:daily': { ...dailyRecord, key: '2026-12-22' },
      'modes:poker:run': { ...run, day: '2026-12-22' },
    });
    expect(pokerDaily(next)).toMatchObject({ state: 'open', streak: 2 });
    expect(pokerResume(next)).toHaveLength(1);
  });

  it('names an open Hatchery and forgets it once it is over or recorded', () => {
    const rows = (state: object, meta?: object) =>
      hatcheryResume(
        context({
          'modes:hatchery:run': { v: 1, mode: 'hatchery', seed: 'a', rng: 1, state },
          'modes:hatchery:meta': meta,
        }),
      );
    const state = running(FAMILY, [], { week: 3, points: 250 });
    expect(rows(state)).toEqual([
      {
        id: 'modes:hatchery:run',
        detail: { text: 'Week {0} of {1} · {2} points', params: [3, 12, 250] },
      },
    ]);
    const detail = (over: object) => rows({ ...state, ...over })[0]!.detail;
    expect(detail({ phase: 'pick', week: 1 }).text).toBe('You are choosing your Pokémon');
    expect(detail({ phase: 'closing', week: 13 })).toEqual({
      text: 'Closing day · {0} points',
      params: [250],
    });
    expect(rows({ ...state, phase: 'end' })).toEqual([]);
    expect(rows(state, { settled: 'a' })).toEqual([]);
  });

  it('tells where the Daily Hatchery stands', () => {
    const state = running(FAMILY, [], { weeks: 6, week: 3, points: 250 });
    const run = { v: 1, mode: 'hatchery', seed: `hatchery:${DAY}`, rng: 1, day: DAY, state };
    const at = (data: object) => context({ 'modes:hatchery:daily': dailyRecord, ...data });
    const open = at({ 'modes:hatchery:run': run });
    expect(hatcheryDaily(open)).toMatchObject({
      state: 'running',
      result: { text: 'Week {0} of {1} · {2} points', params: [3, 6, 250] },
      streak: 2,
    });
    expect(hatcheryResume(open)).toMatchObject([{ title: { text: 'Daily Hatchery' } }]);
    // Booked, but its run got lost: the page builds it again.
    expect(hatcheryDaily(at({}))).toMatchObject({ state: 'open', result: null });
    // The stars of six weeks, not those of twelve.
    const done = { ...dailyRecord, finished: true, result: 700, best: 910 };
    expect(hatcheryDaily(at({ 'modes:hatchery:daily': done }))).toMatchObject({
      state: 'done',
      result: { text: '{0} points · {1} of 3 stars', params: [700, 2] },
      best: { text: 'Most points {0}', params: [910] },
    });
    // The run of yesterday can be continued, but today has its own.
    const next = at({
      'modes:hatchery:daily': { ...dailyRecord, key: '2026-12-22' },
      'modes:hatchery:run': { ...run, day: '2026-12-22' },
    });
    expect(hatcheryDaily(next)).toMatchObject({ state: 'open', streak: 2 });
    expect(hatcheryResume(next)).toHaveLength(1);
  });

  it('tells in which room Rift Hunter stands, and what was reached so far', () => {
    const state = { phase: 'offer', room: 3 };
    const run = { v: 1, mode: 'rift', seed: 'a', rng: 1, state };
    const meta = { v: 1, settled: ['b'], best: 9, wins: 2 };
    const at = (more: object) =>
      context({ 'modes:rift:run': run, 'modes:rift:meta': meta, ...more });
    expect(riftResume(at({}))).toEqual([
      { id: 'modes:rift:run', detail: { text: 'You are in room {0} of {1}', params: [4, 15] } },
    ]);
    expect(riftResume(at({ 'modes:rift:meta': { ...meta, settled: ['a'] } }))).toEqual([]);
    expect(riftRecord(at({}))).toEqual({ text: 'Best room {0} · Wins {1}', params: [9, 2] });
    expect(riftRecord(context({}))).toBeNull();
  });

  it('tells where the Daily Run of Rift Hunter stands, beside a free one', () => {
    const state = { phase: 'room', room: 6 };
    const dayrun = { v: 1, mode: 'rift', seed: `rift-${DAY}`, rng: 1, day: DAY, state };
    const at = (data: object) =>
      context({ 'modes:rift:daily': dailyRecord, 'modes:rift:dayrun': dayrun, ...data });
    expect(riftDaily(at({}))).toEqual({
      state: 'running',
      result: { text: 'You are in room {0} of {1}', params: [7, 15] },
      streak: 2,
      best: { text: 'Best: {0} of {1} rooms', params: [5, 15] },
    });
    const free = { v: 1, mode: 'rift', seed: 'a', rng: 1, state: { ...state, room: 1 } };
    expect(riftResume(at({ 'modes:rift:run': free }))).toEqual([
      { id: 'modes:rift:run', detail: { text: 'You are in room {0} of {1}', params: [2, 15] } },
      {
        id: 'modes:rift:dayrun',
        title: { text: 'Daily Rift Hunt' },
        detail: { text: 'You are in room {0} of {1}', params: [7, 15] },
      },
    ]);
    // Booked, but its run got lost: the page builds it again.
    expect(riftDaily(at({ 'modes:rift:dayrun': null }))).toMatchObject({ state: 'open' });
    const done = { ...dailyRecord, finished: true, result: 11 };
    expect(riftDaily(at({ 'modes:rift:daily': done }))).toMatchObject({
      state: 'done',
      result: { text: '{0} of {1} rooms done', params: [11, 15] },
    });
    // The run of yesterday can be continued, but today has its own.
    const old = '2026-12-22';
    const next = at({
      'modes:rift:daily': { ...dailyRecord, key: old },
      'modes:rift:dayrun': { ...dayrun, seed: `rift-${old}`, day: old },
    });
    expect(riftDaily(next)).toMatchObject({ state: 'open', streak: 2 });
    expect(riftResume(next)).toHaveLength(1);
  });

  it("reports today's outbreak and board progress only", () => {
    const save = {
      name: 'Red',
      map: 'route-1',
      party: [],
      bag: {},
      flags: {},
      outbreak: { day: DAY, map: 'route-2', species: 'vulpix' },
      board: { day: DAY, towns: { 'home-town': { done: [true, false, false] } } },
    };
    const data: Peek = (key) => (key === 'rpg:save' ? save : undefined);
    expect(adventureNews(data, DAY).map((n) => n.params)).toEqual([
      [1, 'Vulpix', 'Route 2'],
      [1, 1, 3],
    ]);
    expect(adventureNews(data, '2026-12-24')).toEqual([]);
  });

  it('lists only registered pages, with a German line each', () => {
    for (const card of MODE_CARDS) {
      if (card.today) expect(DE[card.today.title], card.today.title).toBeTruthy();
      expect(pageByPath(card.path), card.path).toBeDefined();
      expect(DE[card.text], card.text).toBeTruthy();
    }
  });
});

/** A day that finishes any week on its own. */
const busyDay = (d: string): DayStat => ({
  d,
  n: 9,
  w: 9,
  modes: ['quick', 'daily'],
  types: (1 << 18) - 1,
  used: [1, 2, 3, 4, 5, 6],
  c: 9,
  acts: ['daybook', 'contest', 'type-train'],
});

describe('week pass', () => {
  const pass = (days: readonly DayStat[], day = DAY) =>
    weekPass({ ...context({ [JOURNAL_KEY]: { ...EMPTY_JOURNAL, days } }), day });

  it('shows the seven tasks of the week, open on an empty or a damaged diary', () => {
    for (const data of [{}, { [JOURNAL_KEY]: 'nonsense' }, { [JOURNAL_KEY]: { days: [7] } }]) {
      const { rows, done } = weekPass(context(data));
      expect(rows.map((row) => row.id)).toEqual(weekTasks(weekKey(DAY)).map((task) => task.id));
      expect(done).toBe(0);
    }
  });

  it('counts from Monday to Sunday and starts again on the next Monday', () => {
    const [monday, , , , , , sunday] = weekDays(DAY);
    expect(pass([busyDay(monday!)], sunday).done).toBe(7);
    expect(pass([busyDay(sunday!)], '2026-12-28').done).toBe(0);
  });

  it('leads the task of a type to the Pokémon of that type', () => {
    const day = Array.from({ length: 60 }, (_, i) =>
      new Date(Date.UTC(2027, 0, 4 + i * 7)).toISOString().slice(0, 10),
    ).find((d) => weekTasks(weekKey(d)).some((task) => task.type))!;
    const type = weekTasks(weekKey(day)).find((task) => task.type)!.type;
    const row = pass([], day).rows.find((r) => r.id === 'type');
    expect(row).toMatchObject({ path: '/pokedex', queryParams: { types: type } });
  });

  it('has a page and a German text for every task', () => {
    for (const { text, path } of Object.values(TASK_VIEWS)) {
      expect(pageByPath(path), path).toBeDefined();
      expect(DE_C3_PROGRESS[text], text).toBeDefined();
    }
  });
});

describe('peek', () => {
  afterEach(() => localStorage.clear());

  it('reads envelopes and leaves damaged or newer values untouched', () => {
    localStorage.clear();
    localStorage.setItem('pv:a', JSON.stringify({ v: 1, data: 3 }));
    localStorage.setItem('pv:b', '{oops');
    localStorage.setItem('pv:c', JSON.stringify({ v: 9, data: 3 }));
    expect([peek('a'), peek('b'), peek('c')]).toEqual([3, undefined, undefined]);
    expect(Object.keys(localStorage).sort()).toEqual(['pv:a', 'pv:b', 'pv:c']);
  });
});

describe('PlayComponent', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date('2026-12-23T21:30:00Z'));
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });
  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  const create = async () => {
    const fixture = TestBed.createComponent(PlayComponent);
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  };

  it('has one h1, a section heading each and writes nothing', async () => {
    const { el } = await create();
    expect(el.querySelectorAll('h1')).toHaveLength(1);
    expect([...el.querySelectorAll('h2')].map((h) => h.textContent)).toEqual([
      'Today',
      'Continue',
      'Week pass',
      'All modes',
    ]);
    expect(el.textContent).toContain('New in 2 h 30 min');
    expect(el.textContent).toContain('0 of 8 done');
    expect(el.textContent).toContain('0 of 7 done');
    expect(el.textContent).toContain('Nothing unfinished.');
    expect(localStorage.length).toBe(0);
  });

  it('leads back into an open safari, whose daily card stays open', async () => {
    const meet = { id: 506, level: 5, throws: 0, baited: false };
    const state = { region: 'unova', phase: 'meet', meet, steps: 12, balls: 9, banked: 240 };
    const data = { v: 1, mode: 'safari', seed: 'safari:free:a', rng: 1, state };
    localStorage.setItem('pv:modes:safari:run', JSON.stringify({ v: 1, data }));
    const { el } = await create();
    const row = el.querySelector<HTMLAnchorElement>('a.run')!;
    expect(row.getAttribute('href')).toBe('/safari');
    expect(row.querySelector('strong')!.textContent.trim()).toBe('Safari Expedition');
    expect(row.textContent).toContain('Unova · Steps 12 · Safe points 240');
    expect(el.querySelector('a.mode[href="/safari"]')).not.toBeNull();
    const today = el.querySelector('a.today[href="/safari"]')!;
    expect(today.classList).toContain('is-open');
    expect(today.querySelector('h3')!.textContent).toBe('Daily Safari');
  });

  it('shows the Hatchery as a mode, as a run of the day and as one to continue', async () => {
    const state = running(FAMILY, [], { week: 3, points: 250 });
    const data = { v: 1, mode: 'hatchery', seed: 'hatchery:free:a', rng: 1, state };
    localStorage.setItem('pv:modes:hatchery:run', JSON.stringify({ v: 1, data }));
    const { el } = await create();
    const row = el.querySelector<HTMLAnchorElement>('a.run')!;
    expect(row.getAttribute('href')).toBe('/hatchery');
    expect(row.textContent).toContain('Week 3 of 12 · 250 points');
    expect(el.querySelector('a.mode[href="/hatchery"]')).not.toBeNull();
    const today = el.querySelector('a.today[href="/hatchery"]')!;
    expect(today.classList).toContain('is-open');
    expect(today.querySelector('h3')!.textContent).toBe('Daily Hatchery');
  });

  it('shows Rift Hunter as a mode with its record and as a run to continue, and one of the day', async () => {
    const data = { v: 1, mode: 'rift', seed: 'a', rng: 1, state: { phase: 'room', room: 6 } };
    localStorage.setItem('pv:modes:rift:run', JSON.stringify({ v: 1, data }));
    const { fixture, el } = await create();
    const row = el.querySelector<HTMLAnchorElement>('a.run')!;
    expect(row.getAttribute('href')).toBe('/rift');
    expect(row.textContent).toContain('You are in room 7 of 15');
    const mode = el.querySelector('a.mode[href="/rift"]')!;
    expect(mode.querySelector('.best')).toBeNull();
    external('modes:rift:meta', { v: 1, settled: ['a'], best: 7, wins: 1 });
    await fixture.whenStable();
    expect(mode.querySelector('.best')!.textContent).toBe('Best room 7 · Wins 1');
    expect(el.querySelector('a.run')).toBeNull();
    const today = el.querySelector('a.today[href="/rift"]')!;
    expect(today.classList).toContain('is-open');
    expect(today.querySelector('h3')!.textContent).toBe('Daily Rift Hunt');
    // Another tab begins it.
    const day = { ...data, seed: `rift-${DAY}`, day: DAY };
    external('modes:rift:daily', { ...dailyRecord, finished: false });
    external('modes:rift:dayrun', day);
    await fixture.whenStable();
    expect(today.classList).not.toContain('is-open');
    expect(el.querySelector('a.run strong')!.textContent.trim()).toBe('Daily Rift Hunt');
  });

  it('shows Dex Poker as a mode, as a run of the day and as one to continue', async () => {
    const state = startPoker('poker:free:a', 'tide', 1, 0);
    const data = { v: 1, mode: 'poker', seed: 'poker:free:a', rng: 1, state };
    localStorage.setItem('pv:modes:poker:run', JSON.stringify({ v: 1, data }));
    const { el } = await create();
    const row = el.querySelector<HTMLAnchorElement>('a.run')!;
    expect(row.getAttribute('href')).toBe('/poker');
    expect(row.textContent).toContain('Deck Tide · Round 1 of 15');
    expect(el.querySelector('a.mode[href="/poker"]')).not.toBeNull();
    const today = el.querySelector('a.today[href="/poker"]')!;
    expect(today.classList).toContain('is-open');
    expect(today.querySelector('h3')!.textContent).toBe('Daily Dex Poker');
  });

  it('starts the daily fight only from an open card', async () => {
    const card = (el: HTMLElement) => el.querySelector<HTMLAnchorElement>('a.today')!;
    expect(card((await create()).el).getAttribute('href')).toBe('/battle?daily=1');
    const record = { lastKey: DAY, lastWonKey: DAY, streak: 1, best: 1, wins: 1, plays: 1 };
    localStorage.setItem('pv:daily:record', JSON.stringify({ v: 1, data: record }));
    expect(card((await create()).el).getAttribute('href')).toBe('/battle');
  });

  it('shows what the diary counted this week, also when another tab counts on', async () => {
    const store = (days: DayStat[]) => {
      const newValue = JSON.stringify({ v: 1, data: { ...EMPTY_JOURNAL, days } });
      localStorage.setItem(`pv:${JOURNAL_KEY}`, newValue);
      return newValue;
    };
    store([{ ...busyDay('2026-12-20') }]);
    const { fixture, el } = await create();
    const section = el.querySelector('[aria-labelledby="play-week"]')!;
    expect(section.querySelectorAll('a')).toHaveLength(7);
    expect(section.textContent).toContain('0 of 7 done');
    const newValue = store([busyDay('2026-12-22')]);
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: `pv:${JOURNAL_KEY}`,
        newValue,
        storageArea: localStorage,
      }),
    );
    await fixture.whenStable();
    expect(section.textContent).toContain('7 of 7 done');
    expect(section.textContent).toContain('You did all seven tasks.');
  });

  const stampsOf = (el: HTMLElement) =>
    [...el.querySelectorAll('.stamp')].map((s) => [
      s.querySelector('strong')!.textContent,
      s.querySelectorAll('pv-icon').length,
    ]);
  const external = (key: string, data: unknown) => {
    const newValue = JSON.stringify({ v: 1, data });
    localStorage.setItem(`pv:${key}`, newValue);
    window.dispatchEvent(
      new StorageEvent('storage', { key: `pv:${key}`, newValue, storageArea: localStorage }),
    );
  };

  it('settles past weeks when the page opens and shows the newest stamp first', async () => {
    const days = [busyDay('2026-12-01'), busyDay('2026-12-22')];
    appStore.write(JOURNAL_KEY, { ...EMPTY_JOURNAL, days });
    appStore.write(STAMPS_KEY, { '2025-W10': 3 });
    const { el } = await create();
    expect(stampsOf(el)).toEqual([
      ['Gold stamp', 3],
      ['Gold stamp', 3],
      ['Bronze stamp', 1],
    ]);
    expect(el.querySelector('.stamp .when')!.textContent).toContain('21');
    expect(appStore.read(STAMPS_KEY, {})).toEqual({ '2025-W10': 3, '2026-W49': 7, '2026-W52': 7 });
  });

  it('takes over stamps of another tab and folds old ones away', async () => {
    const { fixture, el } = await create();
    expect(stampsOf(el)).toEqual([]);
    expect(el.querySelector('details')).toBeNull();
    const weeks = Array.from({ length: 8 }, (_, i) => [`2026-W1${i}`, 5]);
    external(STAMPS_KEY, Object.fromEntries(weeks));
    await fixture.whenStable();
    expect(el.querySelectorAll('.stamp')).toHaveLength(8);
    expect(el.querySelectorAll('details .stamp')).toHaveLength(2);
    expect(el.querySelector('summary')!.textContent).toContain('Older stamps (2)');
  });

  it('settles what another tab counted while the page is open', async () => {
    const { fixture, el } = await create();
    external(JOURNAL_KEY, { ...EMPTY_JOURNAL, days: [busyDay('2026-12-22')] });
    await fixture.whenStable();
    expect(stampsOf(el)).toEqual([['Gold stamp', 3]]);
    expect(appStore.read(STAMPS_KEY, {})).toEqual({ '2026-W52': 7 });
  });

  it('keeps the focus on every task when a new week begins', async () => {
    const sunday = new Date('2026-12-27T23:59:00Z');
    const monday = new Date('2026-12-28T00:01:00Z');
    vi.setSystemTime(sunday);
    const { fixture, el } = await create();
    const links = () => [...el.querySelectorAll<HTMLAnchorElement>('a.task')];
    const names = () => links().map((a) => a.querySelector('.copy')!.textContent);
    const at = async (time: Date) => {
      vi.setSystemTime(time);
      window.dispatchEvent(new Event('focus'));
      await fixture.whenStable();
    };
    const before = names();
    for (const link of links()) {
      await at(sunday);
      link.focus();
      expect(document.activeElement).toBe(link);
      await at(monday);
      expect(names()).not.toEqual(before);
      expect(document.activeElement).toBe(link);
    }
    const { rows } = weekPass({ ...context({}), day: '2026-12-28' });
    expect(links().map((a) => a.getAttribute('href')!.split('?')[0])).toEqual(
      rows.map((row) => row.path),
    );
  });

  it('moves to the new day when the tab returns after midnight', async () => {
    const record = { lastKey: DAY, lastWonKey: DAY, streak: 1, best: 1, wins: 1, plays: 1 };
    localStorage.setItem('pv:daily:record', JSON.stringify({ v: 1, data: record }));
    const { fixture, el } = await create();
    expect(el.textContent).toContain('1 of 8 done');
    vi.setSystemTime(new Date('2026-12-24T00:05:00Z'));
    window.dispatchEvent(new Event('focus'));
    await fixture.whenStable();
    expect(el.textContent).toContain('0 of 8 done');
    expect(el.textContent).toContain('New in 23 h 55 min');
  });
});
