/** The rules of a run (docs/hatchery-contract.md, section 2). A refused action returns the same state. */
import { DITTO } from './compat';
import { CLIENTS, welcome } from './draw';
import { factsOf, orderState, proven, renew } from './note';
import { actNow, isNow } from './now';
import { BIG, MAX_ORDERS } from './order';
import { PRICE } from './prices';
import { work } from './solver';
import { animalOf, clientsOf, isInNest } from './stable';
import { begin, pickSize } from './start';
import { MAX_REV, fitsData } from './state';
import { drawVisitors } from './visitors';
import { advance, type FirstSex } from './week';
import type { Breeding, HatcheryAction, HatcheryState, Item, Stat } from './types';

type Change = Partial<HatcheryState>;
type Act<T extends HatcheryAction['t']> = Extract<HatcheryAction, { t: T }>;

/** Apply one action of the run with this `seed`. */
export function reduce(
  state: HatcheryState,
  action: HatcheryAction,
  seed: string,
  data: Breeding,
): HatcheryState {
  if (state.phase === 'end') return state;
  // Giving up is always possible, also when a line or move of the save is gone.
  if (action.t !== 'end' && !fitsData(state, data)) return state;
  work.searches = 0;
  const next = act(action.t === 'end' ? state : proven(state, data), action, seed, data);
  return next ? { ...next, rev: Math.min(MAX_REV, state.rev + 1) } : state;
}

/** Null = refused. */
function act(
  state: HatcheryState,
  action: HatcheryAction,
  seed: string,
  data: Breeding,
): HatcheryState | null {
  const { phase } = state;
  if (action.t === 'end') return { ...state, phase: 'end' };
  if (phase === 'pick') return action.t === 'pick' ? pick(state, action.ids, seed, data) : null;
  if (isNow(action)) {
    const next = actNow(state, action, data);
    // A sale brings nobody, a delivery and a purchase may.
    return next && (action.t === 'deliver' || action.t === 'buy')
      ? welcome(next, seed, data)
      : next;
  }
  if (action.t === 'tip') return countTip(state);
  if (phase === 'closing') {
    if (action.t === 'finish') {
      const missed = Math.min(MAX_ORDERS, state.missed + state.orders.length);
      return { ...state, phase: 'end', closed: true, missed };
    }
    return action.t === 'heir' ? changed(state, chooseHeir(state, action.id)) : null;
  }
  switch (action.t) {
    case 'place':
      return changed(state, place(state, action));
    case 'hold':
      return changed(state, hold(state, action));
    case 'train':
      return changed(state, train(state, action, data));
    case 'judge':
      return changed(state, judge(state, action.id));
    case 'upgrade':
      return upgrade(state, action.what, seed, data);
    case 'dismiss':
      return dismiss(state, action.no, seed, data);
    case 'endWeek':
      return endWeek(state, seed, data);
    default:
      return null;
  }
}

/** Only the big order asks how often, so nothing counts after it. It can also wait for the last day. */
const countTip = (state: HatcheryState): HatcheryState | null =>
  state.orders.some(({ kind }) => kind === BIG)
    ? { ...state, tips: Math.min(MAX_REV, state.tips + 1) }
    : null;

const changed = (state: HatcheryState, change: Change | null): HatcheryState | null =>
  change && { ...state, ...change };

function pick(
  state: HatcheryState,
  ids: readonly number[],
  seed: string,
  data: Breeding,
): HatcheryState | null {
  const isWhole =
    ids.length === pickSize(state) &&
    new Set(ids).size === ids.length &&
    ids.every((id) => state.offer.some((animal) => animal.id === id));
  if (!isWhole) return null;
  const run = begin(state, ids, seed, data);
  // A run never opens with an empty slot.
  return clientsOf(run).length < CLIENTS ? null : drawVisitors(run, seed, data);
}

