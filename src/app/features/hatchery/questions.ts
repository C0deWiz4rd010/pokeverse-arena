/** What the Hatchery asks before a press: what would be lost by it, and an empty nest once per run. */
import type { ConfirmOptions } from '../../core/ui/confirm/confirm.service';
import { animalOf } from '../../game/modes/hatchery/stable';
import type {
  Breeding,
  HatcheryAction,
  HatcheryState,
  Order,
} from '../../game/modes/hatchery/types';
import type { HatcheryWords } from './hatchery-words';
import { readyFor } from './needs';
import { couplesOf } from './outlook';

export const GIVE_UP: ConfirmOptions = {
  title: 'Give up',
  text: "Give up this run? Its points won't count for your reputation.",
  confirm: 'Give up',
  danger: true,
};

/** The scored run of a day, also of an earlier one. */
export const GIVE_UP_DAILY: ConfirmOptions = {
  ...GIVE_UP,
  text: 'Give up the Daily Hatchery? Your points stay as its result, but you get no coins.',
};

/** What giving up would lose: also the heir, who only comes along from a finished run. */
export function giveUpOf(
  state: HatcheryState | null,
  isDaily: boolean,
  words: HatcheryWords,
): ConfirmOptions {
  if (isDaily) return GIVE_UP_DAILY;
  const heir = state && animalOf(state, state.heir);
  if (!heir) return GIVE_UP;
  return {
    ...GIVE_UP,
    text: "Give up this run? Its points won't count for your reputation, and {0} won't be your heir.",
    params: [words.who(heir)],
  };
}

export const EMPTY_NEST: ConfirmOptions = {
  title: 'End the week without a pair?',
  text: 'No pair that fits is in the nest, so nobody lays an egg this week.',
  confirm: 'End week',
};

export interface Asker {
  readonly words: HatcheryWords;
  readonly data: Breeding | null;
  /** The certain orders that the action would make uncertain. Can take a while. */
  broken(action: HatcheryAction): readonly Order[];
  /** The player has answered {@link EMPTY_NEST} in this run. */
  readonly isEmptyAsked: boolean;
}

/** What has to be asked before a press; null = nothing. */
export function questionFor(
  action: HatcheryAction,
  state: HatcheryState,
  asker: Asker,
): ConfirmOptions | null {
  // What is ready and not handed over is lost for good, however sure it was.
  if (action.t === 'finish') return unfinished(state, asker);
  // The rules know which actions can make a certain order uncertain; the others break nothing.
  const broken = asker.broken(action);
  if (broken.length) {
    return {
      title: 'Really do this?',
      text:
        broken.length > 1
          ? 'If you do this, the orders for {0} are no longer certain.'
          : 'If you do this, the order for {0} is no longer certain.',
      params: [namesOf(broken, asker)],
      confirm: 'Do it anyway',
      danger: true,
    };
  }
  if (action.t !== 'endWeek' || asker.isEmptyAsked) return null;
  return couplesOf(state, asker.data!).some(({ egg }) => egg) ? null : EMPTY_NEST;
}

function unfinished(state: HatcheryState, asker: Asker): ConfirmOptions | null {
  const ready = state.orders.filter((order) => readyFor(state, order).length);
  if (!ready.length) return null;
  return {
    title: 'Finish the run?',
    text:
      ready.length > 1
        ? 'The orders for {0} are ready. Finish without handing them over?'
        : 'The order for {0} is ready. Finish without handing it over?',
    params: [namesOf(ready, asker)],
    confirm: 'Finish the run',
    danger: true,
  };
}

const namesOf = (orders: readonly Order[], { words }: Asker): string =>
  words.list(orders.map(({ dex }) => words.species(dex)));
