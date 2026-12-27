/** Validation of a stored run: null when it is damaged, so it is never half resumed. */
import { isRecord } from '../../../core/storage/guards';
import { isNationalDexId } from '../../../core/utils/dex';
import { NATURES } from '../../../core/utils/natures';
import { bornIn } from './born';
import { ROOM } from './check';
import { DITTO } from './compat';
import { CLIENTS } from './draw';
import { MAX_MOVES } from './inherit';
import { BIG, MAX_ORDERS } from './order';
import { MAX_MONEY, MAX_POINTS } from './prices';
import { pickSize } from './start';
import type {
  Animal,
  Born,
  Breeding,
  Cell,
  Egg,
  HatcheryState,
  Known,
  Note,
  Order,
  Plan,
  Ref,
  Step,
  WeekReport,
} from './types';

/** Actions counted at most. The rules stop there, so a run always loads. */
export const MAX_REV = 99_999;
/** Numbers of animals and eggs. A run needs fewer than 100. */
const MAX_ID = 999;
const MAX_OFFER = 12;
const MAX_PAIRS = 40;
const MAX_DELIVERED = 40;
const MAX_LINKS = 99;
/** Far more lines than can hatch in a run. */
const MAX_BORN = 99;
const MAX_STEPS = 60;
const MAX_ROWS = 20;
/** A week can bring two eggs and two visitors. */
const IDS_PER_WEEK = 4;
const EGGS_PER_WEEK = 2;
/** Every egg can be from a pair that never laid before. */
const PAIRS_PER_WEEK = EGGS_PER_WEEK;

type Raw = Record<string, unknown>;

const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const isId = (v: unknown): v is number => isInt(v, 1, MAX_ID);
const isDex = (v: unknown): v is number => typeof v === 'number' && isNationalDexId(v);
const isMove = (v: unknown): v is number => isInt(v, 1, 99_999);
const isNature = (v: unknown): v is number => isInt(v, 0, NATURES.length - 1);
const isFlag = (v: unknown): v is boolean => typeof v === 'boolean';
const isOneOf = <T>(v: unknown, values: readonly T[]): v is T =>
  (values as readonly unknown[]).includes(v);
const isDistinct = (values: readonly unknown[]): boolean => new Set(values).size === values.length;

/** Every item parsed, or null when one is damaged or there are too many. */
function listOf<T>(v: unknown, max: number, parse: (one: unknown) => T | null): T[] | null {
  if (!Array.isArray(v) || v.length > max) return null;
  const own: T[] = [];
  for (const one of v as unknown[]) {
    const parsed = parse(one);
    if (parsed === null) return null;
    own.push(parsed);
  }
  return own;
}

const only =
  <T>(is: (v: unknown) => v is T) =>
  (v: unknown): T | null =>
    is(v) ? v : null;

function known(v: unknown): Known | null {
  if (!isRecord(v)) return null;
  const { id, links } = v;
  return isMove(id) && isInt(links, 1, MAX_LINKS) ? { id, links } : null;
}

export function parseAnimal(v: unknown): Animal | null {
  if (!isRecord(v)) return null;
  const { id, dex, sex, nature, gen, judged, shiny } = v;
  const ivs = listOf(v['ivs'], 6, (one) => (isInt(one, 0, 31) ? one : null));
  const moves = listOf(v['moves'], MAX_MOVES, known);
  const from = v['from'] === null ? null : listOf(v['from'], 2, only(isDex));
  if (!isId(id) || !isDex(dex) || !isOneOf(sex, ['f', 'm', 'n'] as const)) return null;
  if (!isNature(nature) || !isInt(gen, 0, MAX_LINKS) || !isFlag(judged) || !isFlag(shiny))
    return null;
  if (ivs?.length !== 6 || !moves || !isDistinct(moves.map((move) => move.id))) return null;
  if (v['from'] !== null && from?.length !== 2) return null;
  const parents = from as unknown as Animal['from'];
  const values = ivs as unknown as Animal['ivs'];
  return { id, dex, sex, nature, ivs: values, moves, gen, judged, shiny, from: parents };
}

/** Wrapped, because whoever was bought leaves a gap, and null alone means damage. */
function visitor(v: unknown): { readonly one: Animal | null } | null {
  const one = v === null ? null : parseAnimal(v);
  return one || v === null ? { one } : null;
}

