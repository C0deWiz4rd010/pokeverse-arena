/**
 * The note: a timetable that proves orders, and everything that keeps it true
 * (docs/hatchery-contract.md, 2.8). What `check` accepts is certain, nothing else.
 */
import { check } from './check';
import { BIG, factOf, meets } from './order';
import { cheapest } from './solver';
import { byNumber } from './stable';
import { fill } from './timetable';
import type {
  Breeding,
  Cell,
  Egg,
  Fact,
  Facts,
  HatcheryState,
  Note,
  Order,
  OrderState,
  Plan,
  Ref,
  Step,
} from './types';

/** A note that `check` accepts, with the weeks until each plan is done. */
export interface Proof {
  readonly note: Note;
  readonly ends: readonly number[];
}

/** An egg with the animals that laid it: `Egg.from` only has their lines. */
export interface Laid {
  readonly egg: Egg;
  readonly mother: number;
  readonly father: number;
  /** Who held the Everstone, as in a step. */
  readonly holder: 0 | 1 | 2;
}

type Known = Pick<HatcheryState, 'week' | 'stable' | 'eggs' | 'pairs' | 'orders' | 'owned'>;

const NOBODY: ReadonlySet<number> = new Set();

/**
 * What search and checker may know. The natures of `hidden` animals are not decided yet. By number,
 * so that nothing depends on who was bought first.
 */
export const factsOf = (state: Known, hidden: ReadonlySet<number> = NOBODY): Facts => ({
  week: state.week,
  animals: [
    ...byNumber(state.stable).map((animal) => factOf(animal, hidden.has(animal.id))),
    ...state.eggs.map((egg) => factOf(egg)),
  ],
  pairs: state.pairs,
  orders: state.orders,
  incubator: state.owned.incubator,
});

/** Numbers of the orders that are certain. */
export const certainOf = ({ note }: Pick<HatcheryState, 'note'>): ReadonlySet<number> =>
  new Set(note?.plans.map(({ no }) => no));

/** Animals and eggs that are promised to an order and in no other plan. */
export const promisedOf = (note: Note | null): ReadonlySet<number> =>
  new Set(note?.plans.flatMap(({ claim }) => (claim === null ? [] : [claim])));

export function prove(note: Note, facts: Facts, data: Breeding): Proof | null {
  const verdict = check(note, facts, data);
  return 'ends' in verdict ? { note, ends: verdict.ends } : null;
}

/** The animal or egg that fulfils the order first. */
export function firstFor(
  order: Pick<Order, 'kind' | 'dex' | 'moves' | 'nature'>,
  animals: readonly Fact[],
): Fact | null {
  let first: Fact | null = null;
  for (const one of animals) {
    if (!meets(one, order)) continue;
    if (!first || one.wait < first.wait || (one.wait === first.wait && one.id < first.id))
      first = one;
  }
  return first;
}

/** What to search for an order. */
export const wantOf = ({ kind, moves, nature }: Order) => ({
  moves,
  nature: kind === BIG ? nature : null,
});

/** Add one plan to a note without touching the others: it gets the free cells. */
export function insert(note: Note | null, plan: Plan, facts: Facts, data: Breeding): Proof | null {
  const plans = [...(note?.plans ?? []), plan];
  const priority = plans.map((_, p) => p).reverse();
  return prove({ plans, rows: fill(plans, note?.rows ?? [], facts, data, priority) }, facts, data);
}

/** The big order first, because it is worth the most; then what is due first. */
const byWeight = (a: Order, b: Order): number =>
  Number(b.kind === BIG) - Number(a.kind === BIG) || a.due - b.due || a.no - b.no;

/** Prove all of `orders` together, or null. */
export function proveAll(orders: readonly Order[], facts: Facts, data: Breeding): Proof | null {
  const sorted = [...orders].sort(byWeight);
  // First every order takes an animal that is there. If one of them is needed as a parent, only the
  // big order does.
  let most = Infinity;
  for (const isTaken of [() => true, ({ kind }: Order) => kind === BIG]) {
    const claims = sorted.filter(isTaken).reduce((taken, order) => {
      const free = facts.animals.filter(({ id }) => ![...taken.values()].includes(id));
      const first = firstFor(order, free);
      return first ? taken.set(order.no, first.id) : taken;
    }, new Map<number, number>());
    // The same animals as before, so the same answer.
    if (claims.size === most) return null;
    most = claims.size;
    const plans = plansFor(sorted, claims, facts, data);
    const proof = plans && proveInAnyOrder(plans, facts, data);
    if (proof) return proof;
  }
  return null;
}

