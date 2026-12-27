import { ROOM } from './check';
import { DATA, FAMILY, animal, dexOf, moveId, order, running } from './hatchery.testing';
import { certainOf } from './note';
import { reduce } from './reduce';
import { startHatchery } from './start';
import type { Animal, HatcheryAction, HatcheryState } from './types';
import { advance, breaks, forecast } from './week';

const SEED = 'hatchery:2027-01-15';
const WISH = moveId('wish');
const nest = (a: number | null, b: number | null, c: number | null = null) =>
  ({ places: [a, b, c] }) as const;
const pressed = (state: HatcheryState, ...actions: HatcheryAction[]) =>
  actions.reduce((now, action) => reduce(now, action, SEED, DATA), state);
const END = { t: 'endWeek' } as const;

describe('the end of a week', () => {
  const start = running(FAMILY, [], nest(1, 2));

  it('lays an egg, which hatches after its weeks', () => {
    const { state, open } = advance(start, SEED, DATA);
    expect(open).toBe(1);
    expect(state).toMatchObject({ week: 2, phase: 'week', eggNo: 2, nextId: 5, eggs: [] });
    // Pikachu hatches in the week in which it is laid.
    const child = state.stable.at(-1)!;
    expect(child).toMatchObject({ id: 4, dex: dexOf('pikachu'), gen: 1, from: [25, 176] });
    expect(child).not.toHaveProperty('left');
    expect(child).not.toHaveProperty('sure');
    expect(state.last).toEqual({
      laid: [4],
      hatched: [4],
      learnt: null,
      gone: [],
      came: [],
      full: false,
    });
    expect(state.pairs).toEqual([[1, 2, child.sex]]);
  });

  it('remembers who hatched, however they leave, and the chain they hatched with', () => {
    const pikachu = dexOf('pikachu');
    expect(start.born).toEqual({ chain: 0, dex: [], shiny: [] });
    const first = pressed(start, END);
    const child = first.stable.at(-1)!;
    // Togetic has passed Wish on over one line.
    expect(first.born).toEqual({ chain: 2, dex: [pikachu], shiny: [] });
    const poorer = pressed(first, { t: 'forget', id: child.id, move: WISH });
    expect(poorer.stable.at(-1)!.moves).toEqual([]);
    expect(poorer.born).toBe(first.born);
    const sold = pressed(first, { t: 'sell', id: child.id });
    expect(sold.stable).toHaveLength(FAMILY.length);
    // A sibling adds nothing new.
    expect(pressed(sold, END).born).toEqual(first.born);
    // A lesson is no chain, and a week without an egg changes nothing.
    const idle = pressed({ ...start, ...nest(null, null), train: [3, 28] }, END);
    expect(idle.born).toBe(start.born);
  });

  it('remembers a shiny one as such', () => {
    const egg = {
      ...animal('eevee', 'f', [], { id: 9, gen: 1, shiny: true }),
      left: 1,
      sure: false,
    };
    const { state } = advance({ ...start, ...nest(null, null), eggs: [egg] }, SEED, DATA);
    expect(state.born).toEqual({ chain: 0, dex: [dexOf('eevee')], shiny: [dexOf('eevee')] });
  });

  it('gives siblings the other sex, and needs no luck then', () => {
    const first = advance(start, SEED, DATA).state;
    const second = advance(first, SEED, DATA);
    expect(second.open).toBe(0);
    const [a, b] = second.state.stable.slice(-2);
    expect(new Set([a!.sex, b!.sex]).size).toBe(2);
  });

  it('takes the sexes it is told, for the forecast', () => {
    for (const sex of ['f', 'm'] as const)
      expect(advance(start, SEED, DATA, [sex]).state.stable.at(-1)!.sex).toBe(sex);
  });

  it('lets the trainee learn, and only for this week', () => {
    const { state } = advance({ ...start, train: [3, 28], ...nest(null, null) }, SEED, DATA);
    expect(state.stable[2]!.moves).toEqual([{ id: 28, links: 1 }]);
    expect(state.train).toBeNull();
    expect(state.last?.learnt).toEqual([3, 28]);
  });

  it('takes away the orders whose week is over, without a penalty', () => {
    const old = order('pikachu', [], { due: 1 });
    const { state } = advance(running(FAMILY, [old]), SEED, DATA);
    expect(state).toMatchObject({ orders: [], missed: 1, points: 0, last: { gone: [1] } });
  });

  it('lays nothing in a full stable and says so', () => {
    const crowd = Array.from({ length: ROOM - 3 }, (_, i) =>
      animal('tauros', 'm', [], { id: 10 + i }),
    );
    const { state } = advance(running([...FAMILY, ...crowd], [], nest(1, 2)), SEED, DATA);
    expect(state.stable).toHaveLength(ROOM);
    expect(state.last).toMatchObject({ laid: [], full: true });
  });

  it('lays twice with three places, and the one in the middle is a parent of both', () => {
    const father = animal('pikachu', 'm', [], { id: 6, nature: 9 });
    const three = running([FAMILY[0], FAMILY[2], father], [], {
      ...nest(1, 6, 3),
      items: { everstone: 6, bracer: null },
      owned: { third: true, incubator: false, bracer: false },
    });
    const { state, open } = advance(three, SEED, DATA);
    expect(open).toBe(2);
    expect(state.last?.laid).toHaveLength(2);
    const children = [...state.stable.slice(3), ...state.eggs];
    expect(children.map(({ dex }) => dex)).toEqual([25, 133]);
    // He holds the Everstone for both.
    expect(children.map(({ nature }) => nature)).toEqual([9, 9]);
    expect(state.eggs[0]!.sure).toBe(true);
  });

  it('gives the holder of the Power Bracer the say about its value', () => {
    const strong: Animal = { ...FAMILY[1], ivs: [1, 2, 3, 4, 31, 6] };
    const state = running([FAMILY[0], strong], [], {
      ...nest(1, 2),
      items: { everstone: null, bracer: 2 },
      bracerStat: 4,
    });
    for (let i = 0; i < 10; i++)
      expect(advance(state, `${SEED}${i}`, DATA).state.stable.at(-1)!.ivs[4]).toBe(31);
  });

  it('reaches the closing day after the last week', () => {
    expect(advance(running(FAMILY, [], { week: 12 }), SEED, DATA).state).toMatchObject({
      week: 13,
      phase: 'closing',
    });
  });

  it('does not use the nature of who has just hatched', () => {
    const big = order('pikachu', ['wish'], { no: 0, kind: 3, nature: 7, due: 2 });
    const egg = { ...animal('pikachu', 'f', ['wish'], { id: 9, gen: 1, nature: 7 }), left: 1 };
    const run = (sure: boolean) =>
      advance(
        running(FAMILY.slice(2), [big], { eggs: [{ ...egg, sure }], nextId: 10 }),
        SEED,
        DATA,
      );
    expect(certainOf(run(false).state).size).toBe(0);
    expect(certainOf(run(true).state).size).toBe(1);
  });
});