function egg(v: unknown): Egg | null {
  const animal = parseAnimal(v);
  if (!animal || !isRecord(v)) return null;
  const { left, sure } = v;
  return isInt(left, 1, 4) && isFlag(sure) && animal.gen > 0 ? { ...animal, left, sure } : null;
}

function order(v: unknown): Order | null {
  if (!isRecord(v)) return null;
  const { no, kind, dex, nature, stat, from, due, client } = v;
  const moves = listOf(v['moves'], 2, only(isMove));
  if (!isInt(no, 0, MAX_ORDERS) || !isOneOf(kind, [0, 1, 2, BIG] as const) || !isDex(dex))
    return null;
  if (!moves || !isDistinct(moves) || !isNature(nature)) return null;
  if (!isOneOf(stat, [0, 1, 2, 3, 4, 5] as const) || !isInt(client, 0, 11)) return null;
  if (!isInt(from, 1, 13) || !isInt(due, 1, 13)) return null;
  return { no, kind, dex, moves, nature, stat, from, due, client };
}

function delivery(v: unknown): HatcheryState['delivered'][number] | null {
  if (!isRecord(v)) return null;
  const done = order(v['order']);
  const animal = parseAnimal(v['animal']);
  const { points } = v;
  return done && animal && isInt(points, 0, MAX_POINTS) ? { order: done, animal, points } : null;
}

/** Null = damaged, or a save from before it was kept. That never costs the run. */
function born(v: unknown): Born | null {
  if (!isRecord(v)) return null;
  const { chain } = v;
  const dex = listOf(v['dex'], MAX_BORN, only(isDex));
  const shiny = listOf(v['shiny'], MAX_BORN, only(isDex));
  if (!isInt(chain, 0, MAX_LINKS) || !dex || !shiny) return null;
  return isDistinct(dex) && isDistinct(shiny) ? { chain, dex, shiny } : null;
}

function ref(v: unknown): Ref | null {
  if (!isRecord(v)) return null;
  if (isId(v['own'])) return { own: v['own'] };
  return isInt(v['step'], 0, MAX_STEPS) ? { step: v['step'] } : null;
}

function step(v: unknown): Step | null {
  if (!isRecord(v)) return null;
  if (v['t'] === 'train') {
    const who = ref(v['who']);
    return who && isMove(v['move']) ? { t: 'train', who, move: v['move'] } : null;
  }
  const { dex, sex, holder } = v;
  const mother = ref(v['mother']);
  const father = ref(v['father']);
  if (v['t'] !== 'breed' || !mother || !father || !isDex(dex)) return null;
  if (!isOneOf(sex, ['f', 'm', null] as const) || !isOneOf(holder, [0, 1, 2] as const)) return null;
  return { t: 'breed', mother, father, dex, sex, holder };
}

function plan(v: unknown): Plan | null {
  if (!isRecord(v)) return null;
  const { no, claim } = v;
  const steps = listOf(v['steps'], MAX_STEPS, step);
  if (!isInt(no, 0, MAX_ORDERS) || !steps || (claim !== null && !isId(claim))) return null;
  return { no, claim, steps };
}

/** Undefined = damaged, for null is an empty cell. */
function cell(v: unknown): Cell | undefined {
  if (v === null) return null;
  const at = listOf(v, 2, (one) => (isInt(one, 0, MAX_STEPS) ? one : null));
  return at?.length === 2 ? [at[0]!, at[1]!] : undefined;
}

/** The shape only: whether it proves something is for `proven` to say. */
function note(v: unknown): Note | null {
  if (!isRecord(v)) return null;
  const plans = listOf(v['plans'], CLIENTS + 1, plan);
  const rows = listOf(v['rows'], MAX_ROWS, (one): Note['rows'][number] | null => {
    if (!Array.isArray(one) || one.length !== 2) return null;
    const [nest, train] = [cell(one[0]), cell(one[1])];
    return nest === undefined || train === undefined ? null : [nest, train];
  });
  return plans && rows ? { plans, rows } : null;
}

