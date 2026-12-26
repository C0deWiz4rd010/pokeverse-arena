/**
 * Who comes with which order (docs/hatchery-contract.md, 2.7 to 2.9). An order is only given once
 * it is proven together with everything that is promised already, so none needs luck.
 */
import { NATURES } from '../../../core/utils/natures';
import { streamRng, type SeededRng } from '../../../core/utils/rng';
import { factsOf, firstFor, insert, promisedOf, proveAll, restored } from './note';
import { MAX_ORDERS, meets } from './order';
import { cheapest, work, type Way } from './solver';
import { byNumber, clientsOf } from './stable';
import type {
  Animal,
  Breeding,
  Facts,
  HatcheryState,
  Line,
  Note,
  Order,
  Plan,
  Sex,
  Six,
  Stat,
} from './types';

/** Open orders besides the big one. */
export const CLIENTS = 2;
/** Weeks that a new order may take when nothing else is done. */
export const ORDER_WEEKS = 8;
/**
 * Searches in one action of the player. Beyond that nobody new comes, so that a slow phone never
 * hangs. What is promised does not depend on it.
 */
export const MAX_SEARCHES = 2000;

/** Looks of clients. */
const FACES = 12;
/** Candidates that are tried before an easier kind of order. */
const TRIES = 12;
/** The first orders ask for a line, the next ones for a move, the others for a move over a line. */
const EASY = [2, 4] as const;

export const isTired = (): boolean => work.searches >= MAX_SEARCHES;

/** Animals of the pool that can have this sex. */
const withSex = (pool: readonly Line[], sex: Sex): readonly Line[] =>
  pool.filter(({ rate }) => (sex === 'n' ? rate < 0 : rate >= 0 && rate !== (sex === 'f' ? 0 : 8)));

/** An animal from outside: of a line of the pool, and with one move that it can learn. */
export function drawAnimal(rng: SeededRng, id: number, pool: readonly Line[], sex: Sex): Animal {
  const line = rng.pick(withSex(pool, sex));
  const nature = rng.int(0, NATURES.length - 1);
  const ivs = Array.from({ length: 6 }, () => rng.int(0, 31)) as unknown as Six;
  const moves = line.level.size ? [{ id: rng.pick([...line.level]), links: 1 }] : [];
  return {
    id,
    dex: line.dex,
    sex,
    nature,
    ivs,
    moves,
    gen: 0,
    judged: false,
    shiny: false,
    from: null,
  };
}

/** Lines that share an egg group with the bridge and have a sex. */
export function poolOf(bridge: number, data: Breeding): readonly Line[] {
  const mask = data.lines.get(bridge)?.mask ?? 0;
  return [...data.lines.values()].filter((line) => line.rate >= 0 && line.mask & mask);
}

/** A child that the stable can breed, and how. */
export interface Candidate {
  readonly dex: number;
  readonly moves: readonly number[];
  readonly way: Way;
}

/**
 * Every line with one move that it can inherit here, sorted by move and line. Null = too much work.
 * `limited` = keep to {@link MAX_SEARCHES}.
 */
export function singleMoves(
  facts: Facts,
  data: Breeding,
  limited: boolean,
): readonly Candidate[] | null {
  const lines = facts.animals.flatMap(({ dex }) => data.lines.get(dex) ?? []);
  // A move that nobody knows or can learn never gets into the stable.
  const known = new Set([
    ...facts.animals.flatMap(({ moves }) => moves),
    ...lines.flatMap(({ level }) => [...level]),
  ]);
  const moves = new Set(lines.flatMap(({ egg }) => [...egg].filter((move) => known.has(move))));
  const found: Candidate[] = [];
  for (const move of [...moves].sort((a, b) => a - b)) {
    if (limited && isTired()) return null;
    const ways = cheapest(facts, { moves: [move], nature: null }, ORDER_WEEKS, data);
    for (const dex of [...ways.keys()].sort((a, b) => a - b))
      found.push({ dex, moves: [move], way: ways.get(dex)! });
  }
  return found;
}

const breedingsOf = ({ steps }: Way): number => steps.filter(({ t }) => t === 'breed').length;

/** An order with the note that proves it and all the others. */
export interface NewOrder {
  readonly order: Order;
  readonly note: Note;
}

