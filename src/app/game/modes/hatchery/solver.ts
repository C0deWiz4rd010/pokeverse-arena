/**
 * The search for a way to breed something (docs/hatchery-contract.md, 2.8). It does not look at
 * single animals but at what matters about them: line, sex, which wanted moves they know, and
 * whether they have the wanted nature. The cheapest way to each such fact comes from the cheapest
 * ways to its parents, so the smallest is always settled first (Dijkstra).
 *
 * A way that it finds is only a proposal: `check` decides.
 */
import { DITTO } from './compat';
import { certainSex, hatchWeeks, lastSexOf } from './inherit';
import type { Breeding, Fact, Facts, Line, Ref, Sex, Step } from './types';

export interface Want {
  /** Ids, at most a few. */
  readonly moves: readonly number[];
  readonly nature: number | null;
}

/** How a line can bear the wanted child. */
export interface Way {
  /** Weeks when nothing else is done meanwhile. */
  readonly weeks: number;
  /** The last step is the child. */
  readonly steps: readonly Step[];
}

/** Counts the work, because time says little on a shared computer. A new week starts at 0. */
export const work = {
  searches: 0,
  /** Settled facts of all searches, and of the largest one. */
  facts: 0,
  mostFacts: 0,
};

type From =
  | { readonly t: 'own'; readonly id: number }
  | { readonly t: 'train'; readonly who: Node; readonly move: number }
  | {
      readonly t: 'breed';
      readonly mother: Node;
      readonly father: Node;
      readonly sex: 'f' | 'm' | null;
    };

interface Node {
  readonly key: number;
  readonly dex: number;
  /** null = Ditto. */
  readonly line: Line | null;
  readonly sex: Sex;
  /** Bit i = it knows the wanted move i. */
  readonly moves: number;
  readonly isNature: boolean;
  readonly weeks: number;
  readonly from: From;
}

const SEXES: readonly Sex[] = ['f', 'm', 'n'];

/** The cheapest way for every line that can bear the wanted child within `limit` weeks. */
export function cheapest(
  facts: Facts,
  want: Want,
  limit: number,
  data: Breeding,
  luck = false,
): ReadonlyMap<number, Way> {
  work.searches++;
  const search = new Search(facts, want, limit, data, luck);
  const ways = new Map<number, Way>();
  for (const [dex, child] of search.run()) {
    ways.set(dex, { weeks: child.weeks, steps: stepsTo(child) });
  }
  work.facts += search.settled.length;
  work.mostFacts = Math.max(work.mostFacts, search.settled.length);
  return ways;
}

class Search {
  readonly settled: Node[] = [];
  /** The best known way to a fact. */
  private readonly best = new Map<number, Node>();
  /** Open facts by their weeks, which are small whole numbers. */
  private readonly open: Node[][];
  private readonly children = new Map<number, Node>();
  private readonly all: number;
  /** The wanted moves that a line can inherit; asked for with every pair. */
  private readonly egg = new Map<Line, number>();

  constructor(
    private readonly facts: Facts,
    private readonly want: Want,
    private readonly limit: number,
    private readonly data: Breeding,
    /** Every sex and nature comes as wished: the least that any way can take. */
    private readonly luck: boolean,
  ) {
    this.open = Array.from({ length: Math.max(0, limit) + 1 }, () => []);
    this.all = (1 << want.moves.length) - 1;
  }

  run(): ReadonlyMap<number, Node> {
    const own = new Map(this.facts.animals.map((animal) => [animal.id, this.nodeOf(animal)]));
    for (const node of own.values()) this.offer(node);
    this.expectSiblings(own);
    for (const bucket of this.open) {
      for (const node of bucket) {
        if (this.best.get(node.key) !== node) continue;
        this.train(node);
        for (const other of this.settled) {
          // Those after it take even longer, and an egg needs a week.
          if (this.waitFor(node, other) >= this.limit) break;
          this.pair(node, other);
        }
        this.settled.push(node);
      }
    }
    return this.children;
  }

  private nodeOf({ id, dex, sex, moves, nature, wait }: Fact): Node {
    const isNature =
      this.want.nature !== null && (nature === this.want.nature || (this.luck && nature < 0));
    const line = this.data.lines.get(dex) ?? null;
    const known = this.bitsOf((move) => moves.includes(move));
    return this.node(dex, line, sex, known, isNature, wait, { t: 'own', id });
  }

  private bitsOf(knows: (move: number) => boolean): number {
    return this.want.moves.reduce((bits, move, i) => (knows(move) ? bits | (1 << i) : bits), 0);
  }

  private eggOf(line: Line): number {
    let bits = this.egg.get(line);
    if (bits === undefined) this.egg.set(line, (bits = this.bitsOf((move) => line.egg.has(move))));
    return bits;
  }

