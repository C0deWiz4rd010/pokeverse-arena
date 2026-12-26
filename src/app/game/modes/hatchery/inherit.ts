/**
 * What a child gets from its parents (docs/hatchery-contract.md, 2.3 to 2.5). An egg is complete
 * the moment it is laid; what the player does not see yet is only hidden.
 */
import { NATURES } from '../../../core/utils/natures';
import { streamRng } from '../../../core/utils/rng';
import { DITTO, fits, motherOf } from './compat';
import type {
  Animal,
  Breeding,
  Egg,
  EggContext,
  HatcheryState,
  Known,
  Line,
  Order,
  PairMemory,
  Sex,
  Six,
  Stat,
} from './types';

export const MAX_MOVES = 4;
const MAX_VALUE = 31;
/** Values that come from the parents; the others are new. */
const INHERITED_VALUES = 3;
const SHINY_ODDS = 512;
const STATS: readonly Stat[] = [0, 1, 2, 3, 4, 5];

/** The moves of the stable carry their chain length, those of search and checker do not. */
type Move = number | Known;
interface Parent {
  readonly dex: number;
  readonly moves: readonly Move[];
}

const idOf = (move: Move): number => (typeof move === 'number' ? move : move.id);

const lineOf = (dex: number, data: Breeding): Line => {
  const line = data.lines.get(dex);
  if (!line) throw new Error(`hatchery: no data for line ${dex}`);
  return line;
};

/** The moves open orders ask for: they are the last to be crowded out. */
export const wantedMoves = (orders: readonly Order[]): ReadonlySet<number> =>
  new Set(orders.flatMap((order) => order.moves));

/** The sex of the last egg of these two, if they have laid before. */
export const lastSexOf = (pairs: PairMemory, a: number, b: number): 'f' | 'm' | null =>
  pairs.find(([x, y]) => (x === a && y === b) || (x === b && y === a))?.[2] ?? null;

/** The memory after another egg of these two. A sex nobody can know changes nothing. */
export function withLastSex(
  pairs: PairMemory,
  line: Line,
  [a, b]: readonly [a: number, b: number],
  sex: Sex | null,
): PairMemory {
  // Only a line with both sexes has siblings that alternate.
  if (certainSex(line, null) || !sex || sex === 'n') return pairs;
  const others = pairs.filter(([x, y]) => !((x === a && y === b) || (x === b && y === a)));
  return [...others, [a, b, sex]];
}

/** The sex of the next egg, or null when only the draw decides: siblings alternate. */
export function certainSex(line: Line, last: 'f' | 'm' | null): Sex | null {
  if (line.rate < 0) return 'n';
  if (line.rate === 0) return 'm';
  if (line.rate === 8) return 'f';
  return last && (last === 'f' ? 'm' : 'f');
}

/** Weeks until an egg of the line hatches, counting the one in which it is laid. */
export const hatchWeeks = (line: Line, incubator: boolean): number =>
  Math.max(1, line.hatch - (incubator ? 1 : 0));

/** Ids of the moves a child of the two knows: egg moves of its own line that a parent has. */
export function childMoves(
  mother: Parent,
  other: Parent,
  wanted: ReadonlySet<number>,
  data: Breeding,
): number[] {
  const { egg } = lineOf(mother.dex, data);
  // A Ditto knows none; `mother` never is one.
  const known = [...mother.moves, ...(other.dex === DITTO ? [] : other.moves)].map(idOf);
  const moves = [...new Set(known)].filter((id) => egg.has(id));
  if (moves.length <= MAX_MOVES) return moves;
  return [...moves.filter((id) => wanted.has(id)), ...moves.filter((id) => !wanted.has(id))].slice(
    0,
    MAX_MOVES,
  );
}

/** The moves after training; a full list loses the first one that nobody wants. */
export function learnMove<M extends Move>(
  moves: readonly M[],
  move: M,
  wanted: ReadonlySet<number>,
): readonly M[] {
  if (moves.some((own) => idOf(own) === idOf(move))) return moves;
  if (moves.length < MAX_MOVES) return [...moves, move];
  const lost = Math.max(
    0,
    moves.findIndex((own) => !wanted.has(idOf(own))),
  );
  return [...moves.filter((_, i) => i !== lost), move];
}

/** The chain of a move grows by one with every step into another line. The longer one counts. */
function chainOf(move: number, child: number, parents: readonly Animal[]): number {
  return Math.max(
    ...parents.flatMap(({ dex, moves }) =>
      moves.filter(({ id }) => id === move).map(({ links }) => links + (dex === child ? 0 : 1)),
    ),
  );
}

/**
 * The egg of a fitting pair. Every value is drawn, always in this order, also when an item or the
 * last egg decides: so an item never changes what else is in the egg.
 */
export function layEgg(mother: Animal, other: Animal, ctx: EggContext): Egg {
  const { data, everstone, bracer } = ctx;
  const line = lineOf(mother.dex, data);
  const parents = [mother, other];
  const rng = streamRng(ctx.seed, 'egg', ctx.eggNo);

  const drawnSex = rng.int(0, 7) < line.rate ? 'f' : 'm';
  const drawnNature = rng.int(0, NATURES.length - 1);
  const fresh = STATS.map(() => rng.int(0, MAX_VALUE));
  const drawnOrder = rng.shuffle(STATS);
  const drawnParents = Array.from({ length: INHERITED_VALUES }, () => rng.int(0, 1));
  const shiny = rng.int(1, SHINY_ODDS) === 1;

  const steady = parents.find(({ id }) => id === everstone);
  const strong = bracer && parents.find(({ id }) => id === bracer[0]);
  const order = strong
    ? [bracer[1], ...drawnOrder.filter((stat) => stat !== bracer[1])]
    : drawnOrder;
  const ivs = [...fresh];
  drawnParents.forEach((parent, i) => {
    const stat = order[i]!;
    ivs[stat] = (strong && i === 0 ? strong : parents[parent]!).ivs[stat];
  });

  return {
    id: ctx.id,
    dex: line.dex,
    sex: certainSex(line, ctx.last) ?? drawnSex,
    nature: steady?.nature ?? drawnNature,
    ivs: ivs as unknown as Six,
    moves: childMoves(mother, other, ctx.wanted, data).map((id) => ({
      id,
      links: chainOf(id, line.dex, parents),
    })),
    gen: Math.max(mother.gen, other.gen) + 1,
    judged: false,
    shiny,
    from: [mother.dex, other.dex],
    left: hatchWeeks(line, ctx.incubator),
    sure: steady !== undefined,
  };
}

export interface EggPreview {
  readonly dex: number;
  /** null = both are possible. */
  readonly sex: Sex | null;
  /** Ids. */
  readonly moves: readonly number[];
  /** Only with the Everstone. */
  readonly nature: number | null;
  readonly weeks: number;
}

/** What is certain about the next egg of these two; null when they do not fit. */
export function eggPreview(
  a: Animal | null,
  b: Animal | null,
  state: Pick<HatcheryState, 'pairs' | 'items' | 'owned' | 'orders'>,
  data: Breeding,
): EggPreview | null {
  if (!a || !b || !fits(a, b, data).ok) return null;
  const mother = motherOf(a, b);
  const other = mother === a ? b : a;
  const line = lineOf(mother.dex, data);
  const steady = [a, b].find(({ id }) => id === state.items.everstone);
  return {
    dex: line.dex,
    sex: certainSex(line, lastSexOf(state.pairs, a.id, b.id)),
    moves: childMoves(mother, other, wantedMoves(state.orders), data),
    nature: steady?.nature ?? null,
    weeks: hatchWeeks(line, state.owned.incubator),
  };
}