/** The next order, or null when nobody would come. */
export function nextOrder(state: HatcheryState, seed: string, data: Breeding): NewOrder | null {
  const facts = factsOf(state);
  const promised = promisedOf(state.note);
  const free = { ...facts, animals: facts.animals.filter(({ id }) => !promised.has(id)) };
  const stable = byNumber(state.stable);
  const no = state.orderNo + 1;
  // Only a damaged save gets there. With a larger number it would not load again.
  if (no > MAX_ORDERS) return null;
  // Who has delivered nothing yet stays with the easy ones.
  const count = state.delivered.length + clientsOf(state).length + 1;
  const hardest = count <= EASY[0] ? 0 : count <= EASY[1] ? 1 : 2;
  let singles: readonly Candidate[] | null = null;
  for (let kind = hardest; kind >= 0; kind--) {
    if (kind > 0 && !(singles ??= singleMoves(free, data, true))) return null;
    const rng = streamRng(seed, 'order', `${no}.${kind}`);
    const candidates =
      kind === 0
        ? linesOf(free, data)
        : singles!.filter(({ way }) =>
            kind === 1 ? breedingsOf(way) === 1 : breedingsOf(way) > 1,
          );
    for (const one of sortedFor(state, facts, rng, candidates).slice(0, TRIES)) {
      if (isTired()) return null;
      const order: Order = {
        no,
        kind: kind as Order['kind'],
        dex: one.dex,
        moves: one.moves,
        nature: rng.pick(stable).nature,
        stat: rng.int(0, 5) as Stat,
        from: state.week,
        due: state.weeks + 1,
        client: 0,
      };
      const proven = proveNew(state, free, order, one.way, data);
      if (proven) return { ...proven, order: { ...proven.order, client: rng.int(0, FACES - 1) } };
    }
  }
  return null;
}

function linesOf(facts: Facts, data: Breeding): Candidate[] {
  const ways = cheapest(facts, { moves: [], nature: null }, ORDER_WEEKS, data);
  return [...ways.keys()]
    .sort((a, b) => a - b)
    .map((dex) => ({ dex, moves: [], way: ways.get(dex)! }));
}

/** Shuffled; at the back what was asked for lately, and last what somebody here fulfils already. */
function sortedFor(
  { orders, recent }: HatcheryState,
  { animals }: Facts,
  rng: SeededRng,
  candidates: readonly Candidate[],
): Candidate[] {
  const rankOf = ({ dex, moves }: Candidate): number => {
    const isThere = animals.some((one) => meets(one, { kind: 0, dex, moves, nature: 0 }));
    return (isThere ? 2 : 0) + (recent.includes(dex) ? 1 : 0);
  };
  return rng
    .shuffle(candidates)
    .filter(({ dex }) => !orders.some((order) => order.dex === dex))
    .map((one) => ({ one, rank: rankOf(one) }))
    .sort((a, b) => a.rank - b.rank)
    .map(({ one }) => one);
}

/** Prove the order with all the time there is, then give it a week that is just enough. */
function proveNew(
  state: HatcheryState,
  free: Facts,
  order: Order,
  way: Way,
  data: Breeding,
): NewOrder | null {
  const promised = state.orders.filter(({ no }) =>
    state.note?.plans.some((plan) => plan.no === no),
  );
  const first = firstFor(order, free.animals);
  const plan: Plan = first
    ? { no: order.no, claim: first.id, steps: [] }
    : { no: order.no, claim: null, steps: way.steps };
  const tryWith = (asked: Order) => {
    const facts = { ...factsOf(state), orders: [...state.orders, asked] };
    return insert(state.note, plan, facts, data) ?? proveAll([...promised, asked], facts, data);
  };
  const loose = tryWith(order);
  if (!loose) return null;
  const end = loose.ends[loose.note.plans.findIndex(({ no }) => no === order.no)]!;
  const spare = order.kind === 2 ? 2 : 1;
  const dated = { ...order, due: Math.min(order.due, state.week + end + spare) };
  const tight = tryWith(dated);
  return tight && { order: dated, note: tight.note };
}

/** Fill the empty client slots, as long as somebody comes. Nobody comes on the closing day. */
export function welcome(state: HatcheryState, seed: string, data: Breeding): HatcheryState {
  let now = state;
  while (now.week <= now.weeks && clientsOf(now).length < CLIENTS) {
    const next = nextOrder(now, seed, data);
    if (!next) break;
    now = {
      ...now,
      orders: [...now.orders, next.order],
      note: next.note,
      orderNo: next.order.no,
      recent: [...now.recent, next.order.dex].slice(-3),
    };
  }
  // Handing an animal to somebody new can make the room that another order was waiting for.
  return now === state ? state : restored(now, data);
}
