import { DATA, FAMILY, animal, order, running } from './hatchery.testing';
import { proven } from './note';
import { reduce } from './reduce';
import { startHatchery, suggestion } from './start';
import { MAX_REV, fitsData, parseAnimal, parseHatcheryState } from './state';
import type { HatcheryState } from './types';

const SEED = 'hatchery:free:1';
const start = startHatchery(SEED, { weeks: 12 }, DATA);
const run = reduce(start, { t: 'pick', ids: suggestion(start) }, SEED, DATA);
const child = animal('pikachu', 'f', ['wish'], { id: 4, gen: 1, from: [25, 176] });

/** A state with something in every field. */
const full: HatcheryState = {
  ...running([...FAMILY, child], [order('eevee', ['wish']), order('pikachu', [], { no: 2 })], {
    week: 3,
    rev: 40,
    eggs: [{ ...child, id: 5, left: 2, sure: true }],
    places: [1, 2, 3],
    items: { everstone: 1, bracer: 2 },
    bracerStat: 4,
    owned: { third: true, incubator: true, bracer: true },
    train: [4, 28],
    pairs: [[1, 2, 'f']],
    recent: [25, 133],
    visitors: [null, animal('seel', 'f', [], { id: 6 })],
    nextId: 7,
    delivered: [
      { order: order('pikachu', [], { no: 3 }), animal: { ...child, id: 3 }, points: 100 },
    ],
    orderNo: 3,
    heir: 4,
    last: { laid: [5], hatched: [4], learnt: [3, 28], gone: [3], came: [2], full: false },
  }),
};

/** A move that was passed on so often that it could not go on until the last week. */
const LONG = { id: child.moves[0]!.id, links: 90 };

type Raw = Record<string, unknown>;
const saved = (state: unknown): unknown => JSON.parse(JSON.stringify(state));
const parsed = (over: Raw, base: HatcheryState = full) =>
  parseHatcheryState({ ...(saved(base) as Raw), ...over });

describe('a saved run', () => {
  it.each<[string, HatcheryState]>([
    ['before the pick', start],
    ['in week 1', run],
    ['with everything in it', full],
    ['on the closing day', { ...run, phase: 'closing', week: 13 }],
    ['at the end', { ...run, phase: 'end', closed: true, week: 13 }],
    ['of a day', startHatchery('hatchery:2027-01-15', { weeks: 6 }, DATA)],
  ])('%s loads as it was', (_, state) => {
    expect(parseHatcheryState(saved(state))).toEqual(state);
  });

  it('is small', () => {
    expect(JSON.stringify(full).length).toBeLessThan(12_000);
  });

  it.each<[string, Raw]>([
    ['another generation', { gen: 2 }],
    ['a week that does not exist', { week: 14 }],
    ['half a week', { week: 1.5 }],
    ['eleven weeks', { weeks: 11 }],
    ['money below zero', { money: -1 }],
    ['an unknown phase', { phase: 'shop' }],
    ['the closing day in week 3', { phase: 'closing' }],
    ['a pick without animals', { phase: 'pick', week: 1 }],
    ['closed while it goes on', { closed: true }],
    ['the same animal twice', { stable: [...FAMILY, child, child] }],
    ['a number that is still to come', { nextId: 6 }],
    ['a stranger in the nest', { places: [1, 77, null] }],
    ['one animal at two places', { places: [1, 1, null] }],
    ['two places', { places: [1, 2] }],
    ['a third place that was not bought', { owned: { ...full.owned, third: false } }],
    ['a Power Bracer that was not bought', { owned: { ...full.owned, bracer: false } }],
    ['two items for one animal', { items: { everstone: 1, bracer: 1 } }],
    ['a trainee in the nest', { train: [1, 28] }],
    ['a damaged lesson', { train: [1] }],
    ['the same order twice', { orders: [order('eevee'), order('eevee')] }],
    ['two big orders', { orders: [1, 2].map((no) => order('eevee', [], { no, kind: 3 })) }],
    ['three clients', { orders: [1, 2, 3].map((no) => order('eevee', [], { no })) }],
    ['an order from the future', { orders: [order('eevee', [], { no: 9 })] }],
    ['an order with a value 7', { orders: [{ ...order('eevee'), stat: 7 }] }],
    ['an heir who is not there', { heir: 5 }],
    ['an egg that hatched long ago', { eggs: [{ ...child, id: 5, left: 0, sure: true }] }],
    ['an egg from outside', { eggs: [{ ...child, id: 5, gen: 0, left: 1, sure: true }] }],
    ['a pair with itself', { pairs: [[1, 1, 'f']] }],
    ['a damaged report', { last: { laid: [] } }],
    ['a damaged visitor', { visitors: [{ id: 6 }] }],
    ['a damaged delivery', { delivered: [{ points: 100 }] }],
    ['no owned things', { owned: null }],
    ['an unknown bridge', { bridge: 0 }],
    ['numbers that would run out', { nextId: 990 }],
    ['a generation that would run out', { stable: [...FAMILY, { ...child, gen: 90 }] }],
    ['a chain that would run out', { stable: [...FAMILY, { ...child, moves: [LONG] }] }],
    ['too many pairs', { pairs: Array.from({ length: 21 }, () => [1, 2, 'f']) }],
  ])('is refused with %s', (_, over) => {
    expect(parsed(over)).toBeNull();
  });

  it('is refused when it is no run at all', () => {
    for (const raw of [null, 3, 'run', [], {}]) expect(parseHatcheryState(raw)).toBeNull();
  });

  it('is refused with more than 20 animals and eggs', () => {
    const crowd = Array.from({ length: 20 }, (_, i) => animal('tauros', 'm', [], { id: 50 + i }));
    const base = { ...full, places: [null, null, null], items: { everstone: null, bracer: null } };
    const over = { ...base, train: null, heir: null, nextId: 90 };
    expect(parsed({ ...over, stable: crowd, eggs: [] })).not.toBeNull();
    expect(parsed({ ...over, stable: crowd })).toBeNull();
  });
});

