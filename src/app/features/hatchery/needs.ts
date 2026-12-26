/**
 * What an open order still needs, one line for each thing, so that a child sees at any moment what
 * is there already and what is missing. It looks at the stable only: the tip knows the way.
 */
import { DITTO } from '../../game/modes/hatchery/compat';
import { BIG, factOf, meets, orderPoints } from '../../game/modes/hatchery/order';
import type { Animal, Breeding, Egg, HatcheryState, Order } from '../../game/modes/hatchery/types';

export interface Need {
  /** Who can be the mother, a wanted move, or the nature that the big order insists on. */
  readonly t: 'line' | 'move' | 'nature';
  /** PokéAPI id; 0 for the other two. */
  readonly move: number;
  /** Somebody has it · somebody in an egg has it · somebody can learn it · nobody. */
  readonly state: 'here' | 'egg' | 'learn' | 'missing';
  readonly who: Animal | null;
}

const knows = ({ moves }: Animal, move: number): boolean => moves.some(({ id }) => id === move);

/**
 * Whose child would be of this line: its females. With a Ditto also the others of it, but a Ditto
 * passes on no moves, so such a parent has to know all that is wanted itself.
 */
function mother(state: HatcheryState, { dex, moves }: Order): Need {
  const hasDitto = state.stable.some((one) => one.dex === DITTO);
  const canBe = (one: Animal) =>
    one.dex === dex && (one.sex === 'f' || (hasDitto && moves.every((move) => knows(one, move))));
  // Females first: they need nobody special.
  const find = (all: readonly Animal[]) =>
    all.find((one) => canBe(one) && one.sex === 'f') ?? all.find(canBe);
  const here = find(state.stable);
  const egg = here ? undefined : find(state.eggs);
  return {
    t: 'line',
    move: 0,
    state: here ? 'here' : egg ? 'egg' : 'missing',
    who: here ?? egg ?? null,
  };
}

function wanted(state: HatcheryState, { dex }: Order, move: number, data: Breeding): Need {
  // The line itself first: from there the move needs one child only.
  const own = [...state.stable].sort((a, b) => Number(b.dex === dex) - Number(a.dex === dex));
  const here = own.find((one) => knows(one, move));
  if (here) return { t: 'move', move, state: 'here', who: here };
  const egg = state.eggs.find((one) => knows(one, move));
  if (egg) return { t: 'move', move, state: 'egg', who: egg };
  const pupil = own.find((one) => data.lines.get(one.dex)?.level.has(move));
  return { t: 'move', move, state: pupil ? 'learn' : 'missing', who: pupil ?? null };
}

export function needsOf(state: HatcheryState, order: Order, data: Breeding): readonly Need[] {
  const needs = [
    mother(state, order),
    ...order.moves.map((move) => wanted(state, order, move, data)),
  ];
  if (order.kind !== BIG) return needs;
  const who = state.stable.find(({ nature }) => nature === order.nature) ?? null;
  return [...needs, { t: 'nature', move: 0, state: who ? 'here' : 'missing', who }];
}

/** Who can be handed over for the order now, the one that pays the most first. */
export const readyFor = (
  { stable }: Pick<HatcheryState, 'stable'>,
  order: Order,
): readonly { readonly animal: Animal; readonly points: number }[] =>
  stable
    .filter((animal) => meets(factOf(animal), order))
    .map((animal) => ({ animal, points: orderPoints(animal, order) }))
    .sort((a, b) => b.points - a.points);

/**
 * The next egg that will be right for the order, and in time. A nature nobody knows yet does not
 * count.
 */
export const eggFor = (
  { eggs, week }: Pick<HatcheryState, 'eggs' | 'week'>,
  order: Order,
): Egg | null =>
  eggs
    .filter((egg) => meets(factOf(egg), order) && week + egg.left <= order.due)
    .reduce<Egg | null>((first, egg) => (first && first.left <= egg.left ? first : egg), null);

/** Orders that nobody in the stable or in an egg is right for yet: only for them a child is news. */
export const uncovered = (
  state: Pick<HatcheryState, 'orders' | 'stable' | 'eggs' | 'week'>,
): Pick<HatcheryState, 'orders' | 'week'> => ({
  week: state.week,
  orders: state.orders.filter((order) => !readyFor(state, order).length && !eggFor(state, order)),
});

/** The open order that a child who hatches after so many weeks would be right for, and in time. */
export const orderFor = (
  { orders, week }: Pick<HatcheryState, 'orders' | 'week'>,
  child: {
    readonly dex: number;
    readonly moves: readonly number[];
    /** Null = nobody knows it yet. */
    readonly nature: number | null;
    readonly weeks: number;
  },
): Order | null =>
  orders.find(
    (order) =>
      week + child.weeks <= order.due &&
      meets({ ...child, nature: child.nature ?? -1, hatched: true }, order),
  ) ?? null;

/** Whether an animal can do anything for the order: as a parent of the line, or for one of its moves. */
export const helps = (animal: Animal, { dex, moves }: Order, data: Breeding): boolean =>
  animal.dex === dex ||
  moves.some((move) => knows(animal, move) || data.lines.get(animal.dex)?.level.has(move));

const LOW = [0, 0, 0, 0, 0, 0] as const;
const HIGH = [31, 31, 31, 31, 31, 31] as const;

/** The fewest and the most points that an order can bring. */
export const worthOf = (order: Order): readonly [least: number, most: number] => [
  // The big order insists on its nature, so that part is always paid.
  orderPoints({ nature: order.kind === BIG ? order.nature : -1, ivs: LOW }, order),
  orderPoints({ nature: order.nature, ivs: HIGH }, order),
];
