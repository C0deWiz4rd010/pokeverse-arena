/**
 * The two animals for sale each week (docs/hatchery-contract.md, 2.11). The first one comes with a
 * purpose, so that buying helps; the card says which one, as long as it is true.
 */
import { NATURES } from '../../../core/utils/natures';
import { streamRng, type SeededRng } from '../../../core/utils/rng';
import { DITTO, fits, motherOf } from './compat';
import { CLIENTS, drawAnimal, isTired, nextOrder, poolOf } from './draw';
import { factsOf, renew } from './note';
import { lostBetween } from './now';
import { work } from './solver';
import { clientsOf } from './stable';
import type { Animal, Breeding, HatcheryState, Line } from './types';

/** Draws until one has a purpose. */
const TRIES = 6;
/** One in so many visitors at the second place is a Ditto. */
const DITTO_ODDS = 6;

export type VisitorReason =
  /** With it in the stable a client would come. */
  | { readonly why: 'client' }
  /** It knows a new move, and the line `dex` could inherit it. */
  | { readonly why: 'move'; readonly move: number; readonly dex: number };

/** Whether a client would come if it were bought, and no promise would break. */
function bringsClient(
  state: HatcheryState,
  visitor: Animal,
  seed: string,
  data: Breeding,
): boolean {
  if (state.week > state.weeks || clientsOf(state).length >= CLIENTS || isTired()) return false;
  const bought = { ...state, stable: [...state.stable, visitor] };
  const next = { ...bought, note: renew([state.note], factsOf(bought), data) };
  return !lostBetween(state, next).length && nextOrder(next, seed, data) !== null;
}

/** A move nobody here has or can learn, which a female here could pass on. */
function newMove(state: HatcheryState, visitor: Animal, data: Breeding): VisitorReason | null {
  const { stable, eggs } = state;
  for (const { id: move } of visitor.moves) {
    const isKnown =
      [...stable, ...eggs].some(({ moves }) => moves.some(({ id }) => id === move)) ||
      stable.some(({ dex }) => data.lines.get(dex)?.level.has(move));
    if (isKnown) continue;
    const mother = stable.find(
      (one) =>
        one.dex !== DITTO &&
        fits(one, visitor, data).ok &&
        motherOf(one, visitor) === one &&
        data.lines.get(one.dex)!.egg.has(move),
    );
    if (mother) return { why: 'move', move, dex: mother.dex };
  }
  return null;
}

/** Why the visitor would help right now. For the page: it may use as much work as buying would. */
export function visitorReason(
  state: HatcheryState,
  i: number,
  seed: string,
  data: Breeding,
): VisitorReason | null {
  const visitor = state.visitors[i];
  if (!visitor) return null;
  work.searches = 0;
  return bringsClient(state, visitor, seed, data)
    ? { why: 'client' }
    : newMove(state, visitor, data);
}

export function drawVisitors(state: HatcheryState, seed: string, data: Breeding): HatcheryState {
  const rng = streamRng(seed, 'visitor', state.week);
  const pool = poolOf(state.bridge, data);
  if (!pool.length) return { ...state, visitors: [] };
  const first = drawFirst(state, rng, pool, seed, data);
  const second = drawSecond(state, rng, pool, data);
  return { ...state, visitors: [first, second], nextId: state.nextId + 2 };
}

const anySex = (rng: SeededRng): 'f' | 'm' => (rng.int(0, 1) ? 'f' : 'm');

function drawFirst(
  state: HatcheryState,
  rng: SeededRng,
  pool: readonly Line[],
  seed: string,
  data: Breeding,
): Animal {
  const needsClient = clientsOf(state).length < CLIENTS;
  for (let i = 0; i < TRIES; i++) {
    const one = drawAnimal(rng, state.nextId, pool, anySex(rng));
    if (needsClient ? bringsClient(state, one, seed, data) : newMove(state, one, data)) return one;
  }
  return drawAnimal(rng, state.nextId, pool, anySex(rng));
}

function drawSecond(
  state: HatcheryState,
  rng: SeededRng,
  pool: readonly Line[],
  data: Breeding,
): Animal {
  const id = state.nextId + 1;
  const hasDitto = state.stable.some(({ dex }) => dex === DITTO);
  if (state.week > 1 && !hasDitto && rng.int(1, DITTO_ODDS) === 1) return drawDitto(rng, id);
  // Whoever has no sex needs a Ditto, so before that nobody would know what to do with it.
  return hasDitto && rng.int(0, 1)
    ? drawAnimal(rng, id, [...data.lines.values()], 'n')
    : drawAnimal(rng, id, pool, anySex(rng));
}

function drawDitto(rng: SeededRng, id: number): Animal {
  const nature = rng.int(0, NATURES.length - 1);
  const value = () => rng.int(0, 31);
  return {
    id,
    dex: DITTO,
    sex: 'n',
    nature,
    ivs: [value(), value(), value(), value(), value(), value()],
    moves: [],
    gen: 0,
    judged: false,
    shiny: false,
    from: null,
  };
}
