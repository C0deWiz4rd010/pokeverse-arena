/**
 * The actions that take effect at once and can break a promise: deliver, sell, forget, buy
 * (docs/hatchery-contract.md, 2.13). `reduce` runs them, and the question before them tries them
 * out, so both see the same result.
 */
import { DITTO } from './compat';
import { ROOM } from './check';
import { certainOf, factsOf, renew } from './note';
import { factOf, meets, orderPoints } from './order';
import { MAX_MONEY, MAX_POINTS, PRICE, SELL_PRICE } from './prices';
import { animalOf, crowdOf, isBusy, pairsIn, without } from './stable';
import type { Animal, Breeding, HatcheryAction, HatcheryState } from './types';

export type NowAction = Extract<HatcheryAction, { t: 'deliver' | 'sell' | 'forget' | 'buy' }>;

export const isNow = (action: HatcheryAction): action is NowAction =>
  action.t === 'deliver' || action.t === 'sell' || action.t === 'forget' || action.t === 'buy';

/** The state after the action, before anybody new comes. Null = not allowed. */
export function actNow(
  state: HatcheryState,
  action: NowAction,
  data: Breeding,
): HatcheryState | null {
  const change = changeOf(state, action, data);
  if (!change) return null;
  const next = { ...state, ...change };
  return { ...next, note: renew([next.note], factsOf(next), data) };
}

function changeOf(
  state: HatcheryState,
  action: NowAction,
  data: Breeding,
): Partial<HatcheryState> | null {
  // On the closing day only deliveries are left.
  if (state.phase !== 'week' && !(state.phase === 'closing' && action.t === 'deliver')) return null;
  switch (action.t) {
    case 'deliver':
      return deliver(state, action.no, action.id);
    case 'sell':
      return canSell(state, action.id, data) ? sell(state, action.id) : null;
    case 'forget':
      return forget(state, action.id, action.move);
    case 'buy': {
      const visitor = state.visitors[action.i];
      return visitor && canBuy(state, visitor) ? buy(state, visitor) : null;
    }
  }
}

const earn = ({ money }: HatcheryState, more: number): number => Math.min(MAX_MONEY, money + more);

function deliver(state: HatcheryState, no: number, id: number): Partial<HatcheryState> | null {
  const order = state.orders.find((one) => one.no === no);
  const animal = animalOf(state, id);
  if (!order || !animal || !meets(factOf(animal), order)) return null;
  const points = orderPoints(animal, order);
  return {
    ...without(state, id),
    orders: state.orders.filter((one) => one !== order),
    points: Math.min(MAX_POINTS, state.points + points),
    money: earn(state, points),
    // The judge looks at it for free.
    delivered: [...state.delivered, { order, animal: { ...animal, judged: true }, points }],
  };
}

/** Never one with a job, and never the last pair that fits. */
export function canSell(state: HatcheryState, id: number, data: Breeding): boolean {
  if (!animalOf(state, id) || isBusy(state, id)) return false;
  const pairs = pairsIn(state.stable, data);
  return !pairs.length || pairs.some(([a, b]) => a.id !== id && b.id !== id);
}

const sell = (state: HatcheryState, id: number): Partial<HatcheryState> => ({
  ...without(state, id),
  money: earn(state, SELL_PRICE),
});

function forget(state: HatcheryState, id: number, move: number): Partial<HatcheryState> | null {
  const animal = animalOf(state, id);
  if (!animal?.moves.some((known) => known.id === move)) return null;
  const moves = animal.moves.filter((known) => known.id !== move);
  return { stable: state.stable.map((one) => (one === animal ? { ...animal, moves } : one)) };
}

export const visitorPrice = ({ dex }: Animal): number =>
  dex === DITTO ? PRICE.ditto : PRICE.visitor;

const canBuy = (state: HatcheryState, visitor: Animal): boolean =>
  state.money >= visitorPrice(visitor) && crowdOf(state) < ROOM;

const buy = (state: HatcheryState, visitor: Animal): Partial<HatcheryState> => ({
  stable: [...state.stable, visitor],
  visitors: state.visitors.map((one) => (one === visitor ? null : one)),
  money: state.money - visitorPrice(visitor),
});

/** Orders that were certain and are not any more, except those that are done. */
export function lostBetween(before: HatcheryState, after: HatcheryState): number[] {
  const certain = certainOf(after);
  return [...certainOf(before)].filter(
    (no) => !certain.has(no) && after.orders.some((order) => order.no === no),
  );
}
