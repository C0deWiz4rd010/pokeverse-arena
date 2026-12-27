/**
 * How a run begins (docs/hatchery-contract.md, 2.10): animals on offer, a big order that they can
 * fulfil, and two clients who are proven before the player sees anything.
 */
import { streamRng } from '../../../core/utils/rng';
import { NOBODY } from './born';
import { CLIENTS, ORDER_WEEKS, drawAnimal, poolOf, singleMoves, welcome } from './draw';
import { factsOf, insert, orderState, renew } from './note';
import { BIG } from './order';
import { START_MONEY } from './prices';
import { cheapest, work } from './solver';
import { clientsOf } from './stable';
import { drawVisitors } from './visitors';
import type {
  Animal,
  Breeding,
  Facts,
  HatcheryState,
  Line,
  Note,
  Order,
  OrderState,
  Plan,
  Stat,
} from './types';

/** Tries until everything works; the most seen in thousands of runs is 28. */
const MAX_TRIES = 200;
/** Pairs of moves that are tried as the big order. */
const BIG_TRIES = 25;
/** Animals that the big order may need: as many as every run has. */
const NEEDED = 6;
const FACES = 12;

/** What the big order must cost: at least so many breedings, and a number of weeks when alone. */
interface Size {
  readonly offer: number;
  readonly breedings: number;
  readonly weeks: readonly [least: number, most: number];
}
const SIZES: Readonly<Record<HatcheryState['weeks'], Size>> = {
  12: { offer: 10, breedings: 3, weeks: [4, 8] },
  6: { offer: 6, breedings: 2, weeks: [3, 5] },
};

/** What the reputation brings, by the level from which it is there. Free runs only. */
export const GIFTS = { offer: 1, money: 2, pick: 3, offerMore: 4, bracer: 5 } as const;
const MORE_MONEY = 150;

/** How many animals the player chooses. */
export const pickSize = ({ level }: Pick<HatcheryState, 'level'>): number =>
  level >= GIFTS.pick ? 7 : 6;

const offerSize = (level: number): number =>
  Number(level >= GIFTS.offer) + Number(level >= GIFTS.offerMore);

export interface StartOptions {
  readonly weeks: HatcheryState['weeks'];
  /** From the reputation, 0–5. */
  readonly level?: number;
  /** Joins as one animal more. */
  readonly heir?: Animal | null;
}

/**
 * A new run. A free one waits for the choice of the animals; the daily one is the same for
 * everybody, so it takes neither gifts nor an heir, and it begins at once.
 */
export function startHatchery(
  seed: string,
  { weeks, level = 0, heir = null }: StartOptions,
  data: Breeding,
): HatcheryState {
  const isDaily = weeks === 6;
  const guest = isDaily ? null : heir && knownHeir(heir, data);
  for (let t = 0; t < MAX_TRIES; t++) {
    const drawn = drawStart(seed, t, weeks, isDaily ? 0 : level, data);
    if (!drawn) continue;
    const base = pickState(drawn, weeks, isDaily ? 0 : level, guest);
    work.searches = 0;
    const run = begin(base, suggestion(base), seed, data);
    if (clientsOf(run).length < CLIENTS) continue;
    return isDaily ? drawVisitors(run, seed, data) : base;
  }
  throw new Error(`hatchery: no start for ${seed}`);
}

/**
 * The heir as far as the data still know it. A newer file can have lost its line or a move, and an
 * animal that does not fit the data would leave the new run without any button but giving up. The
 * page asks here too, so that it never announces somebody who then does not come.
 */
export function knownHeir(heir: Animal, data: Breeding): Animal | null {
  if (!data.lines.has(heir.dex)) return null;
  return { ...heir, moves: heir.moves.filter(({ id }) => data.slug.has(id)) };
}

export interface Start {
  readonly bridge: number;
  readonly offer: readonly Animal[];
  readonly big: Order;
  readonly note: Note;
}

/** One try: animals around a line with two egg groups, and a big order. Null = none works. */
export function drawStart(
  seed: string,
  t: number,
  weeks: HatcheryState['weeks'],
  level: number,
  data: Breeding,
): Start | null {
  const size = SIZES[weeks];
  const rng = streamRng(seed, 'offer', t);
  const bridge = rng.pick([...data.lines.values()].filter(isBridge));
  const pool = poolOf(bridge.dex, data);
  const offer = [drawAnimal(rng, 1, [bridge], 'f')];
  while (offer.length < size.offer)
    offer.push(drawAnimal(rng, offer.length + 1, pool, offer.length % 2 ? 'm' : 'f'));

  const facts = factsOf({ ...NOTHING, stable: offer });
  for (const [dex, moves] of rng.shuffle(movePairs(facts, data)).slice(0, BIG_TRIES)) {
    const big: Order = {
      no: 0,
      kind: BIG,
      dex,
      moves,
      nature: rng.pick(offer).nature,
      stat: rng.int(0, 5) as Stat,
      from: 1,
      due: weeks + 1,
      client: rng.int(0, FACES - 1),
    };
    const note = proveBig(big, facts, size, data);
    if (!note) continue;
    // The gifts come last, so that they change nothing else.
    for (let more = offerSize(level); more > 0; more--)
      offer.push(drawAnimal(rng, offer.length + 1, pool, offer.length % 2 ? 'm' : 'f'));
    return { bridge: bridge.dex, offer, big, note };
  }
  return null;
}

