import { describe, expect, it } from 'vitest';
import { SeededRng } from '../../core/utils/rng';
import { POKEMON_TYPES } from '../../core/utils/type-chart';
import { dailyKey } from '../daily/daily';
import {
  STARTER_POUCH,
  addBalls,
  attemptCatch,
  catchBounty,
  rollEncounter,
  spendBall,
  type BallId,
} from '../world/encounters';
import { REGIONS } from '../world/regions';
import { ACTIVITIES, battleReport, type ProgressEvent } from './events';
import { EMPTY_JOURNAL, addToJournal, type Journal } from './journal';
import {
  WEEK_ACTIVITIES,
  WEEK_TASKS,
  taskProgress,
  weekDays,
  weekKey,
  weekStats,
  weekTasks,
  type WeekTask,
  type WeekTaskId,
} from './week';

/** The Mondays of the next ten years. */
const MONDAYS = Array.from({ length: 520 }, (_, i) =>
  dailyKey(new Date(Date.UTC(2026, 11, 21 + i * 7))),
);

const NO_BATTLE: readonly WeekTaskId[] = ['catch', ...WEEK_ACTIVITIES];

const quick = (id: number, types: readonly (typeof POKEMON_TYPES)[number][], won = false) =>
  battleReport({ mode: 'quick', won, turns: 5, used: [{ id, types }], foes: [] });

const book = (events: readonly (readonly [day: string, event: ProgressEvent])[]): Journal =>
  events.reduce((journal, [day, event]) => addToJournal(journal, event, day), EMPTY_JOURNAL);

describe('week borders', () => {
  it('runs from Monday to Sunday and keeps the week that crosses the year whole', () => {
    const days = weekDays('2026-12-31');
    expect(days).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ]);
    for (const day of days) {
      expect(weekDays(day)).toEqual(days);
      expect(weekKey(day)).toBe('2026-W53');
    }
    expect(weekKey('2026-12-27')).toBe('2026-W52');
    expect(weekKey('2027-01-04')).toBe('2027-W01');
  });

  it('gives a week to the year of its Thursday', () => {
    expect(weekKey('2024-12-30')).toBe('2025-W01');
    expect(weekKey('2023-01-01')).toBe('2022-W52');
    expect(weekKey('2028-02-29')).toBe('2028-W09');
  });

  it('changes at midnight UTC, whatever the clock changes do', () => {
    const at = (time: string) => weekKey(dailyKey(new Date(time)));
    // The last Sundays of March and October, when Europe moves its clocks.
    expect(at('2027-03-28T23:59:59Z')).toBe('2027-W12');
    expect(at('2027-03-29T00:00:00Z')).toBe('2027-W13');
    expect(at('2027-10-31T23:59:59Z')).toBe('2027-W43');
    expect(at('2027-11-01T00:00:00Z')).toBe('2027-W44');
  });

  it('gives every week a key of its own', () => {
    const keys = MONDAYS.map(weekKey);
    expect(new Set(keys).size).toBe(MONDAYS.length);
    expect([...keys].sort()).toEqual(keys);
  });
});

describe('week tasks', () => {
  it('are the same all week and seldom the same in the next one', () => {
    expect(weekTasks('2027-W07')).toEqual(weekTasks('2027-W07'));
    const looks = MONDAYS.map((day) => JSON.stringify(weekTasks(weekKey(day))));
    expect(looks.every((look, i) => look !== looks[i + 1])).toBe(true);
  });

  it('are seven different ones, some with battles and some without', () => {
    const seen = new Set<WeekTaskId>();
    const types = new Set<string>();
    for (const day of MONDAYS) {
      const tasks = weekTasks(weekKey(day));
      const ids = tasks.map((task) => task.id);
      expect(new Set(ids).size, day).toBe(WEEK_TASKS);
      const calm = ids.filter((id) => NO_BATTLE.includes(id)).length;
      expect(calm, day).toBeGreaterThanOrEqual(2);
      expect(WEEK_TASKS - calm, day).toBeGreaterThanOrEqual(3);
      for (const task of tasks) {
        seen.add(task.id);
        if (task.type) types.add(task.type);
        expect(task.type !== undefined, day).toBe(task.id === 'type');
      }
    }
    expect(seen.size).toBe(11);
    expect(types.size).toBe(POKEMON_TYPES.length);
  });
});