function report(v: unknown): WeekReport | null {
  if (!isRecord(v)) return null;
  const ids = (key: string) => listOf(v[key], ROOM, only(isId));
  const [laid, hatched] = [ids('laid'), ids('hatched')];
  const nos = (key: string) => listOf(v[key], 3, (no) => (isInt(no, 0, MAX_ORDERS) ? no : null));
  const [gone, came] = [nos('gone'), nos('came')];
  const learnt = v['learnt'] === null ? null : lesson(v['learnt']);
  const { full } = v;
  if (!laid || !hatched || !gone || !came || learnt === undefined || !isFlag(full)) return null;
  return { laid, hatched, learnt, gone, came, full };
}

/** Undefined = damaged. */
function lesson(v: unknown): readonly [animal: number, move: number] | undefined {
  if (!Array.isArray(v) || v.length !== 2) return undefined;
  const [animal, move] = v as unknown[];
  return isId(animal) && isMove(move) ? [animal, move] : undefined;
}

function pairs(v: unknown, stable: readonly Animal[]): HatcheryState['pairs'] | null {
  const all = listOf(v, MAX_PAIRS, (one): HatcheryState['pairs'][number] | null => {
    if (!Array.isArray(one) || one.length !== 3) return null;
    const [a, b, last] = one as unknown[];
    if (!isId(a) || !isId(b) || a === b || !isOneOf(last, ['f', 'm'] as const)) return null;
    return [a, b, last];
  });
  // Who has left never lays again.
  const isHere = (id: number) => stable.some((animal) => animal.id === id);
  return all && all.filter(([a, b]) => isHere(a) && isHere(b));
}

/** The numbers of a state and what they may be. */
const RANGES: Readonly<Record<string, readonly [min: number, max: number]>> = {
  rev: [0, MAX_REV],
  week: [1, 13],
  level: [0, 5],
  bracerStat: [0, 5],
  orderNo: [0, MAX_ORDERS],
  nextId: [1, MAX_ID],
  eggNo: [1, MAX_ID],
  money: [0, MAX_MONEY],
  points: [0, MAX_POINTS],
  missed: [0, MAX_ORDERS],
  tips: [0, MAX_REV],
};

function numbers(v: Raw): Raw | null {
  const own: Raw = {};
  for (const [key, [min, max]] of Object.entries(RANGES)) {
    if (!isInt(v[key], min, max)) return null;
    own[key] = v[key];
  }
  return own;
}

export function parseHatcheryState(raw: unknown): HatcheryState | null {
  if (!isRecord(raw) || raw['gen'] !== 1) return null;
  const { weeks, phase, bridge, items, owned, closed } = raw;
  const own = numbers(raw);
  const offer = listOf(raw['offer'], MAX_OFFER, parseAnimal);
  const stable = listOf(raw['stable'], ROOM, parseAnimal);
  const eggs = listOf(raw['eggs'], ROOM, egg);
  const orders = listOf(raw['orders'], CLIENTS + 1, order);
  const recent = listOf(raw['recent'], 3, only(isDex));
  const delivered = listOf(raw['delivered'], MAX_DELIVERED, delivery);
  const visitors = listOf(raw['visitors'], 2, visitor)?.map(({ one }) => one);
  if (!own || !offer || !stable || !eggs || !orders || !recent || !delivered || !visitors)
    return null;
  if (!isOneOf(weeks, [12, 6] as const) || !isDex(bridge) || !isFlag(closed)) return null;
  if (!isOneOf(phase, ['pick', 'week', 'closing', 'end'] as const)) return null;
  const memory = pairs(raw['pairs'], stable);
  const places = listOf(raw['places'], 3, (id) => (id === null ? 0 : isId(id) ? id : null));
  if (!memory || places?.length !== 3 || !isRecord(items) || !isRecord(owned)) return null;
  const { third, incubator, bracer } = owned;
  if (!isFlag(third) || !isFlag(incubator) || !isFlag(bracer)) return null;
  const train = raw['train'] === null ? null : lesson(raw['train']);
  const last = raw['last'] === null ? null : report(raw['last']);
  if (train === undefined || (!last && raw['last'] !== null)) return null;
  const isNumberOrNull = (v: unknown): v is number | null => v === null || isId(v);
  const { heir } = raw;
  const { everstone, bracer: strong } = items;
  if (![heir, everstone, strong].every(isNumberOrNull)) return null;
  const state = {
    ...own,
    gen: 1,
    weeks,
    phase,
    bridge,
    offer,
    stable,
    eggs,
    places: places.map((id) => id || null),
    items: { everstone, bracer: strong },
    owned: { third, incubator, bracer },
    train,
    pairs: memory,
    orders,
    recent,
    visitors,
    note: note(raw['note']),
    delivered,
    born: born(raw['born']) ?? bornIn({ stable, delivered }),
    closed,
    heir,
    last,
  } as unknown as HatcheryState;
  return isSound(state) && isPlayable(state) && staysReadable(state) ? state : null;
}

