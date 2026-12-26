/**
 * The only judge of a note (docs/hatchery-contract.md, 2.8): it plays the timetable week by week on
 * small animals with the real rules, and with the worst luck. It must not know how a plan was
 * found, so it imports neither the search nor the timetable; a spec guards that.
 */
import { DITTO, fits, motherOf } from './compat';
import {
  certainSex,
  childMoves,
  hatchWeeks,
  lastSexOf,
  learnMove,
  wantedMoves,
  withLastSex,
} from './inherit';
import { meets } from './order';
import type { Breeding, Cell, Facts, Note, Order, Plan, Ref, Sex, Step } from './types';

/** Animals and eggs that the stable holds. */
export const ROOM = 20;

/** Why a note proves nothing. */
export type Refusal =
  /** A cell or a step points to something that is not there. */
  | 'broken'
  | 'unknown order'
  | 'order twice'
  /** The promised animal is not in the stable. */
  | 'gone'
  /** The promised animal or child is not what the order asks for. */
  | 'unmet'
  | 'late'
  /** The rows end before the child is there. */
  | 'unfinished'
  /** A parent or the trainee is not born yet, or has left. */
  | 'absent'
  /** It would need the right sex by chance. */
  | 'luck'
  | 'no fit'
  | 'swapped'
  | 'line'
  | 'full'
  | 'untrainable'
  /** The trainee sits in the nest. */
  | 'busy';

/** `ends` = weeks from now until each plan has its animal. */
export type Verdict = { readonly ends: readonly number[] } | { readonly why: Refusal };

type Breed = Extract<Step, { t: 'breed' }>;

interface Small {
  readonly id: number;
  readonly dex: number;
  /** null = only luck decides. */
  readonly sex: Sex | null;
  readonly nature: number;
  moves: readonly number[];
  readonly hatched: boolean;
  /** Week, counted from now, from which it can do something. */
  readonly ready: number;
}

/** A child only stands in a plan after its parents; a claim needs no steps. */
function isWhole({ claim, steps }: Plan): boolean {
  if (claim !== null) return steps.length === 0;
  const isEarlier = (ref: Ref, at: number) =>
    'own' in ref || (Number.isInteger(ref.step) && ref.step >= 0 && ref.step < at);
  return (
    steps.at(-1)?.t === 'breed' &&
    steps.every((step, at) =>
      step.t === 'train'
        ? isEarlier(step.who, at)
        : isEarlier(step.mother, at) && isEarlier(step.father, at),
    )
  );
}

export function check(note: Note, facts: Facts, data: Breeding): Verdict {
  const { plans, rows } = note;
  const orders: Order[] = [];
  for (const plan of plans) {
    const order = facts.orders.find(({ no }) => no === plan.no);
    if (!order) return { why: 'unknown order' };
    if (orders.includes(order)) return { why: 'order twice' };
    if (!isWhole(plan)) return { why: 'broken' };
    orders.push(order);
  }
  const isCell = (cell: Cell, t: Step['t']) =>
    cell === null || plans[cell[0]]?.steps[cell[1]]?.t === t;
  if (!rows.every(([nest, train]) => isCell(nest, 'breed') && isCell(train, 'train')))
    return { why: 'broken' };
  return new Replay(note, orders, facts, data).run();
}

/** One replay. A refusal is thrown away with it, so it may change its own animals freely. */
class Replay {
  private readonly live = new Map<number, Small>();
  /** Children by plan and step. */
  private readonly born: (number | undefined)[][];
  /** Steps whose first egg had the wrong sex. */
  private readonly unlucky = new Set<Step>();
  private readonly ends: (number | undefined)[];
  private readonly wanted: ReadonlySet<number>;
  private pairs: Facts['pairs'];
  /**
   * Children count down from -1. The next free number could be the one of a parent who was sold, and
   * the plan would find an unborn child of another plan in its place.
   */
  private lastChild = 0;
  /** The pair that lays this week. */
  private nest: readonly Small[] = [];

  constructor(
    private readonly note: Note,
    private readonly orders: readonly Order[],
    private readonly facts: Facts,
    private readonly data: Breeding,
  ) {
    for (const { wait, ...one } of facts.animals) this.live.set(one.id, { ...one, ready: wait });
    this.born = note.plans.map(() => []);
    this.ends = note.plans.map(() => undefined);
    this.wanted = wantedMoves(facts.orders);
    this.pairs = facts.pairs;
  }

