/** What an order asks for and what it pays (docs/hatchery-contract.md, 2.7). */
import type { Animal, Egg, Fact, Order } from './types';

/** The kind of the big order: it is there from the start and needs the nature too. */
export const BIG = 3;

/** Numbers of orders end here, and so does counting the missed ones. A run needs fewer than 100. */
export const MAX_ORDERS = 999;

const BASE = 100;
const PER_MOVE = 50;
const NATURE = 40;
/** A value pays only above this one. */
const GOOD_VALUE = 20;
const PER_VALUE = 5;

/**
 * An animal or egg as search, checker and orders see it. `hidden` = its nature must not decide
 * anything yet, although the save has it.
 */
export function factOf(one: Animal | Egg, hidden = false): Fact {
  const isKnown = 'sure' in one ? one.sure : !hidden;
  return {
    id: one.id,
    dex: one.dex,
    sex: one.sex,
    nature: isKnown ? one.nature : -1,
    moves: one.moves.map(({ id }) => id),
    hatched: one.gen > 0,
    wait: 'left' in one ? one.left : 0,
  };
}

/** Whether it fulfils the order. A nature nobody knows yet (-1) is never the wanted one. */
export const meets = (
  one: Pick<Fact, 'dex' | 'nature' | 'moves' | 'hatched'>,
  order: Pick<Order, 'kind' | 'dex' | 'moves' | 'nature'>,
): boolean =>
  one.hatched &&
  one.dex === order.dex &&
  order.moves.every((move) => one.moves.includes(move)) &&
  (order.kind !== BIG || one.nature === order.nature);

/** Points for the order, and the same number of Taler. */
export function orderPoints(
  animal: Pick<Animal, 'nature' | 'ivs'>,
  { kind, moves, nature, stat }: Pick<Order, 'kind' | 'moves' | 'nature' | 'stat'>,
): number {
  const points =
    BASE +
    PER_MOVE * moves.length +
    (animal.nature === nature ? NATURE : 0) +
    PER_VALUE * Math.max(0, animal.ivs[stat] - GOOD_VALUE);
  return kind === BIG ? points * 2 : points;
}
