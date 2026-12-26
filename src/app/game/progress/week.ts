/** The week pass: seven small tasks from Monday to Sunday (UTC), read from the diary's days. Pure. */
import { SeededRng } from '../../core/utils/rng';
import { POKEMON_TYPES, type PokemonType } from '../../core/utils/type-chart';
import { dailyKey } from '../daily/daily';
import type { Activity } from './events';
import { usedType, type DayStat, type Journal } from './journal';

/**
 * The activities that are tasks. A new activity does not become one by itself: that would shuffle
 * the tasks of the week that is running.
 */
export const WEEK_ACTIVITIES = [
  'daybook',
  'contest',
  'type-train',
] as const satisfies readonly Activity[];

export type WeekTaskId =
  | 'fight'
  | 'win'
  | 'modes'
  | 'team'
  | 'types'
  | 'type'
  | 'daily'
  | 'catch'
  | (typeof WEEK_ACTIVITIES)[number];

export interface WeekTask {
  readonly id: WeekTaskId;
  readonly need: number;
  /** The named type of the task `type`. */
  readonly type?: PokemonType;
}

export interface TaskProgress {
  readonly have: number;
  readonly need: number;
  readonly done: boolean;
}

export const WEEK_TASKS = 7;

/** Every task can be done by one player alone, on any day and without an unlock or a team. */
const BATTLE_TASKS: readonly WeekTask[] = [
  { id: 'fight', need: 5 },
  { id: 'win', need: 3 },
  { id: 'modes', need: 2 },
  { id: 'team', need: 6 },
  { id: 'types', need: 4 },
  { id: 'type', need: 1 },
  { id: 'daily', need: 1 },
];
const OTHER_TASKS: readonly WeekTask[] = [
  { id: 'catch', need: 3 },
  { id: 'daybook', need: 1 },
  { id: 'contest', need: 1 },
  { id: 'type-train', need: 1 },
];
/** Leaves room for at least two tasks without a battle. */
const MAX_BATTLE_TASKS = 5;

const DAY_MS = 86_400_000;
const dayMs = (day: string) => Date.parse(`${day}T00:00:00Z`);

/** The seven day keys of the week around `day`, Monday first. */
export function weekDays(day: string): string[] {
  const at = dayMs(day);
  const monday = at - ((new Date(at).getUTCDay() + 6) % 7) * DAY_MS;
  return Array.from({ length: 7 }, (_, i) => dailyKey(new Date(monday + i * DAY_MS)));
}

/** ISO week 'YYYY-Www': a week belongs to the year of its Thursday. */
export function weekKey(day: string): string {
  const thursday = weekDays(day)[3]!;
  const year = thursday.slice(0, 4);
  const week = Math.floor((dayMs(thursday) - dayMs(`${year}-01-01`)) / (7 * DAY_MS)) + 1;
  return `${year}-W${String(week).padStart(2, '0')}`;
}

/** The tasks of a week, the same for everyone. All of them are open from Monday on. */
export function weekTasks(key: string): WeekTask[] {
  const rng = new SeededRng('week-' + key);
  const battles = rng.shuffle(BATTLE_TASKS).slice(0, MAX_BATTLE_TASKS);
  return rng
    .shuffle([...battles, ...OTHER_TASKS])
    .slice(0, WEEK_TASKS)
    .map((task) => (task.id === 'type' ? { ...task, type: rng.pick(POKEMON_TYPES) } : task));
}

/** What the diary counted in the week of `day`. */
export function weekStats(journal: Journal, day: string): DayStat[] {
  const week = weekDays(day);
  return journal.days.filter((stat) => week.includes(stat.d));
}

const sum = (days: readonly DayStat[], of: (day: DayStat) => number) =>
  days.reduce((total, day) => total + of(day), 0);

function counted(task: WeekTask, days: readonly DayStat[]): number {
  switch (task.id) {
    case 'fight':
      return sum(days, (day) => day.n);
    case 'win':
      return sum(days, (day) => day.w);
    case 'catch':
      return sum(days, (day) => day.c);
    case 'modes':
      return new Set(days.flatMap((day) => day.modes)).size;
    case 'team':
      return new Set(days.flatMap((day) => day.used)).size;
    case 'types':
      return POKEMON_TYPES.filter((type) => days.some((day) => usedType(day, type))).length;
    case 'type':
      return days.filter((day) => task.type && usedType(day, task.type)).length;
    case 'daily':
      return days.filter((day) => day.modes.includes('daily')).length;
    case 'daybook':
    case 'contest':
    case 'type-train': {
      const { id } = task;
      return days.filter((day) => day.acts.includes(id)).length;
    }
  }
}

/** How far a task is with the entries of its week (see {@link weekStats}). */
export function taskProgress(task: WeekTask, days: readonly DayStat[]): TaskProgress {
  const have = Math.min(counted(task, days), task.need);
  return { have, need: task.need, done: have >= task.need };
}
