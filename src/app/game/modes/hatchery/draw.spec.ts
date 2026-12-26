import { SeededRng } from '../../../core/utils/rng';
import { ROOM } from './check';
import { MAX_SEARCHES, drawAnimal, nextOrder, poolOf, singleMoves, welcome } from './draw';
import { DATA, FAMILY, animal, dexOf, factsWith, order, running } from './hatchery.testing';
import { certainOf, factsOf, prove } from './note';
import { MAX_ORDERS } from './order';
import { work } from './solver';
import { clientsOf } from './stable';
import type { HatcheryState, Order } from './types';

const SEED = 'hatchery:2027-01-15';
const done = (n: number): HatcheryState['delivered'] =>
  Array.from({ length: n }, (_, i) => ({
    order: order('pikachu', [], { no: i + 1 }),
    animal: FAMILY[0],
    points: 100,
  }));
/** A family that can breed several moves. */
const STABLE = [
  ...FAMILY,
  animal('meowth', 'm', ['fake-out', 'play-rough'], { id: 4, nature: 3 }),
  animal('seel', 'f', ['encore'], { id: 5 }),
  animal('squirtle', 'f', [], { id: 6 }),
];
const state = (over: Partial<HatcheryState> = {}, orders: readonly Order[] = []) =>
  running(STABLE, orders, { orderNo: 3, ...over });

beforeEach(() => {
  work.searches = 0;
});

describe('the next order', () => {
  it.each<[string, number, readonly number[]]>([
    ['a line', 0, [0]],
    ['a line', 1, [0]],
    ['a move from one breeding', 2, [1]],
    ['a move from one breeding', 3, [1]],
    ['a move over a line in between', 4, [2, 1]],
  ])('asks for %s after %i deliveries', (_, count, kinds) => {
    for (let i = 0; i < 20; i++) {
      const { order: next } = nextOrder(state({ delivered: done(count) }), SEED + i, DATA)!;
      expect(kinds).toContain(next.kind);
      expect(next.moves).toHaveLength(next.kind ? 1 : 0);
    }
  });

  it('counts the open order too, but not the big one', () => {
    const open = [order('seel'), order('pikachu', [], { kind: 3, no: 0, moves: [], due: 13 })];
    expect(nextOrder(state({ delivered: done(2) }, open.slice(1)), SEED, DATA)!.order.kind).toBe(1);
    expect(nextOrder(state({ delivered: done(3) }, open), SEED, DATA)!.order.kind).toBeGreaterThan(
      0,
    );
    expect(nextOrder(state({}, open), SEED, DATA)!.order.kind).toBe(0);
  });

  it('comes with a note that proves it and everything before', () => {
    const before = state({ delivered: done(4) }, [order('pikachu', ['wish'])]);
    const next = nextOrder(before, SEED, DATA)!;
    const after = { ...before, orders: [...before.orders, next.order], note: next.note };
    expect(prove(after.note, factsOf(after), DATA)).not.toBeNull();
    expect([...certainOf(after)].sort()).toEqual([1, 4]);
    expect(next.order).toMatchObject({ no: 4, from: 1 });
    // One or two weeks more than the plan needs.
    const { ends } = prove(after.note, factsOf(after), DATA)!;
    const end = ends[after.note.plans.findIndex(({ no }) => no === 4)]!;
    expect(next.order.due - 1 - end).toBeGreaterThanOrEqual(1);
    expect(next.order.due).toBeLessThanOrEqual(13);
  });

  it('is never for a line that is already wanted', () => {
    const open = [order('pikachu', ['wish'])];
    for (let i = 0; i < 30; i++)
      expect(nextOrder(state({}, open), SEED + i, DATA)!.order.dex).not.toBe(dexOf('pikachu'));
  });

  it('prefers lines that were not asked for lately and that nobody has yet', () => {
    const lines = ['pikachu', 'eevee', 'seel', 'squirtle'].map(dexOf);
    const recent = lines.slice(0, 3);
    for (let i = 0; i < 10; i++)
      expect(nextOrder(state({ recent }), SEED + i, DATA)!.order.dex).toBe(lines[3]);
    const ready = lines.map((dex, i) =>
      animal('pikachu', 'f', [], { dex, id: 20 + i, gen: 1, moves: [] }),
    );
    const own = running([...STABLE, ...ready.slice(0, 3)], [], { orderNo: 3 });
    for (let i = 0; i < 10; i++) expect(nextOrder(own, SEED + i, DATA)!.order.dex).toBe(lines[3]);
    // But better one of them than nobody.
    const all = running([...STABLE, ...ready], [], { orderNo: 3 });
    expect(nextOrder(all, SEED, DATA)).not.toBeNull();
  });

  it('is the same whoever was bought first', () => {
    const before = state({ delivered: done(3) });
    const other = { ...before, stable: [...STABLE].reverse() };
    for (let i = 0; i < 20; i++)
      expect(nextOrder(other, SEED + i, DATA)).toEqual(nextOrder(before, SEED + i, DATA));
  });

  it('is nobody after the last number that loads', () => {
    expect(nextOrder(state({ orderNo: MAX_ORDERS - 1 }), SEED, DATA)?.order.no).toBe(MAX_ORDERS);
    expect(nextOrder(state({ orderNo: MAX_ORDERS }), SEED, DATA)).toBeNull();
  });

  it('is nobody when nothing can be bred in time', () => {
    expect(nextOrder(state({ week: 13 }), SEED, DATA)).toBeNull();
    expect(nextOrder(running([FAMILY[0]], []), SEED, DATA)).toBeNull();
    expect(nextOrder(running([], []), SEED, DATA)).toBeNull();
  });

  it('is nobody when too much was searched already, and the note stays', () => {
    const before = state({ delivered: done(4) }, [order('pikachu', ['wish'])]);
    work.searches = MAX_SEARCHES;
    expect(nextOrder(before, SEED, DATA)).toBeNull();
    expect(welcome(before, SEED, DATA)).toBe(before);
  });
});