describe('the forecast', () => {
  /** Week 5; the last egg of Pikachu and Togetic was female, so the next one is the wanted male. */
  const later = (due: number, over: Partial<HatcheryState>) =>
    running(FAMILY, [order('eevee', ['wish'], { due })], {
      week: 5,
      pairs: [[1, 2, 'f']],
      ...over,
    });

  it('(a) keeps an order whose pair is in the nest, and asks about an empty one', () => {
    expect([...forecast(later(9, nest(1, 2)), DATA)]).toEqual([1]);
    expect(breaks(later(9, nest(1, 2)), END, DATA)).toEqual([]);
    expect(breaks(later(9, {}), END, DATA)).toEqual([1]);
  });

  it('(a) does not ask when a week is left over', () => {
    expect(breaks(later(10, {}), END, DATA)).toEqual([]);
  });

  it('(c) takes the egg of a second pair for a step of the note', () => {
    const state = later(9, {
      stable: [...FAMILY, animal('plusle', 'm', [], { id: 6 })],
      places: [6, 1, 2],
      owned: { third: true, incubator: false, bracer: false },
      nextId: 7,
    });
    expect(breaks(state, END, DATA)).toEqual([]);
    const after = advance(state, SEED, DATA).state;
    // The son of the second pair is there, and only he and Eevee are still needed.
    const son = after.stable.at(-1)!;
    expect(son).toMatchObject({ sex: 'm', moves: [{ id: WISH }] });
    expect(after.note?.plans[0]?.steps).toEqual([
      expect.objectContaining({ mother: { own: 3 }, father: { own: son.id } }),
    ]);
  });

  it('asks about an order that is ready but not delivered in its last week', () => {
    const ready = animal('pikachu', 'f', [], { id: 8, gen: 1 });
    const state = running([...FAMILY, ready], [order('pikachu', [], { due: 1 })]);
    expect([...certainOf(state)]).toEqual([1]);
    expect(breaks(state, END, DATA)).toEqual([1]);
  });

  it('has nothing to say on the closing day', () => {
    expect(breaks(running(FAMILY, [], { phase: 'closing', week: 13 }), END, DATA)).toEqual([]);
  });
});

