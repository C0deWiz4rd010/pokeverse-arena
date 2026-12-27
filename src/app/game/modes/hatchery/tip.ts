/**
 * The tip (docs/hatchery-contract.md, 2.14): what the note says for this week, one thing at a time.
 * Whoever always follows it fulfils every order. A second press does what it says.
 */
import { factOf, meets, orderPoints } from './order';
import { actNow, lostBetween } from './now';
import { animalOf, clientsOf, isInNest } from './stable';
import { breaks } from './week';
import type { Breeding, HatcheryAction, HatcheryState, Order } from './types';

export type Tip =
  | { readonly t: 'deliver'; readonly no: number; readonly id: number }
  | {
      readonly t: 'pair';
      readonly mother: number;
      readonly father: number;
      /** Line of the child. */
      readonly dex: number;
      /** The move it brings into the family; null when the child itself is ordered or bred only for the nature. */
      readonly move: number | null;
      /** Who should hold the Everstone for it; null = it does not matter. */
      readonly holder: number | null;
    }
  | { readonly t: 'train'; readonly id: number; readonly move: number }
  /** Whoever is at these places would break a promise. */
  | { readonly t: 'clear'; readonly places: readonly (0 | 1 | 2)[] }
  /** All that the note wants this week is done: end the week. */
  | { readonly t: 'ready' }
  /** Every order can wait. */
  | { readonly t: 'idle' }
  /** No order is certain. */
  | { readonly t: 'free' };

export function tipOf(state: HatcheryState, data: Breeding): Tip {
  const parcel = readyOrder(state, data);
  if (parcel) return parcel;
  const { note, places, items, train } = state;
  if (state.phase !== 'week') return { t: 'ready' };
  if (!note) return { t: 'free' };
  const [nest, lesson] = note.rows[0] ?? [null, null];

  const pair = nest && pairOf(state, nest[0], nest[1], data);
  if (pair) {
    const isPlaced =
      (places[0] === pair.mother && places[1] === pair.father) ||
      (places[0] === pair.father && places[1] === pair.mother);
    if (!isPlaced || (pair.holder !== null && items.everstone !== pair.holder)) return pair;
  }
  const step = lesson && note.plans[lesson[0]]?.steps[lesson[1]];
  if (step?.t === 'train' && 'own' in step.who) {
    const isSet = train?.[0] === step.who.own && train[1] === step.move;
    if (!isSet) return { t: 'train', id: step.who.own, move: step.move };
  }
  if (breaks(state, { t: 'endWeek' }, data).length) {
    const own = pair ? ([2] as const) : ([0, 1, 2] as const);
    const taken = own.filter((at) => places[at] !== null);
    // Nobody can be taken out of an empty nest; the page asks before such a week ends.
    if (taken.length) return { t: 'clear', places: taken };
  }
  return { t: pair || step ? 'ready' : 'idle' };
}

/** The first order that can be delivered without losing another; the best animal for it. */
function readyOrder(state: HatcheryState, data: Breeding): Tip | null {
  const big = state.orders.filter((order) => !clientsOf(state).includes(order));
  const clients = [...clientsOf(state)].sort((a, b) => a.due - b.due);
  for (const order of [...big, ...clients]) {
    const fitting = state.stable
      .filter((animal) => meets(factOf(animal), order))
      .sort((a, b) => orderPoints(b, order) - orderPoints(a, order));
    for (const { id } of fitting) {
      const next = actNow(state, { t: 'deliver', no: order.no, id }, data);
      if (next && !lostBetween(state, next).length) return { t: 'deliver', no: order.no, id };
    }
  }
  return null;
}

function pairOf(
  state: HatcheryState,
  p: number,
  at: number,
  data: Breeding,
): Extract<Tip, { t: 'pair' }> | null {
  const plan = state.note?.plans[p];
  const step = plan?.steps[at];
  const order = state.orders.find(({ no }) => no === plan?.no);
  if (!order || step?.t !== 'breed' || !('own' in step.mother) || !('own' in step.father))
    return null;
  const [mother, father] = [step.mother.own, step.father.own];
  const isLast = at === plan!.steps.length - 1;
  // The client also likes a nature that nobody has to have.
  const liked = [mother, father].find((id) => animalOf(state, id)?.nature === order.nature);
  return {
    t: 'pair',
    mother,
    father,
    dex: step.dex,
    move: isLast ? null : carried(state, order, mother, father, step.dex, data),
    holder: step.holder ? [mother, father][step.holder - 1]! : (liked ?? null),
  };
}

/** The wanted move that is new for the line, or at least one that the child will have. */
function carried(
  state: HatcheryState,
  { moves }: Order,
  mother: number,
  father: number,
  dex: number,
  data: Breeding,
): number | null {
  const knows = (id: number, move: number) =>
    animalOf(state, id)?.moves.some((known) => known.id === move) ?? false;
  const inherited = moves.filter(
    (move) => data.lines.get(dex)?.egg.has(move) && (knows(mother, move) || knows(father, move)),
  );
  return inherited.find((move) => !knows(mother, move)) ?? inherited[0] ?? null;
}

/** The presses that do what the tip says. */
export function actionsOf(state: HatcheryState, tip: Tip): readonly HatcheryAction[] {
  const { places, items } = state;
  switch (tip.t) {
    case 'deliver':
      return [{ t: 'deliver', no: tip.no, id: tip.id }];
    case 'pair': {
      const isPlaced = [tip.mother, tip.father].every((id) => places.slice(0, 2).includes(id));
      const actions: HatcheryAction[] = [];
      if (!isPlaced && places[0] !== tip.mother)
        actions.push({ t: 'place', at: 0, id: tip.mother });
      if (!isPlaced && (places[1] !== tip.father || places[0] === tip.father))
        actions.push({ t: 'place', at: 1, id: tip.father });
      if (tip.holder !== null && items.everstone !== tip.holder)
        actions.push({ t: 'hold', item: 'everstone', id: tip.holder });
      return actions;
    }
    case 'train': {
      const at = places.indexOf(tip.id) as -1 | 0 | 1 | 2;
      const lesson = { t: 'train', id: tip.id, move: tip.move } as const;
      return isInNest(state, tip.id) && at >= 0
        ? [{ t: 'place', at: at as 0 | 1 | 2, id: null }, lesson]
        : [lesson];
    }
    case 'clear':
      return tip.places.map((at) => ({ t: 'place', at, id: null }));
    case 'ready':
      return [{ t: state.phase === 'closing' ? 'finish' : 'endWeek' }];
    case 'idle':
    case 'free':
      return [];
  }
}
