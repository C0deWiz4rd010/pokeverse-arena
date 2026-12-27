/**
 * The end of a week, and what it would break (docs/hatchery-contract.md, 2.12 and 2.13). The
 * forecast runs the very function that ends the week, once for every way the eggs can turn out,
 * so it cannot be wrong.
 */
import { withBorn } from './born';
import { ROOM } from './check';
import { fits, motherOf } from './compat';
import { certainSex, lastSexOf, layEgg, learnMove, wantedMoves, withLastSex } from './inherit';
import { bind, certainOf, factsOf, renew, type Laid } from './note';
import { actNow, isNow, lostBetween } from './now';
import { MAX_ORDERS } from './order';
import { animalOf, crowdOf } from './stable';
import type {
  Animal,
  Breeding,
  Egg,
  HatcheryAction,
  HatcheryState,
  PairMemory,
  WeekReport,
} from './types';

export type FirstSex = 'f' | 'm';

export interface WeekChange {
  /** In the next week, with a note that does not use the natures of who has just hatched. */
  readonly state: HatcheryState;
  /** Pairs whose first egg could have been of either sex. */
  readonly open: number;
}

/**
 * Everything of a week change that does not bring anybody new. `sexes` replace the drawn sex of
 * first eggs, in the order in which they are laid; the forecast needs nothing else of the seed.
 */
export function advance(
  state: HatcheryState,
  seed: string,
  data: Breeding,
  sexes: readonly FirstSex[] = [],
): WeekChange {
  const { train, orders, week, weeks } = state;
  const wanted = wantedMoves(orders);
  const nest = layAll(state, seed, data, sexes);

  const taught = state.stable.map((animal) =>
    animal.id === train?.[0]
      ? { ...animal, moves: learnMove(animal.moves, { id: train[1], links: 1 }, wanted) }
      : animal,
  );
  const eggs = [...state.eggs, ...nest.laid.map(({ egg }) => egg)].map((egg) => ({
    ...egg,
    left: egg.left - 1,
  }));
  const hatched = eggs.filter(({ left }) => left <= 0);
  const gone = orders.filter(({ due }) => due <= week);

  const last: WeekReport = {
    laid: nest.laid.map(({ egg }) => egg.id),
    hatched: hatched.map(({ id }) => id),
    learnt: train,
    gone: gone.map(({ no }) => no),
    came: [],
    full: nest.isFull,
  };
  const next: HatcheryState = {
    ...state,
    week: week + 1,
    phase: week < weeks ? 'week' : 'closing',
    stable: [...taught, ...hatched.map(hatch)],
    eggs: eggs.filter(({ left }) => left > 0),
    born: withBorn(state.born, hatched),
    train: null,
    pairs: nest.pairs,
    orders: orders.filter((order) => !gone.includes(order)),
    nextId: state.nextId + nest.laid.length,
    eggNo: state.eggNo + nest.laid.length,
    missed: Math.min(MAX_ORDERS, state.missed + gone.length),
    last,
  };
  const hidden = new Set(hatched.filter(({ sure }) => !sure).map(({ id }) => id));
  const notes = bind(state.note, nest.laid, train);
  return {
    state: { ...next, note: renew(notes, factsOf(next, hidden), data) },
    open: nest.open,
  };
}

/** An animal for good: what only an egg has is gone. */
function hatch({ left: _left, sure: _sure, ...animal }: Egg): Animal {
  return animal;
}

interface Nest {
  readonly laid: readonly Laid[];
  readonly pairs: PairMemory;
  readonly open: number;
  readonly isFull: boolean;
}

/** Places 1 + 2 and then 2 + 3 lay, if they fit and there is room. */
function layAll(
  state: HatcheryState,
  seed: string,
  data: Breeding,
  sexes: readonly FirstSex[],
): Nest {
  const { items, bracerStat, owned } = state;
  const wanted = wantedMoves(state.orders);
  const laid: Laid[] = [];
  let pairs = state.pairs;
  let open = 0;
  let isFull = false;
  for (const at of [0, 1] as const) {
    const [a, b] = [animalOf(state, state.places[at]), animalOf(state, state.places[at + 1]!)];
    if (!a || !b || !fits(a, b, data).ok) continue;
    if (crowdOf(state) + laid.length >= ROOM) {
      isFull = true;
      continue;
    }
    const mother = motherOf(a, b);
    const father = mother === a ? b : a;
    const line = data.lines.get(mother.dex)!;
    let last = lastSexOf(pairs, a.id, b.id);
    if (!certainSex(line, last)) {
      const sex = sexes[open++];
      // As if its last egg had been the other one.
      if (sex) last = sex === 'f' ? 'm' : 'f';
    }
    const egg = layEgg(mother, father, {
      seed,
      eggNo: state.eggNo + laid.length,
      id: state.nextId + laid.length,
      last,
      everstone: items.everstone,
      bracer: items.bracer === null ? null : [items.bracer, bracerStat],
      incubator: owned.incubator,
      wanted,
      data,
    });
    pairs = withLastSex(pairs, line, [a.id, b.id], egg.sex);
    const holder = items.everstone === mother.id ? 1 : items.everstone === father.id ? 2 : 0;
    laid.push({ egg, mother: mother.id, father: father.id, holder });
  }
  return { laid, pairs, open, isFull };
}

/** The orders that stay certain whatever the eggs turn out to be, if the week ends now. */
export function forecast(state: HatcheryState, data: Breeding): ReadonlySet<number> {
  const outcome = (sexes: readonly FirstSex[]) => advance(state, 'forecast', data, sexes);
  const first = outcome(['f', 'f']);
  let certain = [...certainOf(first.state)];
  for (let bits = 1; bits < 1 << first.open; bits++) {
    const other = outcome([bits & 1 ? 'm' : 'f', bits & 2 ? 'm' : 'f']);
    const still = certainOf(other.state);
    certain = certain.filter((no) => still.has(no));
  }
  return new Set(certain);
}

/**
 * Numbers of the certain orders that an action would make uncertain; the page asks before it does
 * that. Placing, holding and training change nothing yet: they are asked about with the week.
 */
export function breaks(
  state: HatcheryState,
  action: HatcheryAction,
  data: Breeding,
): readonly number[] {
  if (action.t === 'endWeek') {
    if (state.phase !== 'week') return [];
    const still = forecast(state, data);
    return [...certainOf(state)].filter((no) => !still.has(no));
  }
  if (!isNow(action)) return [];
  const next = actNow(state, action, data);
  return next ? lostBetween(state, next) : [];
}