  run(): Verdict {
    const { rows } = this.note;
    // Every plan ends or is refused by the week in which its order is due.
    for (let week = 0; ; week++) {
      const late = this.deliver(week);
      if (late) return { why: late };
      const { ends } = this;
      if (ends.every((end) => end !== undefined)) return { ends };
      const [nest, train] = rows[week] ?? [null, null];
      const why = this.breed(nest, week) ?? this.train(train, week);
      if (why) return { why };
    }
  }

  /** Every animal that is finished leaves at once, before the pair of the week is put together. */
  private deliver(week: number): Refusal | null {
    const { plans, rows } = this.note;
    for (const [p, plan] of plans.entries()) {
      if (this.ends[p] !== undefined) continue;
      const id = plan.claim ?? this.born[p]![plan.steps.length - 1];
      const animal = id === undefined ? undefined : this.live.get(id);
      if (plan.claim !== null && !animal) return 'gone';
      const order = this.orders[p]!;
      if (this.facts.week + week > order.due)
        return animal || week < rows.length ? 'late' : 'unfinished';
      if (!animal || animal.ready > week) continue;
      if (!meets(animal, order)) return 'unmet';
      this.ends[p] = week;
      this.live.delete(animal.id);
    }
    return null;
  }

  /** The animal a step means, once it is there and has learnt what it should. */
  private find(plan: number, ref: Ref, week: number): Small | null {
    let id: number | undefined;
    if ('own' in ref) id = ref.own;
    else {
      const step = this.note.plans[plan]!.steps[ref.step]!;
      if (step.t === 'train') {
        const trainee = this.find(plan, step.who, week);
        return trainee?.moves.includes(step.move) ? trainee : null;
      }
      id = this.born[plan]![ref.step];
    }
    const animal = id === undefined ? undefined : this.live.get(id);
    return animal && animal.ready <= week ? animal : null;
  }

  private breed(cell: Cell, week: number): Refusal | null {
    this.nest = [];
    if (!cell) return null;
    const [p, at] = cell;
    // The first egg had the right sex, so the second one is not needed.
    if (this.born[p]![at] !== undefined) return null;
    const step = this.note.plans[p]!.steps[at] as Breed;
    const mother = this.find(p, step.mother, week);
    const father = this.find(p, step.father, week);
    if (!mother || !father) return this.isUnlucky(p, step) ? 'luck' : 'absent';
    const isUnsure = mother.sex === null || father.sex === null;
    if (isUnsure && mother.dex !== DITTO && father.dex !== DITTO) return 'luck';
    const [a, b] = [mother, father].map((one) => ({ ...one, sex: one.sex ?? 'n' }));
    if (!fits(a!, b!, this.data).ok) return 'no fit';
    if (motherOf(a!, b!) !== a) return 'swapped';
    if (mother.dex !== step.dex) return 'line';
    if (this.live.size >= ROOM) return 'full';

    this.nest = [mother, father];
    const line = this.data.lines.get(mother.dex)!;
    const pair = [mother.id, father.id] as const;
    const other = step.sex === 'f' ? 'm' : 'f';
    const sex = certainSex(line, lastSexOf(this.pairs, ...pair)) ?? (step.sex && other);
    this.pairs = withLastSex(this.pairs, line, pair, sex);
    const id = --this.lastChild;
    this.live.set(id, {
      id,
      dex: line.dex,
      sex,
      nature: step.holder === 0 ? -1 : (step.holder === 1 ? mother : father).nature,
      moves: childMoves(mother, father, this.wanted, this.data),
      hatched: true,
      ready: week + hatchWeeks(line, this.facts.incubator),
    });
    if (step.sex === null || step.sex === sex) this.born[p]![at] = id;
    else this.unlucky.add(step);
    return null;
  }

  /** Whether a parent is missing because an egg had the wrong sex. */
  private isUnlucky(plan: number, { mother, father }: Breed): boolean {
    const { steps } = this.note.plans[plan]!;
    return [mother, father].some((ref) => {
      while ('step' in ref) {
        const step = steps[ref.step]!;
        if (step.t === 'breed')
          return this.unlucky.has(step) && this.born[plan]![ref.step] === undefined;
        ref = step.who;
      }
      return false;
    });
  }

  private train(cell: Cell, week: number): Refusal | null {
    if (!cell) return null;
    const [p, at] = cell;
    const step = this.note.plans[p]!.steps[at]!;
    if (step.t !== 'train') return 'broken';
    const trainee = this.find(p, step.who, week);
    if (!trainee) return 'absent';
    if (trainee.moves.includes(step.move)) return null;
    if (this.nest.includes(trainee)) return 'busy';
    if (!this.data.lines.get(trainee.dex)?.level.has(step.move)) return 'untrainable';
    trainee.moves = learnMove(trainee.moves, step.move, this.wanted);
    return null;
  }
}