it('a new activity does not change the tasks of the running week', () => {
  // As they were before the diary counted the Safari.
  expect(weekTasks('2026-W52').map(({ id }) => id)).toEqual([
    'types',
    'catch',
    'type-train',
    'daybook',
    'contest',
    'win',
    'daily',
  ]);
});

describe('progress', () => {
  const [monday, tuesday, sunday] = ['2027-02-15', '2027-02-16', '2027-02-21'];
  const progress = (task: WeekTask, journal: Journal, day = sunday) =>
    taskProgress(task, weekStats(journal, day));

  it('starts at nothing', () => {
    for (const task of weekTasks(weekKey(monday)))
      expect(progress(task, EMPTY_JOURNAL)).toEqual({ have: 0, need: task.need, done: false });
  });

  it('adds up the whole week and nothing outside of it', () => {
    const task: WeekTask = { id: 'fight', need: 5 };
    const journal = book([
      ['2027-02-14', quick(1, ['grass'])],
      [monday, quick(1, ['grass'])],
      [sunday, quick(1, ['grass'])],
      ['2027-02-22', quick(1, ['grass'])],
    ]);
    expect(progress(task, journal)).toEqual({ have: 2, need: 5, done: false });
    expect(progress(task, journal, '2027-02-22').have).toBe(1);
  });

  it('counts different Pokémon, types and modes once, over several days', () => {
    const journal = book([
      [monday, quick(1, ['grass', 'poison'], true)],
      [tuesday, quick(1, ['grass', 'poison'])],
      [tuesday, quick(4, ['fire'])],
      [
        sunday,
        battleReport({
          mode: 'daily',
          won: true,
          turns: 3,
          used: [{ id: 4, types: ['fire'] }],
          foes: [{ id: 7, types: ['water'] }],
        }),
      ],
    ]);
    const have = (id: WeekTaskId, type?: WeekTask['type']) =>
      progress({ id, need: 99, ...(type && { type }) }, journal).have;
    expect(have('team')).toBe(2);
    expect(have('types')).toBe(3);
    expect(have('modes')).toBe(2);
    expect(have('win')).toBe(2);
    expect(have('daily')).toBe(1);
    expect(have('type', 'fire')).toBe(2);
    expect(have('type', 'water')).toBe(0);
  });

  it('stops at what the task asks for', () => {
    const journal = book(Array.from({ length: 9 }, () => [monday, quick(1, ['grass'], true)]));
    expect(progress({ id: 'win', need: 3 }, journal)).toEqual({ have: 3, need: 3, done: true });
  });
});

describe('a newcomer', () => {
  /** Throw balls in the World Explorer until the starter pouch is empty. */
  function catches(seed: string): ProgressEvent[] {
    const rng = new SeededRng(seed);
    const caught = new Set<number>();
    const events: ProgressEvent[] = [];
    let pouch = STARTER_POUCH;
    for (let step = 0; step < 200; step++) {
      const wild = rollEncounter(REGIONS[0]!, `${seed}-${step}`, caught);
      const ball = (['poke', 'great', 'ultra'] as const).find((id: BallId) => pouch[id] > 0);
      if (!ball) break;
      pouch = spendBall(pouch, ball);
      if (!attemptCatch(wild, ball, rng.next())) continue;
      pouch = addBalls(pouch, catchBounty(wild, !caught.has(wild.dex)));
      caught.add(wild.dex);
      events.push({ kind: 'catch', dex: wild.dex });
    }
    return events;
  }

  it('can finish every week for ten years, even with only its Sunday left', () => {
    for (const monday of MONDAYS) {
      const sunday = weekDays(monday)[6]!;
      const tasks = weekTasks(weekKey(sunday));
      const wanted = tasks.find((task) => task.type)?.type ?? 'normal';
      // One battle of the day, quick battles with six chosen Pokémon (half of them lost), the
      // balls of the first visit and each activity once: nothing that needs an unlock.
      const journal = book(
        [
          battleReport({ mode: 'daily', won: false, turns: 4, used: [], foes: [] }),
          ...POKEMON_TYPES.filter((type) => type !== wanted)
            .slice(0, 5)
            .map((type, i) => quick(i + 1, [type], i % 2 === 0)),
          quick(6, [wanted], false),
          ...catches(monday),
          ...ACTIVITIES.map((what) => ({ kind: 'activity', what }) as const),
        ].map((event) => [sunday, event] as const),
      );
      const open = tasks.filter((task) => !taskProgress(task, weekStats(journal, sunday)).done);
      expect(open, monday).toEqual([]);
    }
  });
});