  private node(
    dex: number,
    line: Line | null,
    sex: Sex,
    moves: number,
    isNature: boolean,
    weeks: number,
    from: From,
  ): Node {
    const key = ((dex * 3 + SEXES.indexOf(sex)) * 2 + Number(isNature)) * (this.all + 1) + moves;
    return { key, dex, line, sex, moves, isNature, weeks, from };
  }

  private offer(node: Node): void {
    if (node.weeks > this.limit) return;
    const old = this.best.get(node.key);
    if (old && old.weeks <= node.weeks) return;
    this.best.set(node.key, node);
    this.open[node.weeks]!.push(node);
  }

  /** A pair that has laid before: the sex of its next egg is certain, so one egg is enough. */
  private expectSiblings(own: ReadonlyMap<number, Node>): void {
    for (const [a, b] of this.facts.pairs) {
      const [one, two] = [own.get(a), own.get(b)];
      if (!one || !two) continue;
      const mother = motherOf(one, two);
      const last = lastSexOf(this.facts.pairs, a, b);
      const sex = mother?.line && certainSex(mother.line, last);
      if (!mother || !sex || sex === 'n') continue;
      const father = mother === one ? two : one;
      this.offer(this.childOf(mother, father, sex, this.weeksOf(mother, father, mother.line)));
    }
  }

  private train(node: Node): void {
    const { dex, line, sex, moves, isNature, weeks } = node;
    this.want.moves.forEach((move, i) => {
      if (moves & (1 << i) || !line?.level.has(move)) return;
      const from: From = { t: 'train', who: node, move };
      this.offer(this.node(dex, line, sex, moves | (1 << i), isNature, weeks + 1, from));
    });
  }

  /** This runs a few thousand times in a search, so it only makes a node that may be needed. */
  private pair(a: Node, b: Node): void {
    const mother = motherOf(a, b);
    if (!mother) return;
    const father = mother === a ? b : a;
    const line = mother.line!;
    const weeks = this.weeksOf(mother, father, line);
    if (weeks > this.limit) return;
    // Whoever is ordered may have any sex.
    const old = this.children.get(line.dex);
    if (!old || weeks < old.weeks) {
      const child = this.childOf(mother, father, null, weeks);
      if (child.moves === this.all && (this.want.nature === null || child.isNature))
        this.children.set(line.dex, child);
    }
    const sex = certainSex(line, null);
    if (sex) return this.offer(this.childOf(mother, father, sex === 'n' ? null : sex, weeks));
    // The first egg may be the wrong one, the second is right for sure.
    const both = weeks + (this.luck ? 0 : 1);
    if (both > this.limit) return;
    this.offer(this.childOf(mother, father, 'f', both));
    this.offer(this.childOf(mother, father, 'm', both));
  }

  /** Weeks until both are there. */
  private waitFor(a: Node, b: Node): number {
    return this.luck ? Math.max(a.weeks, b.weeks) : a.weeks + b.weeks;
  }

  /** Weeks until the first child of the two can do something. */
  private weeksOf(mother: Node, father: Node, line: Line): number {
    return this.waitFor(mother, father) + hatchWeeks(line, this.facts.incubator);
  }

  private childOf(mother: Node, father: Node, sex: 'f' | 'm' | null, weeks: number): Node {
    const line = mother.line!;
    const known = this.eggOf(line) & (mother.moves | father.moves);
    const isNature = this.want.nature !== null && (this.luck || mother.isNature || father.isNature);
    const from: From = { t: 'breed', mother, father, sex };
    return this.node(line.dex, line, sex ?? 'n', known, isNature, weeks, from);
  }
}

/** `fits` and `motherOf` in one, without words: this runs a few thousand times in a search. */
function motherOf(a: Node, b: Node): Node | null {
  if (a.dex === DITTO || b.dex === DITTO) {
    const mother = a.dex === DITTO ? b : a;
    return mother.line ? mother : null;
  }
  if (!a.line || !b.line || a.sex === b.sex || a.sex === 'n' || b.sex === 'n') return null;
  return a.line.mask & b.line.mask ? (a.sex === 'f' ? a : b) : null;
}

/** The way to a child as the steps of a plan. What is needed twice is one step. */
function stepsTo(child: Node): Step[] {
  const steps: Step[] = [];
  const done = new Map<Node, Ref>();
  const refOf = (node: Node): Ref => {
    const { from } = node;
    if (from.t === 'own') return { own: from.id };
    let ref = done.get(node);
    if (ref) return ref;
    // First the parents, so that they stand before their child.
    const step: Step =
      from.t === 'train'
        ? { t: 'train', who: refOf(from.who), move: from.move }
        : {
            t: 'breed',
            mother: refOf(from.mother),
            father: refOf(from.father),
            dex: node.dex,
            sex: from.sex,
            holder: from.mother.isNature ? 1 : from.father.isNature ? 2 : 0,
          };
    ref = { step: steps.push(step) - 1 };
    done.set(node, ref);
    return ref;
  };
  refOf(child);
  return steps;
}