describe('a damaged note', () => {
  it.each<[string, unknown]>([
    ['no object', 7],
    [
      'a step of another kind',
      { plans: [{ no: 1, claim: null, steps: [{ t: 'fly' }] }], rows: [] },
    ],
    [
      'a step without a mother',
      {
        plans: [{ no: 1, claim: null, steps: [{ ...full.note!.plans[0]!.steps[0], mother: {} }] }],
        rows: [],
      },
    ],
    ['a row with one cell', { plans: [], rows: [[null]] }],
    ['a cell with three numbers', { plans: [], rows: [[[0, 0, 0], null]] }],
    ['a plan without a number', { plans: [{ claim: null, steps: [] }], rows: [] }],
  ])('with %s costs only the note, which is searched again', (_, note) => {
    const state = parsed({ note });
    expect(state).toEqual({ ...full, note: null });
    expect(proven(state!, DATA).note).not.toBeNull();
  });

  it('of the right shape is kept, and only its proof decides', () => {
    const wrong = { plans: full.note!.plans, rows: [] };
    const state = parsed({ note: wrong })!;
    expect(state.note).toEqual(wrong);
    expect(proven(state, DATA).note).not.toEqual(wrong);
  });
});

describe('what may be missing', () => {
  it('is who hatched, in a save from before that was kept, or a damaged one', () => {
    // Pikachu with Wish in the stable, and one that was handed over.
    const seen = { chain: 1, dex: [25], shiny: [] };
    for (const born of [
      undefined,
      5,
      { ...seen, chain: -1 },
      { ...seen, dex: [0] },
      { ...seen, dex: [25, 25] },
      { ...seen, shiny: null },
      { ...seen, dex: Array.from({ length: 200 }, (_, i) => i + 1) },
    ])
      expect(parsed({ born })?.born, JSON.stringify(born)).toEqual(seen);
    // What the run knows itself wins, for it also knows who was sold.
    const own = { chain: 4, dex: [25, 183], shiny: [183] };
    expect(parsed({ born: own })?.born).toEqual(own);
  });

  it('is the memory of a pair of which one has left', () => {
    expect(
      parsed({
        pairs: [
          [1, 2, 'f'],
          [2, 99, 'm'],
        ],
      })?.pairs,
    ).toEqual([[1, 2, 'f']]);
  });

  it('is nothing of an animal', () => {
    for (const key of Object.keys(child)) {
      const { [key]: _gone, ...rest } = saved(child) as Raw;
      expect(parseAnimal(rest), key).toBeNull();
    }
    expect(parseAnimal(saved(child))).toEqual(child);
    expect(parseAnimal({ ...child, ivs: [1, 2, 3, 4, 5, 32] })).toBeNull();
    expect(parseAnimal({ ...child, moves: [child.moves[0], child.moves[0]] })).toBeNull();
    expect(parseAnimal({ ...child, from: [25] })).toBeNull();
  });

  it('is never something unknown that was added', () => {
    expect(parsed({ extra: 1 })).toEqual(full);
  });
});

describe('the data', () => {
  it('fit a run whose lines and moves they have', () => {
    expect(fitsData(full, DATA)).toBe(true);
    const ditto = animal('ditto', 'n', [], { id: 8 });
    expect(fitsData({ ...full, stable: [...full.stable, ditto] }, DATA)).toBe(true);
  });

  it('do not fit when one is gone', () => {
    expect(fitsData({ ...full, bridge: 1000 }, DATA)).toBe(false);
    expect(fitsData({ ...full, orders: [{ ...order('eevee'), moves: [99_998] }] }, DATA)).toBe(
      false,
    );
    expect(fitsData({ ...full, orders: [{ ...order('eevee'), dex: 1000 }] }, DATA)).toBe(false);
    const visitors = [animal('seel', 'f', [], { id: 6, dex: 1000 })];
    expect(fitsData({ ...full, visitors }, DATA)).toBe(false);
  });
});

it('stays readable to the end, however high its numbers were when it was accepted', () => {
  const high = { links: 89, id: child.moves[0]!.id };
  const old = { ...child, sex: 'm' as const, gen: 89, moves: [high] };
  let state = parsed({
    ...(saved(run) as Raw),
    week: 3,
    stable: [FAMILY[0], FAMILY[2], old],
    orders: [order('pikachu', ['wish'], { due: 3 }), order('eevee', [], { no: 2, due: 3 })],
    orderNo: 998,
    missed: 998,
    nextId: 20,
    note: null,
  })!;
  expect(state).not.toBeNull();
  while (state.phase === 'week') {
    // Always with the newest son, so that every child is one generation more.
    const mother = state.stable.find(({ dex, sex }) => dex === child.dex && sex === 'f')!;
    const son = state.stable.filter(({ sex }) => sex === 'm').at(-1)!;
    for (const [at, id] of [mother.id, son.id].entries())
      state = reduce(state, { t: 'place', at: at as 0 | 1, id }, SEED, DATA);
    state = reduce(state, { t: 'endWeek' }, SEED, DATA);
    expect(parseHatcheryState(saved(state)), `week ${state.week}`).toEqual(state);
  }
  expect(Math.max(...state.stable.map(({ gen }) => gen))).toBeGreaterThan(90);
  expect(state).toMatchObject({ orderNo: 999, missed: 999 });
});

it('counts actions only as far as they load', () => {
  expect(parsed({ rev: MAX_REV })).not.toBeNull();
  expect(parsed({ rev: MAX_REV + 1 })).toBeNull();
});
