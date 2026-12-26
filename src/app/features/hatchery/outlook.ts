/**
 * What the end of this week will really bring, worked out by the rules themselves, so that no
 * sentence of the page promises an egg, a birth or a nature that cannot come.
 */
import { ROOM } from '../../game/modes/hatchery/check';
import {
  eggPreview,
  learnMove,
  wantedMoves,
  type EggPreview,
} from '../../game/modes/hatchery/inherit';
import { animalOf, crowdOf } from '../../game/modes/hatchery/stable';
import type { Animal, Breeding, HatcheryState } from '../../game/modes/hatchery/types';

/** Two places beside each other. */
export interface Couple {
  readonly a: Animal | null;
  readonly b: Animal | null;
  /** Null when they do not fit, or somebody is missing. */
  readonly egg: EggPreview | null;
  /** Why the pair is no use this week, although it fits. */
  readonly but: 'full' | 'late' | null;
}

type Time = Pick<HatcheryState, 'week' | 'weeks'>;

/** Whether an egg with so many weeks left (this one counts) hatches only after the closing day. */
export const isLate = ({ week, weeks }: Time, left: number): boolean => week + left > weeks + 1;

/** Places 1 + 2, and with the third place 2 + 3: in the order in which they lay. */
export function couplesOf(state: HatcheryState, data: Breeding): readonly Couple[] {
  let room = ROOM - crowdOf(state);
  return (state.owned.third ? [0, 1] : [0]).map((at) => {
    const [a, b] = [animalOf(state, state.places[at]!), animalOf(state, state.places[at + 1]!)];
    const egg = eggPreview(a, b, state, data);
    const isFull = !!egg && room-- <= 0;
    return { a, b, egg, but: isFull ? 'full' : egg && isLate(state, egg.weeks) ? 'late' : null };
  });
}

/** Lines of the eggs that hatch when this week ends, and how many others will be laid in time. */
export function comingOf(
  state: HatcheryState,
  data: Breeding,
): { readonly born: readonly number[]; readonly laid: number } {
  const eggs = couplesOf(state, data).flatMap(({ egg, but }) => (egg && !but ? [egg] : []));
  // An egg of one week hatches in the week in which it is laid.
  const quick = eggs.filter(({ weeks }) => weeks <= 1);
  const old = state.eggs.filter(({ left }) => left <= 1);
  return { born: [...old, ...quick].map(({ dex }) => dex), laid: eggs.length - quick.length };
}

/** Whether an item it holds does anything: only as one half of a pair that fits. */
export const isParent = (state: HatcheryState, id: number, data: Breeding): boolean =>
  couplesOf(state, data).some(({ a, b, egg }) => !!egg && (a?.id === id || b?.id === id));

/** The move that it forgets when it learns this one. The rules decide which; null = there is room. */
export function forgottenFor(
  { orders }: Pick<HatcheryState, 'orders'>,
  { moves }: Pick<Animal, 'moves'>,
  move: number,
): number | null {
  const next = learnMove(moves, { id: move, links: 1 }, wantedMoves(orders));
  return moves.find((own) => !next.includes(own))?.id ?? null;
}