/** Whoever comes from another place changes seats; whoever was learning stops. */
function place(state: HatcheryState, { at, id }: Act<'place'>): Change | null {
  if (at === 2 && !state.owned.third) return null;
  const now = state.places[at];
  if (now === id || (id !== null && !animalOf(state, id))) return null;
  const places = state.places.map((one) => (id !== null && one === id ? now : one));
  places[at] = id;
  return {
    places: places as unknown as HatcheryState['places'],
    train: state.train && state.train[0] === id ? null : state.train,
  };
}

/** One item for an animal: a second one puts the first away. */
function hold(state: HatcheryState, { item, id, stat }: Act<'hold'>): Change | null {
  const { items, owned, bracerStat } = state;
  if (item === 'bracer' && !owned.bracer) return null;
  if (id !== null && !animalOf(state, id)) return null;
  const nextStat: Stat = item === 'bracer' ? (stat ?? bracerStat) : bracerStat;
  if (items[item] === id && nextStat === bracerStat) return null;
  const other: Item = item === 'bracer' ? 'everstone' : 'bracer';
  const free = id !== null && items[other] === id ? null : items[other];
  return {
    items: item === 'bracer' ? { bracer: id, everstone: free } : { everstone: id, bracer: free },
    bracerStat: nextStat,
  };
}

function train(state: HatcheryState, { id, move }: Act<'train'>, data: Breeding): Change | null {
  if (id === null) return state.train && { train: null };
  const animal = animalOf(state, id);
  if (!animal || animal.dex === DITTO || isInNest(state, id)) return null;
  if (!data.lines.get(animal.dex)?.level.has(move)) return null;
  if (animal.moves.some((known) => known.id === move)) return null;
  if (state.train?.[0] === id && state.train[1] === move) return null;
  return { train: [id, move] };
}

function judge(state: HatcheryState, id: number): Change | null {
  const animal = animalOf(state, id);
  if (!animal || animal.judged || state.money < PRICE.judge) return null;
  return {
    stable: state.stable.map((one) => (one === animal ? { ...one, judged: true } : one)),
    money: state.money - PRICE.judge,
  };
}

function upgrade(
  state: HatcheryState,
  what: Act<'upgrade'>['what'],
  seed: string,
  data: Breeding,
): HatcheryState | null {
  if (state.owned[what] || state.money < PRICE[what]) return null;
  const bought: HatcheryState = {
    ...state,
    owned: { ...state.owned, [what]: true },
    money: state.money - PRICE[what],
  };
  if (what !== 'incubator') return bought;
  // Eggs that hatch sooner can make orders certain, and bring somebody who did not come before.
  return welcome({ ...bought, note: renew([state.note], factsOf(bought), data) }, seed, data);
}

/** Only an order that is impossible, and never the big one. */
function dismiss(
  state: HatcheryState,
  no: number,
  seed: string,
  data: Breeding,
): HatcheryState | null {
  const order = clientsOf(state).find((one) => one.no === no);
  if (!order || orderState(state, no, data) !== 'none') return null;
  const orders = state.orders.filter((one) => one !== order);
  return welcome({ ...state, orders }, seed, data);
}

/** One of those who hatched here; the same one again = nobody. Free runs only. */
function chooseHeir(state: HatcheryState, id: number): Change | null {
  const animal = animalOf(state, id);
  if (!animal?.gen || state.weeks === 6) return null;
  return { heir: state.heir === id ? null : id };
}

/** The week ends: eggs, training, new orders and visitors. `sexes` are for the simulation. */
export function endWeek(
  state: HatcheryState,
  seed: string,
  data: Breeding,
  sexes?: readonly FirstSex[],
): HatcheryState {
  const { state: later } = advance(state, seed, data, sexes);
  // Now everybody sees the natures of the newly hatched.
  const open = { ...later, note: renew([later.note], factsOf(later), data) };
  const met = welcome(open, seed, data);
  const came = met.orders.filter((order) => !open.orders.includes(order)).map(({ no }) => no);
  const next: HatcheryState = { ...met, last: { ...met.last!, came } };
  return next.phase === 'week'
    ? drawVisitors(next, seed, data)
    : { ...next, visitors: [], places: [null, null, null], items: NO_ITEMS };
}

const NO_ITEMS = { everstone: null, bracer: null } as const;