function plansFor(
  orders: readonly Order[],
  claims: ReadonlyMap<number, number>,
  facts: Facts,
  data: Breeding,
): Plan[] | null {
  const promised = new Set(claims.values());
  const free = { ...facts, animals: facts.animals.filter(({ id }) => !promised.has(id)) };
  const plans: Plan[] = [];
  for (const order of orders) {
    const claim = claims.get(order.no);
    if (claim !== undefined) {
      plans.push({ no: order.no, claim, steps: [] });
      continue;
    }
    const weeks = order.due - facts.week;
    const way = weeks > 0 && cheapest(free, wantOf(order), weeks, data).get(order.dex);
    if (!way) return null;
    plans.push({ no: order.no, claim: null, steps: way.steps });
  }
  return plans;
}

/** Try every order of priority, at most six; first the one by due weeks. */
function proveInAnyOrder(plans: readonly Plan[], facts: Facts, data: Breeding): Proof | null {
  const dueOf = (p: number) => facts.orders.find(({ no }) => no === plans[p]!.no)?.due ?? 0;
  const byDue = plans.map((_, p) => p).sort((a, b) => dueOf(a) - dueOf(b));
  for (const priority of permutations(byDue)) {
    const proof = prove({ plans, rows: fill(plans, [], facts, data, priority) }, facts, data);
    if (proof) return proof;
  }
  return null;
}

const permutations = (list: readonly number[]): number[][] =>
  list.length < 2
    ? [[...list]]
    : list.flatMap((first, i) =>
        permutations([...list.slice(0, i), ...list.slice(i + 1)]).map((rest) => [first, ...rest]),
      );

/** All subsets but the empty one, the largest first; of equal ones those with the first items. */
function subsets<T>(list: readonly T[]): T[][] {
  const all: T[][] = [];
  for (let bits = (1 << list.length) - 1; bits; bits--)
    all.push(list.filter((_, i) => bits & (1 << (list.length - 1 - i))));
  return all.sort((a, b) => b.length - a.length);
}

/** The note with only these orders. */
function only({ plans, rows }: Note, nos: readonly number[]): Note {
  const kept = plans.filter(({ no }) => nos.includes(no));
  const move = (cell: Cell): Cell => {
    const p = cell ? kept.indexOf(plans[cell[0]]!) : -1;
    return p < 0 ? null : [p, cell![1]];
  };
  return { plans: kept, rows: rows.map(([nest, train]) => [move(nest), move(train)]) };
}

/** The largest part of a note that is still true. */
function kept(note: Note, facts: Facts, data: Breeding): Proof | null {
  const nos = note.plans
    .map(({ no }) => no)
    .filter((no) => facts.orders.some((order) => order.no === no));
  for (const some of subsets(nos)) {
    const proof = prove(only(note, some), facts, data);
    if (proof) return proof;
  }
  return null;
}

const sum = (numbers: readonly number[]): number => numbers.reduce((a, b) => a + b, 0);

/**
 * The next note, from what the old ones still prove. It has every order of the best of them, and
 * a new search replaces it only when it brings more orders, or the same ones sooner. So nothing
 * gets uncertain by itself.
 */
export function renew(notes: readonly (Note | null)[], facts: Facts, data: Breeding): Note | null {
  let best: Proof | null = null;
  for (const note of notes) {
    const proof: Proof | null = note && kept(withoutKnown(note, facts), facts, data);
    if (proof && (!best || proof.note.plans.length > best.note.plans.length)) best = proof;
  }
  const has = best?.note.plans.map(({ no }) => no) ?? [];
  const orders = [...facts.orders].sort(
    (a, b) => Number(b.kind === BIG) - Number(a.kind === BIG) || a.no - b.no,
  );
  for (const some of subsets(orders)) {
    if (!has.every((no) => some.some((order) => order.no === no))) continue;
    const proof = proveAll(some, facts, data);
    if (!proof) continue;
    const isBetter = some.length > has.length || !best || sum(proof.ends) < sum(best.ends);
    return (isBetter ? proof : best!).note;
  }
  return best?.note ?? null;
}

/** The note without one step of a plan; what waits for its child or trainee gets `by` instead. */
function withDone(note: Note, p: number, done: number, by: Ref): Note {
  const { no, steps } = note.plans[p]!;
  const isLast = done === steps.length - 1;
  const refOf = (ref: Ref): Ref => {
    if ('own' in ref || ref.step < done) return ref;
    return ref.step === done ? by : { step: ref.step - 1 };
  };
  const stepOf = (step: Step): Step =>
    step.t === 'train'
      ? { ...step, who: refOf(step.who) }
      : { ...step, mother: refOf(step.mother), father: refOf(step.father) };
  const plan: Plan = isLast
    ? { no, claim: 'own' in by ? by.own : null, steps: [] }
    : { no, claim: null, steps: steps.filter((_, at) => at !== done).map(stepOf) };
  const cellOf = (cell: Cell): Cell => {
    if (!cell || cell[0] !== p || cell[1] < done) return cell;
    return isLast || cell[1] === done ? null : [p, cell[1] - 1];
  };
  return {
    plans: note.plans.map((old, i) => (i === p ? plan : old)),
    rows: note.rows.map(([nest, train]) => [cellOf(nest), cellOf(train)]),
  };
}

