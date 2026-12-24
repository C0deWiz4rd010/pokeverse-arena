import { titleCase } from '../../core/ui/format';
import { EMPTY_JOURNAL, JOURNAL_KEY, asJournal } from '../../game/progress/journal';
import {
  taskProgress,
  weekKey,
  weekStats,
  weekTasks,
  type TaskProgress,
  type WeekTask,
  type WeekTaskId,
} from '../../game/progress/week';
import type { Line, ReadContext } from './mode-status';

interface TaskView {
  readonly text: string;
  /** Where the task can be done. */
  readonly path: string;
  readonly queryParams?: Readonly<Record<string, string>>;
}

/** The week's tasks as the page words them (English source text, `{0}` = how many). */
export const TASK_VIEWS: Readonly<Record<WeekTaskId, TaskView>> = {
  fight: { text: 'Fight {0} battles', path: '/battle' },
  win: { text: 'Win {0} battles', path: '/battle' },
  modes: { text: 'Fight in {0} different modes', path: '/arena' },
  team: { text: 'Fight with {0} different Pokémon', path: '/tournaments' },
  types: { text: 'Fight with Pokémon of {0} different types', path: '/battle' },
  type: { text: 'Fight with a Pokémon of the {0} type', path: '/pokedex' },
  daily: { text: 'Play the Daily Challenge', path: '/battle' },
  catch: { text: 'Catch {0} Pokémon', path: '/world' },
  daybook: { text: 'Finish a Daybook page', path: '/daybook' },
  contest: { text: 'Join a contest', path: '/contest' },
  'type-train': {
    text: 'Do a round of type training',
    path: '/type-lab',
    queryParams: { tab: 'train' },
  },
};

export interface WeekRow extends TaskProgress {
  readonly id: WeekTaskId;
  readonly line: Line;
  readonly path: string;
  readonly queryParams: Readonly<Record<string, string>> | null;
}

export interface WeekPass {
  readonly rows: readonly WeekRow[];
  readonly done: number;
}

function wording({ id, need, type }: WeekTask): Pick<WeekRow, 'line' | 'queryParams'> {
  const { text, queryParams = null } = TASK_VIEWS[id];
  return type
    ? { line: { text, params: [titleCase(type)], translate: true }, queryParams: { types: type } }
    : { line: { text, params: [need] }, queryParams };
}

/** This week's tasks and how far the diary says they are. */
export function weekPass({ peek, day }: ReadContext): WeekPass {
  const days = weekStats(asJournal(peek(JOURNAL_KEY)) ?? EMPTY_JOURNAL, day);
  const rows = weekTasks(weekKey(day)).map((task) => ({
    id: task.id,
    path: TASK_VIEWS[task.id].path,
    ...wording(task),
    ...taskProgress(task, days),
  }));
  return { rows, done: rows.filter((row) => row.done).length };
}