describe('(b) what an action at once would break', () => {
  /** Week 6: Pikachu ♂ 10 with Wish has hatched, and he also fits the second order. */
  const son = animal('pikachu', 'm', ['wish'], { id: 10, gen: 1, nature: 3 });
  const state = (due: number) =>
    running(
      [...FAMILY, son],
      [order('eevee', ['wish'], { due }), order('pikachu', [], { no: 2, due: 9 })],
      { week: 6, pairs: [[1, 2, 'm']] },
    );
  const give = { t: 'deliver', no: 2, id: 10 } as const;
  const forget = { t: 'forget', id: 10, move: WISH } as const;
  const sell = { t: 'sell', id: 2 } as const;

  it('starts with both orders certain', () => {
    expect([...certainOf(state(9))].sort()).toEqual([1, 2]);
  });

  it('asks before the only son with Wish leaves or forgets it', () => {
    expect(breaks(state(9), give, DATA)).toEqual([1]);
    expect(breaks(state(9), forget, DATA)).toEqual([1]);
  });

  it('does not ask before his father is sold', () => {
    expect(breaks(state(9), sell, DATA)).toEqual([]);
  });

  it('does not ask when there is time for a brother', () => {
    expect(breaks(state(11), give, DATA)).toEqual([]);
    expect(breaks(state(11), forget, DATA)).toEqual([]);
  });

  it('asks for the right order when the newest animal is sold, whose number is free then', () => {
    const seed = 'hatchery:day1272';
    const start = startHatchery(seed, { weeks: 6 }, DATA);
    const newest = { t: 'sell', id: 6 } as const;
    // Order 2 needs animal 6 as a father.
    expect([...certainOf(start)].sort()).toEqual([0, 1, 2]);
    expect(breaks(start, newest, DATA)).toEqual([2]);
    expect([...certainOf(reduce(start, newest, seed, DATA))].sort()).toEqual([0, 1]);
  });

  it('never asks about what is only decided at the end of the week', () => {
    for (const action of [
      { t: 'place', at: 0, id: 1 },
      { t: 'hold', item: 'everstone', id: 1 },
      { t: 'train', id: 3, move: 28 },
      { t: 'tip' },
    ] as const)
      expect(breaks(state(9), action, DATA)).toEqual([]);
    // Refused anyway.
    expect(breaks(state(9), { t: 'sell', id: 99 }, DATA)).toEqual([]);
  });

  it('is what really happens', () => {
    const after = pressed(state(9), give);
    expect(certainOf(after).has(1)).toBe(false);
    expect(after.orders.some(({ no }) => no === 1)).toBe(true);
  });
});