const isBridge = ({ groups, rate, egg }: Line): boolean =>
  groups.length === 2 && rate > 0 && rate < 8 && egg.size > 0;

/** Lines with two moves that can each be bred here, sorted by line and moves. */
function movePairs(facts: Facts, data: Breeding): (readonly [dex: number, moves: number[]])[] {
  const byLine = new Map<number, number[]>();
  for (const { dex, moves } of singleMoves(facts, data, false)!)
    byLine.set(dex, [...(byLine.get(dex) ?? []), ...moves]);
  return [...byLine]
    .sort(([a], [b]) => a - b)
    .flatMap(([dex, moves]) =>
      moves.flatMap((one, i) => moves.slice(i + 1).map((two) => [dex, [one, two]] as const)),
    );
}

function proveBig(big: Order, facts: Facts, size: Size, data: Breeding): Note | null {
  const { moves, nature } = big;
  const way = cheapest(facts, { moves, nature }, ORDER_WEEKS, data).get(big.dex);
  if (!way) return null;
  const plan: Plan = { no: big.no, claim: null, steps: way.steps };
  const breedings = way.steps.filter(({ t }) => t === 'breed').length;
  if (breedings < size.breedings || ownIn(plan).size > NEEDED) return null;
  const proof = insert(null, plan, { ...facts, orders: [big] }, data);
  const end = proof?.ends[0] ?? 0;
  return proof && end >= size.weeks[0] && end <= size.weeks[1] ? proof.note : null;
}

/** Ids of the animals that a plan starts from. */
function ownIn({ steps }: Plan): ReadonlySet<number> {
  const refs = steps.flatMap((step) =>
    step.t === 'train' ? [step.who] : [step.mother, step.father],
  );
  return new Set(refs.flatMap((ref) => ('own' in ref ? [ref.own] : [])));
}

const NOTHING = {
  gen: 1,
  rev: 0,
  week: 1,
  phase: 'pick',
  stable: [],
  eggs: [],
  places: [null, null, null],
  items: { everstone: null, bracer: null },
  bracerStat: 0,
  train: null,
  pairs: [],
  orders: [],
  orderNo: 0,
  recent: [],
  visitors: [],
  eggNo: 1,
  points: 0,
  delivered: [],
  born: NOBODY,
  missed: 0,
  tips: 0,
  closed: false,
  heir: null,
  last: null,
  owned: { third: false, incubator: false, bracer: false },
} as const satisfies Partial<HatcheryState>;

/** Before the choice: the heir waits in the stable, the others on offer. */
function pickState(
  { bridge, offer, big, note }: Start,
  weeks: HatcheryState['weeks'],
  level: number,
  heir: Animal | null,
): HatcheryState {
  const id = offer.length + 1;
  return {
    ...NOTHING,
    weeks,
    level,
    bridge,
    offer,
    note,
    stable: heir ? [{ ...heir, id }] : [],
    orders: [big],
    owned: { ...NOTHING.owned, bracer: level >= GIFTS.bracer },
    money: level >= GIFTS.money ? MORE_MONEY : START_MONEY,
    nextId: id + (heir ? 1 : 0),
  };
}

/** "Suggest": the animals that the big order needs, filled up from the front. */
export function suggestion({ offer, note, level }: HatcheryState): number[] {
  const needed = new Set(note?.plans.flatMap((plan) => [...ownIn(plan)]));
  const ids = offer.map(({ id }) => id);
  return [...ids.filter((id) => needed.has(id)), ...ids.filter((id) => !needed.has(id))]
    .slice(0, pickSize({ level }))
    .sort((a, b) => a - b);
}

/** Week 1 with these animals and all clients that come for them, but without visitors. */
export function begin(
  state: HatcheryState,
  ids: readonly number[],
  seed: string,
  data: Breeding,
): HatcheryState {
  const chosen: HatcheryState = {
    ...state,
    phase: 'week',
    offer: [],
    stable: [...state.offer.filter(({ id }) => ids.includes(id)), ...state.stable],
  };
  const note = renew([state.note], factsOf(chosen), data);
  return welcome({ ...chosen, note }, seed, data);
}

/** What a choice means, told while the player still chooses. */
export interface PickPreview {
  readonly big: OrderState;
  /** Of two; with fewer the run does not start. */
  readonly clients: number;
}

export function previewPick(
  state: HatcheryState,
  ids: readonly number[],
  seed: string,
  data: Breeding,
): PickPreview {
  work.searches = 0;
  const run = begin(state, ids, seed, data);
  const big = run.orders.find(({ kind }) => kind === BIG);
  return { big: big ? orderState(run, big.no, data) : 'none', clients: clientsOf(run).length };
}
