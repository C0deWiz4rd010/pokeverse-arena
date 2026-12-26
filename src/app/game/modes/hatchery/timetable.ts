/**
 * The timetable: which step of which plan is done in which week (docs/hatchery-contract.md, 2.8).
 * One pair and one trainee a week. A proposal again: `check` decides whether it proves anything.
 */
import { certainSex, hatchWeeks } from './inherit';
import type { Breeding, Cell, Facts, Note, Plan, Ref, Step } from './types';

/** Longer than any run. */
const MAX_WEEKS = 16;

type Breed = Extract<Step, { t: 'breed' }>;
type Train = Extract<Step, { t: 'train' }>;
type Row = Note['rows'][number];

/**
 * Give every free cell of `rows` the first step that is ready, looking through the plans in the
 * order of `priority`. Cells that are taken stay as they are, unless their step is done by then.
 */
export function fill(
  plans: readonly Plan[],
  rows: Note['rows'],
  facts: Facts,
  data: Breeding,
  priority: readonly number[] = plans.map((_, p) => p),
): Row[] {
  return new Timetable(plans, facts, data).fill(rows, priority);
}

class Timetable {
  /** Week from which the result of a step can be used; undefined = not done yet. */
  private readonly ready: (number | undefined)[][];
  private readonly wait: ReadonlyMap<string, number>;
  /** Sex of the last egg by pair. */
  private readonly last: Map<string, 'f' | 'm'>;

  constructor(
    private readonly plans: readonly Plan[],
    private readonly facts: Facts,
    private readonly data: Breeding,
  ) {
    this.ready = plans.map(() => []);
    this.wait = new Map(facts.animals.map(({ id, wait }) => [String(id), wait]));
    this.last = new Map(facts.pairs.map(([a, b, sex]) => [pairKey([String(a), String(b)]), sex]));
  }

  fill(old: Note['rows'], priority: readonly number[]): Row[] {
    const rows: Row[] = [];
    let open = this.plans.reduce((sum, { steps }) => sum + steps.length, 0);
    for (let week = 0; week < MAX_WEEKS && open > 0; week++) {
      const row = this.row(old[week] ?? [null, null], week, priority);
      open -= this.breed(row[0], week) + this.train(row[1], week);
      rows.push(row);
    }
    return rows;
  }

  private row([nest, train]: Row, week: number, priority: readonly number[]): Row {
    if (nest && this.isDone(nest)) nest = null;
    if (train && this.isDone(train)) train = null;
    for (const p of priority) {
      for (const [at, step] of this.plans[p]!.steps.entries()) {
        const cell = [p, at] as const;
        if (this.isDone(cell) || !this.isReady(p, step, week)) continue;
        if (step.t === 'breed') {
          if (!nest && !(train && this.isTwice(cell, train))) nest = cell;
        } else if (!train && !(nest && this.isTwice(nest, cell))) train = cell;
      }
    }
    return [nest, train];
  }

  private stepOf([p, at]: NonNullable<Cell>): Step {
    return this.plans[p]!.steps[at]!;
  }

  private isDone([p, at]: NonNullable<Cell>): boolean {
    return this.ready[p]![at] !== undefined;
  }

  private isReady(p: number, step: Step, week: number): boolean {
    const refs = step.t === 'train' ? [step.who] : [step.mother, step.father];
    return refs.every((ref) => {
      const from = 'own' in ref ? this.wait.get(String(ref.own)) : this.ready[p]![ref.step];
      return from !== undefined && from <= week;
    });
  }

  /** A name for the animal of a step. Whoever learns stays the same animal. */
  private nameOf(p: number, ref: Ref): string {
    if ('own' in ref) return String(ref.own);
    const step = this.plans[p]!.steps[ref.step]!;
    return step.t === 'train' ? this.nameOf(p, step.who) : `${p}:${ref.step}`;
  }

  private parentsOf(cell: NonNullable<Cell>): readonly [string, string] {
    const { mother, father } = this.stepOf(cell) as Breed;
    return [this.nameOf(cell[0], mother), this.nameOf(cell[0], father)];
  }

  private traineeOf(cell: NonNullable<Cell>): string {
    return this.nameOf(cell[0], (this.stepOf(cell) as Train).who);
  }

  /** Whether the trainee sits in the nest. */
  private isTwice(nest: NonNullable<Cell>, train: NonNullable<Cell>): boolean {
    return this.parentsOf(nest).includes(this.traineeOf(train));
  }

  /** Lay one egg; the first of a pair has the wrong sex. Returns the number of steps done. */
  private breed(cell: Cell, week: number): number {
    if (!cell) return 0;
    const [p, at] = cell;
    const { dex, sex } = this.stepOf(cell) as Breed;
    const line = this.data.lines.get(dex);
    if (!line) return 0;
    let isRight = true;
    if (!certainSex(line, null)) {
      const key = pairKey(this.parentsOf(cell));
      const last = this.last.get(key);
      const wrong = sex && (sex === 'f' ? 'm' : 'f');
      const laid = last ? (last === 'f' ? 'm' : 'f') : wrong;
      if (laid) this.last.set(key, laid);
      isRight = sex === null || laid === sex;
    }
    if (!isRight) return 0;
    this.ready[p]![at] = week + hatchWeeks(line, this.facts.incubator);
    return 1;
  }

  /** Whatever other plans want this animal to learn now is done with it. */
  private train(cell: Cell, week: number): number {
    if (!cell) return 0;
    const { move } = this.stepOf(cell) as Train;
    const name = this.traineeOf(cell);
    let done = 0;
    this.plans.forEach(({ steps }, p) =>
      steps.forEach((step, at) => {
        if (step.t !== 'train' || step.move !== move || this.isDone([p, at])) return;
        if (!this.isReady(p, step, week) || this.nameOf(p, step.who) !== name) return;
        this.ready[p]![at] = week + 1;
        done++;
      }),
    );
    return done;
  }
}

const pairKey = (names: readonly [string, string]): string => [...names].sort().join('+');