describe('filling the slots', () => {
  it('brings two clients with numbers in a row and remembers their lines', () => {
    const full = welcome(state(), SEED, DATA);
    expect(clientsOf(full).map(({ no }) => no)).toEqual([4, 5]);
    expect(full.orderNo).toBe(5);
    expect(full.recent).toEqual(full.orders.map(({ dex }) => dex));
    expect(new Set(full.recent).size).toBe(2);
    expect(welcome(full, SEED, DATA)).toBe(full);
  });

  it('leaves no order uncertain that its note could prove', () => {
    // The stable is full, so nothing can be laid until somebody takes an animal.
    const crowd = Array.from({ length: ROOM - 4 }, (_, i) =>
      animal('tauros', 'm', [], { id: 30 + i }),
    );
    const ready = animal('pikachu', 'f', [], { id: 29, gen: 1 });
    const waiting = running([...FAMILY, ready, ...crowd], [order('eevee')], { week: 10 });
    expect(certainOf(waiting).size).toBe(0);
    const met = welcome(waiting, SEED, DATA);
    expect(met.orders.map(({ dex }) => dex)).toEqual([dexOf('eevee'), dexOf('pikachu')]);
    expect([...certainOf(met)].sort()).toEqual([1, 2]);
  });

  it('remembers three lines, and brings nobody on the closing day', () => {
    expect(welcome(state({ recent: [1, 4, 7] }), SEED, DATA).recent).toHaveLength(3);
    const closing = state({ week: 13, phase: 'closing' });
    expect(welcome(closing, SEED, DATA)).toBe(closing);
  });
});

describe('what can be bred', () => {
  it('is sorted by move and line, with a real way each', () => {
    const singles = singleMoves(factsWith(STABLE, []), DATA, true)!;
    const keys = singles.map(({ moves, dex }) => moves[0]! * 10_000 + dex);
    expect(keys).toEqual([...keys].sort((a, b) => a - b));
    for (const { dex, moves, way } of singles) {
      expect(DATA.lines.get(dex)!.egg.has(moves[0]!)).toBe(true);
      expect(way.steps.at(-1)).toMatchObject({ t: 'breed', dex });
    }
  });

  it('gives up when it is too much work, but not for the start of a run', () => {
    const facts = factsWith(STABLE, []);
    work.searches = MAX_SEARCHES;
    expect(singleMoves(facts, DATA, true)).toBeNull();
    expect(singleMoves(facts, DATA, false)).not.toBeNull();
  });
});

describe('an animal from outside', () => {
  it('has a sex that its line can have, and knows only what it could learn', () => {
    const rng = new SeededRng('outside');
    const pool = poolOf(dexOf('seel'), DATA);
    for (let i = 0; i < 300; i++) {
      const sex = i % 2 ? 'f' : 'm';
      const one = drawAnimal(rng, i + 1, pool, sex);
      const line = DATA.lines.get(one.dex)!;
      expect(one).toMatchObject({ sex, gen: 0, judged: false, from: null });
      expect(line.rate).not.toBe(sex === 'f' ? 0 : 8);
      expect(line.rate).toBeGreaterThanOrEqual(0);
      for (const { id, links } of one.moves) {
        expect(line.level.has(id)).toBe(true);
        expect(links).toBe(1);
      }
    }
  });

  it('comes from no pool when the data has lost the bridge', () => {
    expect(poolOf(99_999, DATA)).toEqual([]);
  });
});