/** Whether an egg is what the step wants: from the same two animals, whoever put them together. */
const isChild = (step: Step, { egg, mother, father, holder }: Laid): boolean =>
  step.t === 'breed' &&
  'own' in step.mother &&
  'own' in step.father &&
  step.mother.own === mother &&
  step.father.own === father &&
  step.dex === egg.dex &&
  (step.sex === null || step.sex === egg.sex) &&
  (step.holder === 0 || step.holder === holder);

/**
 * The note after a week: what was laid is no longer a plan. An egg can fill one of several steps,
 * or none, so there is one note for every assignment; `renew` takes the best, and drops what was
 * learnt.
 */
export function bind(note: Note | null, laid: readonly Laid[]): Note[] {
  if (!note) return [];
  let notes = [note];
  for (const one of laid) {
    notes = notes.flatMap((old) => [
      ...old.plans.flatMap(({ steps }, p) =>
        steps.flatMap((step, at) =>
          isChild(step, one) ? [withDone(old, p, at, { own: one.egg.id })] : [],
        ),
      ),
      old,
    ]);
  }
  return notes.map(({ plans, rows }) => ({ plans, rows: rows.slice(1) }));
}

/** The animal that a lesson is for, behind all lessons before it; null = it is not born yet. */
function pupilOf(steps: readonly Step[], lesson: number): number | null {
  for (let at = lesson; ; ) {
    const step = steps[at];
    if (step?.t !== 'train') return null;
    if ('own' in step.who) return step.who.own;
    // A damaged note could go round in a circle.
    if (step.who.step >= at) return null;
    at = step.who.step;
  }
}

/**
 * The note without lessons that are over: the pupil has learnt the move, maybe for another plan, or
 * has it from its parents. `check` finds such a lesson harmless, but the rules refuse it: the tip
 * would ask for it again and again, and never name the pair that waits for it. The same object =
 * there was none.
 */
export function withoutKnown(note: Note, facts: Facts): Note {
  for (const [p, { steps }] of note.plans.entries()) {
    for (const [at, step] of steps.entries()) {
      if (step.t !== 'train') continue;
      const pupil = facts.animals.find(({ id }) => id === pupilOf(steps, at));
      if (pupil?.moves.includes(step.move))
        return withoutKnown(withDone(note, p, at, step.who), facts);
    }
  }
  return note;
}

/**
 * How sure an open order is. *None* is a real no: not even with luck in everything and with the
 * incubator, only with a new animal. The money for the incubator may be missing now, but a delivery
 * or a few sales can still bring it.
 */
export function orderState(state: HatcheryState, no: number, data: Breeding): OrderState {
  if (certainOf(state).has(no)) return 'certain';
  const order = state.orders.find((one) => one.no === no);
  if (!order) return 'none';
  const facts = { ...factsOf(state), incubator: true };
  const weeks = order.due - state.week;
  const lucky = { ...order, kind: 0 } as const;
  const isThere = facts.animals.some(
    (one) =>
      one.wait <= weeks &&
      meets(one, lucky) &&
      (order.kind !== BIG || one.nature < 0 || one.nature === order.nature),
  );
  if (isThere) return 'luck';
  return weeks > 0 && cheapest(facts, wantOf(order), weeks, data, true).has(order.dex)
    ? 'luck'
    : 'none';
}

/** Before the choice the big order is proven with the animals on offer. */
const factsNow = (state: HatcheryState): Facts =>
  factsOf(state.phase === 'pick' ? { ...state, stable: state.offer } : state);

/**
 * The state with a note that is true and has no lesson that is over, as older saves can have. A
 * save is never trusted: a note that proves nothing is searched again. The same object back = it was fine.
 */
export function proven(state: HatcheryState, data: Breeding): HatcheryState {
  const facts = factsNow(state);
  const isFine = (old: Note) => withoutKnown(old, facts) === old && prove(old, facts, data);
  if (state.note && isFine(state.note)) return state;
  const note = renew([state.note], facts, data);
  return note === state.note ? state : { ...state, note };
}

/**
 * The same for a run that has just been loaded: a damaged note can also be true and have lost
 * plans, so whatever is not on it is searched once more. The rules leave no order uncertain that
 * this could prove, so a sound save comes back as the same object.
 */
export function restored(state: HatcheryState, data: Breeding): HatcheryState {
  const sound = proven(state, data);
  const known = certainOf(sound).size;
  if (known >= state.orders.length) return sound;
  const note = renew([sound.note], factsNow(state), data);
  return certainOf({ note }).size > known ? { ...sound, note } : sound;
}
