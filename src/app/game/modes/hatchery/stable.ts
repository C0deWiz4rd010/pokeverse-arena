/** Small questions about the stable and what changes when an animal leaves it. */
import { fits } from './compat';
import type { Animal, Breeding, HatcheryState, Order } from './types';
import { BIG } from './order';

/** The oldest number first: the order in which they came does not tell who was bought first. */
export const byNumber = (animals: readonly Animal[]): Animal[] =>
  [...animals].sort((a, b) => a.id - b.id);

export const animalOf = (state: Pick<HatcheryState, 'stable'>, id: number | null): Animal | null =>
  state.stable.find((animal) => animal.id === id) ?? null;

export const isInNest = (state: Pick<HatcheryState, 'places'>, id: number): boolean =>
  state.places.includes(id);

export const isBusy = (state: Pick<HatcheryState, 'places' | 'train'>, id: number): boolean =>
  isInNest(state, id) || state.train?.[0] === id;

/** Animals and eggs. */
export const crowdOf = (state: Pick<HatcheryState, 'stable' | 'eggs'>): number =>
  state.stable.length + state.eggs.length;

/** The orders that make room for a new client when they are done: all but the big one. */
export const clientsOf = ({ orders }: Pick<HatcheryState, 'orders'>): readonly Order[] =>
  orders.filter(({ kind }) => kind !== BIG);

/** Everyone who fits somebody else, as pairs. */
export function pairsIn(animals: readonly Animal[], data: Breeding): (readonly [Animal, Animal])[] {
  return animals.flatMap((a, i) =>
    animals.slice(i + 1).flatMap((b) => (fits(a, b, data).ok ? [[a, b] as const] : [])),
  );
}

type Gone = Pick<HatcheryState, 'stable' | 'places' | 'items' | 'train' | 'pairs' | 'heir'>;

/** The parts of the state that knew the animal. */
export function without(state: HatcheryState, id: number): Gone {
  const other = (one: number | null) => (one === id ? null : one);
  const [a, b, c] = state.places;
  return {
    stable: state.stable.filter((animal) => animal.id !== id),
    places: [other(a), other(b), other(c)],
    items: { everstone: other(state.items.everstone), bracer: other(state.items.bracer) },
    train: state.train?.[0] === id ? null : state.train,
    // Its pairs never lay again, and an unknown number in the save would be damage.
    pairs: state.pairs.filter(([x, y]) => x !== id && y !== id),
    heir: other(state.heir),
  };
}
