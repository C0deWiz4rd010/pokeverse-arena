import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pageByPath } from '../../core/pages/app-pages';
import { sanitizeSave } from '../../game/rpg/save';
import { parseOdysseyRun, parseSpireRun } from '../../game/run/run-snapshot';
import { MODE_CARDS } from './mode-cards';
import {
  DAILY_BATTLE_LOCK,
  adventureNews,
  adventureResume,
  battleDaily,
  odysseyDaily,
  odysseyResume,
  spireDaily,
  spireResume,
  tournamentResume,
  type ReadContext,
} from './mode-status';
import { peek, type Peek } from './peek';
import { PlayComponent } from './play';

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
    for (const read of [battleDaily, spireDaily, odysseyDaily])
      expect(read(ctx)).toEqual({ state: 'open', result: null, streak: 0, best: null });
    for (const read of [spireResume, odysseyResume, tournamentResume, adventureResume])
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
    });
    for (const read of [battleDaily, spireDaily, odysseyDaily])
      expect(read(ctx).state).toBe('open');
    for (const read of [spireResume, odysseyResume, tournamentResume, adventureResume])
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

  it('lists only registered pages', () => {
    for (const card of MODE_CARDS) expect(pageByPath(card.path), card.path).toBeDefined();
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
      'All modes',
    ]);
    expect(el.textContent).toContain('New in 2 h 30 min');
    expect(el.textContent).toContain('0 of 4 done');
    expect(el.textContent).toContain('Nothing unfinished.');
    expect(localStorage.length).toBe(0);
  });

  it('starts the daily fight only from an open card', async () => {
    const card = (el: HTMLElement) => el.querySelector<HTMLAnchorElement>('a.today')!;
    expect(card((await create()).el).getAttribute('href')).toBe('/battle?daily=1');
    const record = { lastKey: DAY, lastWonKey: DAY, streak: 1, best: 1, wins: 1, plays: 1 };
    localStorage.setItem('pv:daily:record', JSON.stringify({ v: 1, data: record }));
    expect(card((await create()).el).getAttribute('href')).toBe('/battle');
  });

  it('moves to the new day when the tab returns after midnight', async () => {
    const record = { lastKey: DAY, lastWonKey: DAY, streak: 1, best: 1, wins: 1, plays: 1 };
    localStorage.setItem('pv:daily:record', JSON.stringify({ v: 1, data: record }));
    const { fixture, el } = await create();
    expect(el.textContent).toContain('1 of 4 done');
    vi.setSystemTime(new Date('2026-12-24T00:05:00Z'));
    window.dispatchEvent(new Event('focus'));
    await fixture.whenStable();
    expect(el.textContent).toContain('0 of 4 done');
    expect(el.textContent).toContain('New in 23 h 55 min');
  });
});
