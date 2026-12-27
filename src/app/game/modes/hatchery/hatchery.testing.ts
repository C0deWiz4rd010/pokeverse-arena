/** Data and animals for the specs of the Hatchery: the shipped lines and moves. */
import breedingFile from '../../../../../public/data/breeding.json';
import traitFile from '../../../../../public/data/traits.json';
import { parseBreeding } from '../../../core/api/breeding-data';
import { parseTraits } from '../../../core/api/trait-index';
import type { SeededRng } from '../../../core/utils/rng';
import { NOBODY, bornIn } from './born';
import { DITTO } from './compat';
import { factsOf, renew } from './note';
import { factOf } from './order';
import type { Animal, Egg, EggContext, Facts, HatcheryState, Order, Sex } from './types';

export const TRAITS = parseTraits(traitFile);
export const DATA = parseBreeding(breedingFile, TRAITS);

/** The number of a line, or of Ditto. */
export const dexOf = (name: string): number => {
  const trait = TRAITS.find((t) => t.name === name);
  if (!trait || (trait.id !== DITTO && !DATA.lines.has(trait.id))) throw new Error(`no ${name}`);
  return trait.id;
};

/** The id of a special move. */
export const moveId = (slug: string): number => {
  for (const [id, name] of DATA.slug) if (name === slug) return id;
  throw new Error(`no ${slug}`);
};

let nextId = 1;

/** An animal by the name of its line; moves are slugs and start their chain here. */
export function animal(
  name: string,
  sex: Sex,
  moves: readonly string[] = [],
  over: Partial<Animal> = {},
): Animal {
  return {
    id: nextId++,
    dex: dexOf(name),
    sex,
    nature: 0,
    ivs: [10, 10, 10, 10, 10, 10],
    moves: moves.map((slug) => ({ id: moveId(slug), links: 1 })),
    gen: 0,
    judged: false,
    shiny: false,
    from: null,
    ...over,
  };
}

/** The first egg of a pair in a run without any item. */
export const context = (over: Partial<EggContext> = {}): EggContext => ({
  seed: 'hatchery:2027-01-15',
  eggNo: 1,
  id: 500,
  last: null,
  everstone: null,
  bracer: null,
  incubator: false,
  wanted: new Set(),
  data: DATA,
  ...over,
});

/** An order for a line and moves, by their names. */
export const order = (
  line: string,
  moves: readonly string[] = [],
  over: Partial<Order> = {},
): Order => ({
  no: 1,
  kind: moves.length ? 1 : 0,
  dex: dexOf(line),
  moves: moves.map(moveId),
  nature: 5,
  stat: 0,
  from: 1,
  due: 13,
  client: 0,
  ...over,
});

/** What search and checker know in week 1, with animals whose natures are known. */
export const factsWith = (
  animals: readonly (Animal | Egg)[],
  orders: readonly Order[],
  over: Partial<Facts> = {},
): Facts => ({
  week: 1,
  animals: animals.map((one) => factOf(one)),
  pairs: [],
  orders,
  incubator: false,
  ...over,
});

/** So many animals of lines that share an egg group, as a run starts with them. */
export function randomStable(rng: SeededRng, size: number): Animal[] {
  const lines = [...DATA.lines.values()].filter(({ rate }) => rate >= 0);
  const bridge = rng.pick(lines.filter(({ groups, rate }) => groups.length === 2 && rate % 8));
  const pool = lines.filter(({ mask }) => mask & bridge.mask);
  return Array.from({ length: size }, (_, i): Animal => {
    const line = i ? rng.pick(pool) : bridge;
    const drawn = rng.pick(['f', 'm'] as const);
    const moves = line.level.size ? [{ id: rng.pick([...line.level]), links: 1 }] : [];
    return {
      id: i + 1,
      dex: line.dex,
      sex: line.rate === 0 ? 'm' : line.rate === 8 ? 'f' : drawn,
      nature: rng.int(0, 24),
      ivs: [10, 10, 10, 10, 10, 10],
      moves,
      gen: 0,
      judged: false,
      shiny: false,
      from: null,
    };
  });
}

/** Every move that a child in this stable could inherit, in a fixed order. */
export const eggMovesOf = (animals: readonly Animal[]): number[] =>
  [...new Set(animals.flatMap(({ dex }) => [...(DATA.lines.get(dex)?.egg ?? [])]))].sort(
    (a, b) => a - b,
  );

/** A run in the middle, with these animals and orders and the best note for them. */
export function running(
  animals: readonly Animal[],
  orders: readonly Order[],
  over: Partial<HatcheryState> = {},
): HatcheryState {
  const state: HatcheryState = {
    gen: 1,
    rev: 0,
    weeks: 12,
    week: 1,
    phase: 'week',
    level: 0,
    bridge: dexOf('pikachu'),
    offer: [],
    stable: animals,
    eggs: [],
    places: [null, null, null],
    items: { everstone: null, bracer: null },
    bracerStat: 0,
    owned: { third: false, incubator: false, bracer: false },
    train: null,
    pairs: [],
    orders,
    orderNo: Math.max(0, ...orders.map(({ no }) => no)),
    recent: [],
    visitors: [],
    note: null,
    nextId: Math.max(0, ...animals.map(({ id }) => id)) + 1,
    eggNo: 1,
    money: 100,
    points: 0,
    delivered: [],
    born: NOBODY,
    missed: 0,
    tips: 0,
    closed: false,
    heir: null,
    last: null,
    ...over,
  };
  return {
    ...state,
    born: over.born ?? bornIn(state),
    note: state.note ?? renew([], factsOf(state), DATA),
  };
}

/** Pikachu ♀ 1, Togetic ♂ 2 with Wish and Eevee ♀ 3: Wish gets to Eevee over a Pikachu ♂. */
export const FAMILY = [
  animal('pikachu', 'f', [], { id: 1 }),
  animal('togetic', 'm', ['wish'], { id: 2, nature: 7 }),
  animal('eevee', 'f', [], { id: 3 }),
] as const;