/** Every number points to somebody who is there, and nobody is at two places. */
function isSound(s: HatcheryState): boolean {
  const all = [...s.offer, ...s.stable, ...s.eggs, ...s.visitors.filter((one) => one !== null)];
  const ids = all.map(({ id }) => id);
  if (!isDistinct(ids) || ids.some((id) => id >= s.nextId)) return false;
  if (s.stable.length + s.eggs.length > ROOM) return false;

  const isHere = (id: number | null) => id === null || s.stable.some((one) => one.id === id);
  const seats = s.places.filter((id) => id !== null);
  const holders = [s.items.everstone, s.items.bracer].filter((id) => id !== null);
  if (![...seats, ...holders, s.heir].every(isHere)) return false;
  if (!isDistinct(seats) || !isDistinct(holders)) return false;
  if ((s.places[2] !== null && !s.owned.third) || (s.items.bracer !== null && !s.owned.bracer))
    return false;
  if (s.train && (!isHere(s.train[0]) || seats.includes(s.train[0]))) return false;

  const nos = s.orders.map(({ no }) => no);
  const bigs = s.orders.filter(({ kind }) => kind === BIG).length;
  return (
    isDistinct(nos) &&
    nos.every((no) => no <= s.orderNo) &&
    bigs <= 1 &&
    nos.length - bigs <= CLIENTS
  );
}

/** What the rules never produce would leave the player without a button that works. */
function isPlayable(s: HatcheryState): boolean {
  if (s.closed && s.phase !== 'end') return false;
  switch (s.phase) {
    case 'pick':
      return s.week === 1 && s.offer.length >= pickSize(s);
    case 'week':
      return s.week <= s.weeks;
    case 'closing':
      return s.week === s.weeks + 1;
    case 'end':
      return s.week <= s.weeks + 1;
  }
}

/**
 * Whether the numbers stay in their ranges whatever the player does next. A run that breaks one
 * later would vanish from the save in the middle of play. The rules never go beyond that.
 */
function staysReadable(s: HatcheryState): boolean {
  const weeks = s.weeks + 1 - s.week;
  const children = s.stable.filter(({ gen }) => gen > 0).length + s.eggs.length;
  const parents = [...s.offer, ...s.stable, ...s.eggs, ...s.visitors.filter((one) => one !== null)];
  // Generations and chains grow by at most one a week.
  const isShort = ({ gen, moves }: Animal) =>
    [gen, ...moves.map(({ links }) => links)].every((n) => n + weeks <= MAX_LINKS);
  return (
    parents.every(isShort) &&
    s.pairs.length + weeks * PAIRS_PER_WEEK <= MAX_PAIRS &&
    s.nextId + weeks * IDS_PER_WEEK <= MAX_ID &&
    s.eggNo + weeks * EGGS_PER_WEEK <= MAX_ID &&
    s.delivered.length + children + weeks * EGGS_PER_WEEK <= MAX_DELIVERED
  );
}

/**
 * Whether the data still have every line and move of the run. A newer file could have lost one;
 * then the run can only be ended.
 */
export function fitsData(state: HatcheryState, data: Breeding): boolean {
  const { bridge, offer, stable, eggs, visitors, orders } = state;
  const animals = [...offer, ...stable, ...eggs, ...visitors.filter((one) => one !== null)];
  const isLine = (dex: number) => dex === DITTO || data.lines.has(dex);
  return (
    data.lines.has(bridge) &&
    animals.every(({ dex, moves }) => isLine(dex) && moves.every(({ id }) => data.slug.has(id))) &&
    orders.every(({ dex, moves }) => data.lines.has(dex) && moves.every((id) => data.slug.has(id)))
  );
}
