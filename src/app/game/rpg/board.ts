/**
 * The towns' notice boards: three tasks a day, generated from the seed and never stored. The save only
 * holds the progress and claims of the boards read today.
 */
import { SeededRng } from '../../core/utils/rng';
import { claimed } from './cooking';
import { addItem, consumeItem, itemCount } from './inventory';
import { MAPS } from './maps';
import type { BerryId, BoardState, ItemId, RpgSave } from './rpg-types';

/** The maps whose wild Pokémon a town asks about. */
export const BOARD_TOWNS: Readonly<Record<string, readonly string[]>> = {
  'home-town': ['home-town', 'route-1'],
  'gym-town': ['route-1', 'route-2'],
  stonehollow: ['route-2', 'cave'],
  sunreach: ['route-3'],
  mistfall: ['route-4'],
  crownspire: ['route-5'],
};

export type Task =
  | { readonly kind: 'catch'; readonly species: string; readonly need: 1 }
  | { readonly kind: 'deliver'; readonly item: BerryId; readonly need: 2 | 3 }
  | { readonly kind: 'defeat'; readonly species: string; readonly need: 3 };

export const TASK_TEXT: Readonly<Record<Task['kind'], string>> = {
  catch: 'Wanted: {0}! Please catch one for my study.',
  deliver: 'My pantry is empty. Can you bring {0} ×{1}?',
  defeat: 'Too many {0} around here! Defeat {1} of them.',
};

const BERRIES: readonly BerryId[] = ['cheri-berry', 'pecha-berry', 'oran-berry', 'leppa-berry'];
const ALL_DONE_BERRIES = 3;

export function tasksFor(town: string, day: string, seed: number, nuzlocke: boolean): readonly [Task, Task, Task] {
  const rng = new SeededRng(`${seed}:board:${day}:${town}`);
  // only species that are out at any hour
  const species = [
    ...new Set((BOARD_TOWNS[town] ?? []).flatMap((id) => MAPS[id]?.encounter?.table.filter((e) => !e.time).map((e) => e.species) ?? [])),
  ];
  const [first, second] = rng.shuffle(species) as [string, string];
  const item = rng.pick(BERRIES);
  return [
    nuzlocke ? { kind: 'defeat', species: first, need: 3 } : { kind: 'catch', species: first, need: 1 },
    { kind: 'deliver', item, need: item === 'leppa-berry' ? 2 : 3 },
    { kind: 'defeat', species: second, need: 3 },
  ];
}

/** The towns' state that still counts today, or a fresh day. */
const current = (save: RpgSave, today: string): BoardState =>
  save.board && claimed(save.board.day, today) ? save.board : { day: today, towns: {} };

/** Reading a board accepts its tasks; the same save back when it was read before. */
export function openBoard(save: RpgSave, town: string, today: string): RpgSave {
  if (!BOARD_TOWNS[town]) return save;
  const board = current(save, today);
  if (board === save.board && board.towns[town]) return save;
  return { ...save, board: { day: board.day, towns: { ...board.towns, [town]: { n: [0, 0, 0], done: [false, false, false] } } } };
}

export interface TaskView {
  readonly task: Task;
  readonly have: number;
  readonly done: boolean;
  /** Fulfilled and not yet claimed. */
  readonly ready: boolean;
}

/** A read board's tasks with their progress; empty when it was not read. */
export function taskViews(save: RpgSave, town: string): TaskView[] {
  const state = save.board?.towns[town];
  if (!save.board || !state) return [];
  return tasksFor(town, save.board.day, save.rng.seed, !!save.nuzlocke).map((task, i) => {
    const have = Math.min(task.need, task.kind === 'deliver' ? itemCount(save, task.item) : (state.n[i] ?? 0));
    const done = !!state.done[i];
    return { task, have: done ? task.need : have, done, ready: !done && have >= task.need };
  });
}

/** A wild Pokémon was caught or defeated: count it on every board read today. */
export function recordTask(save: RpgSave, kind: 'catch' | 'defeat', species: string, today: string): RpgSave {
  const board = save.board;
  if (!board || !claimed(board.day, today)) return save;
  let changed = false;
  const towns = Object.fromEntries(
    Object.entries(board.towns).map(([town, state]) => {
      const tasks = tasksFor(town, board.day, save.rng.seed, !!save.nuzlocke);
      const n = tasks.map((task, i) => {
        const have = state.n[i] ?? 0;
        if (task.kind !== kind || task.species !== species || state.done[i] || have >= task.need) return have;
        changed = true;
        return have + 1;
      });
      return [town, { n, done: state.done }];
    }),
  );
  return changed ? { ...save, board: { ...board, towns } } : save;
}

export interface Reward {
  readonly money?: number;
  readonly item?: ItemId;
  readonly qty?: number;
  /** The third claim of the day also brings Leppa Berries. */
  readonly bonus?: { readonly item: BerryId; readonly qty: number };
}

export function claim(save: RpgSave, town: string, i: number, today: string): { save: RpgSave; reward: Reward } | null {
  const view = taskViews(save, town)[i];
  if (!view?.ready || !save.board || !claimed(save.board.day, today)) return null;
  const { task } = view;
  const base = 200 + 100 * save.badges.length;
  let next = save;
  let reward: Reward;
  if (task.kind === 'deliver') {
    for (let n = 0; n < task.need; n++) next = consumeItem(next, task.item)!;
    const item: ItemId = task.item === 'cheri-berry' || task.item === 'pecha-berry' ? 'great-ball' : 'super-potion';
    next = addItem(next, item, 2);
    reward = { item, qty: 2 };
  } else {
    const money = task.kind === 'catch' ? Math.round(1.5 * base) : base;
    next = { ...next, money: next.money + money };
    reward = { money };
  }
  const state = save.board.towns[town]!;
  const done = [0, 1, 2].map((j) => j === i || !!state.done[j]);
  if (done.every(Boolean)) {
    next = addItem(next, 'leppa-berry', ALL_DONE_BERRIES);
    reward = { ...reward, bonus: { item: 'leppa-berry', qty: ALL_DONE_BERRIES } };
  }
  return { reward, save: { ...next, board: { ...save.board, towns: { ...save.board.towns, [town]: { n: state.n, done } } } } };
}
