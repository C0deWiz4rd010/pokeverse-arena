import { ROOM } from './check';
import { DITTO } from './compat';
import { DATA, FAMILY, animal, dexOf, moveId, order, running } from './hatchery.testing';
import { certainOf } from './note';
import { MAX_ORDERS } from './order';
import { reduce } from './reduce';
import { clientsOf } from './stable';
import { startHatchery, suggestion } from './start';
import { MAX_REV } from './state';
import type { HatcheryAction, HatcheryState } from './types';

const SEED = 'hatchery:free:1';
const WISH = moveId('wish');
const act = (state: HatcheryState, ...actions: HatcheryAction[]) =>
  actions.reduce((now, action) => reduce(now, action, SEED, DATA), state);
const isRefused = (state: HatcheryState, action: HatcheryAction) => act(state, action) === state;

const daughter = animal('pikachu', 'f', ['wish'], { id: 4, gen: 1, nature: 5 });
const EEVEE = order('eevee', ['wish'], { no: 1 });
const PIKACHU = order('pikachu', [], { no: 2 });
const state = (over: Partial<HatcheryState> = {}) =>
  running([...FAMILY, daughter], [EEVEE, PIKACHU], { money: 1000, ...over });

describe('choosing the animals', () => {
  const start = startHatchery(SEED, { weeks: 12 }, DATA);
  const ids = suggestion(start);

  it('starts week 1 with six of them, two clients and two visitors', () => {
    const run = act(start, { t: 'pick', ids });
    expect(run).toMatchObject({ phase: 'week', week: 1, rev: 1, offer: [] });
    expect(run.stable.map(({ id }) => id)).toEqual(ids);
    expect(clientsOf(run)).toHaveLength(2);
    expect(run.visitors).toHaveLength(2);
    expect(certainOf(run).size).toBe(3);
  });

  it('needs the full number of different animals that are on offer', () => {
    expect(isRefused(start, { t: 'pick', ids: ids.slice(1) })).toBe(true);
    expect(isRefused(start, { t: 'pick', ids: [...ids.slice(1), ids[1]!] })).toBe(true);
    expect(isRefused(start, { t: 'pick', ids: [...ids.slice(1), 77] })).toBe(true);
    expect(isRefused(start, { t: 'pick', ids: [...ids, 10] })).toBe(true);
  });

  it('does not start with fewer than two clients', () => {
    // All of one sex, so nobody can breed anything.
    const alone = { ...start, offer: start.offer.map((one) => ({ ...one, sex: 'f' as const })) };
    expect(isRefused(alone, { t: 'pick', ids })).toBe(true);
  });

  it('comes first, and only once', () => {
    expect(isRefused(start, { t: 'endWeek' })).toBe(true);
    expect(isRefused(act(start, { t: 'pick', ids }), { t: 'pick', ids })).toBe(true);
  });
});

describe('the places', () => {
  it('take animals of the stable, change seats and get empty again', () => {
    const both = act(state(), { t: 'place', at: 0, id: 1 }, { t: 'place', at: 1, id: 2 });
    expect(both.places).toEqual([1, 2, null]);
    expect(act(both, { t: 'place', at: 0, id: 2 }).places).toEqual([2, 1, null]);
    expect(act(both, { t: 'place', at: 0, id: 3 }).places).toEqual([3, 2, null]);
    expect(act(both, { t: 'place', at: 0, id: null }).places).toEqual([null, 2, null]);
  });

  it('refuse a stranger, a place not bought and what is so already', () => {
    expect(isRefused(state(), { t: 'place', at: 0, id: 99 })).toBe(true);
    expect(isRefused(state(), { t: 'place', at: 2, id: 1 })).toBe(true);
    expect(isRefused(state(), { t: 'place', at: 0, id: null })).toBe(true);
    const three = act(state(), { t: 'upgrade', what: 'third' }, { t: 'place', at: 2, id: 1 });
    expect(three.places).toEqual([null, null, 1]);
  });

  it('end the training of whoever sits down', () => {
    const learning = act(state(), { t: 'train', id: 3, move: 28 });
    expect(act(learning, { t: 'place', at: 0, id: 1 }).train).toEqual([3, 28]);
    expect(act(learning, { t: 'place', at: 0, id: 3 }).train).toBeNull();
  });
});

describe('the items', () => {
  const rich = act(state(), { t: 'upgrade', what: 'bracer' });

  it('are one for an animal: the second puts the first away', () => {
    const stone = act(rich, { t: 'hold', item: 'everstone', id: 1 });
    expect(stone.items).toEqual({ everstone: 1, bracer: null });
    const bracer = act(stone, { t: 'hold', item: 'bracer', id: 1, stat: 4 });
    expect(bracer.items).toEqual({ everstone: null, bracer: 1 });
    expect(bracer.bracerStat).toBe(4);
    expect(act(bracer, { t: 'hold', item: 'everstone', id: 2 }).items).toEqual({
      everstone: 2,
      bracer: 1,
    });
  });

  it('change the value of the Power Bracer without moving it', () => {
    const bracer = act(rich, { t: 'hold', item: 'bracer', id: 1, stat: 4 });
    expect(act(bracer, { t: 'hold', item: 'bracer', id: 1, stat: 2 }).bracerStat).toBe(2);
    expect(isRefused(bracer, { t: 'hold', item: 'bracer', id: 1 })).toBe(true);
    // The value of the Everstone does not exist.
    expect(act(bracer, { t: 'hold', item: 'everstone', id: 2, stat: 1 }).bracerStat).toBe(4);
  });

  it('must be bought, and need an animal that is there', () => {
    expect(isRefused(state(), { t: 'hold', item: 'bracer', id: 1 })).toBe(true);
    expect(isRefused(state(), { t: 'hold', item: 'everstone', id: 99 })).toBe(true);
    expect(isRefused(state(), { t: 'hold', item: 'everstone', id: null })).toBe(true);
    const held = act(state(), { t: 'hold', item: 'everstone', id: 1 });
    expect(act(held, { t: 'hold', item: 'everstone', id: null }).items.everstone).toBeNull();
  });
});

describe('the training', () => {
  it('teaches a move of the line to one animal a week', () => {
    const learning = act(state(), { t: 'train', id: 3, move: 28 });
    expect(learning.train).toEqual([3, 28]);
    expect(act(learning, { t: 'train', id: null, move: 0 }).train).toBeNull();
    const later = act(learning, { t: 'endWeek' });
    expect(later.stable[2]!.moves).toEqual([{ id: 28, links: 1 }]);
    expect(later.train).toBeNull();
  });

  it('refuses a move nobody teaches, a known one, and whoever sits in the nest', () => {
    expect(isRefused(state(), { t: 'train', id: 3, move: WISH })).toBe(true);
    expect(isRefused(state(), { t: 'train', id: 2, move: WISH })).toBe(true);
    expect(isRefused(state(), { t: 'train', id: 99, move: 28 })).toBe(true);
    expect(isRefused(state(), { t: 'train', id: null, move: 28 })).toBe(true);
    const seated = act(state(), { t: 'place', at: 0, id: 3 });
    expect(isRefused(seated, { t: 'train', id: 3, move: 28 })).toBe(true);
    const learning = act(state(), { t: 'train', id: 3, move: 28 });
    expect(isRefused(learning, { t: 'train', id: 3, move: 28 })).toBe(true);
    const ditto = state({ stable: [...FAMILY, animal('ditto', 'n', [], { id: 4 })] });
    expect(isRefused(ditto, { t: 'train', id: 4, move: 28 })).toBe(true);
  });
});

describe('a delivery', () => {
  it('pays points and Taler, takes the animal and brings the next client', () => {
    const seated = act(
      state(),
      { t: 'place', at: 0, id: 4 },
      { t: 'hold', item: 'everstone', id: 4 },
    );
    const after = act(seated, { t: 'deliver', no: 2, id: 4 });
    // The line, and the nature the client likes.
    expect(after).toMatchObject({ points: 140, money: 1140 });
    expect(after.stable.map(({ id }) => id)).toEqual([1, 2, 3]);
    expect(after.places).toEqual([null, null, null]);
    expect(after.items.everstone).toBeNull();
    expect(after.delivered).toEqual([
      { order: PIKACHU, animal: { ...daughter, judged: true }, points: 140 },
    ]);
    expect(after.orders.map(({ no }) => no)).toEqual([1, 3]);
  });

  it('wants an open order and an animal that hatched here and fits', () => {
    expect(isRefused(state(), { t: 'deliver', no: 2, id: 1 })).toBe(true);
    expect(isRefused(state(), { t: 'deliver', no: 1, id: 4 })).toBe(true);
    expect(isRefused(state(), { t: 'deliver', no: 9, id: 4 })).toBe(true);
    expect(isRefused(state(), { t: 'deliver', no: 2, id: 99 })).toBe(true);
  });

  it('is still possible on the closing day, but nobody new comes', () => {
    const closing = state({ phase: 'closing', week: 13 });
    const after = act(closing, { t: 'deliver', no: 2, id: 4 });
    expect(after.points).toBe(140);
    expect(after.orders.map(({ no }) => no)).toEqual([1]);
  });
});

describe('selling and forgetting', () => {
  it('pays 30 for whoever has nothing to do', () => {
    const after = act(state({ pairs: [[1, 2, 'f']] }), { t: 'sell', id: 2 });
    // Togetic was the only male, so it stays.
    expect(after.stable).toHaveLength(4);
    const more = state({ stable: [...FAMILY, daughter, animal('plusle', 'm', [], { id: 5 })] });
    const sold = act({ ...more, nextId: 6, pairs: [[1, 2, 'f']] }, { t: 'sell', id: 2 });
    expect(sold.money).toBe(1030);
    expect(sold.stable.map(({ id }) => id)).toEqual([1, 3, 4, 5]);
    expect(sold.pairs).toEqual([]);
  });

  it('never takes the last pair, nor one that sits in the nest or learns', () => {
    expect(isRefused(state(), { t: 'sell', id: 2 })).toBe(true);
    expect(isRefused(act(state(), { t: 'place', at: 0, id: 4 }), { t: 'sell', id: 4 })).toBe(true);
    const learning = act(state(), { t: 'train', id: 3, move: 28 });
    expect(isRefused(learning, { t: 'sell', id: 3 })).toBe(true);
    expect(isRefused(state(), { t: 'sell', id: 99 })).toBe(true);
    // Without any pair nobody is the last one.
    const lonely = running([FAMILY[0], FAMILY[2]], []);
    expect(act(lonely, { t: 'sell', id: 3 }).stable).toHaveLength(1);
  });

  it('takes one move out of the head of an animal', () => {
    expect(act(state(), { t: 'forget', id: 4, move: WISH }).stable[3]!.moves).toEqual([]);
    expect(isRefused(state(), { t: 'forget', id: 1, move: WISH })).toBe(true);
    expect(isRefused(state(), { t: 'forget', id: 99, move: WISH })).toBe(true);
  });
});

describe('the shop', () => {
  const seel = animal('seel', 'm', [], { id: 5 });
  const ditto = animal('ditto', 'n', [], { id: 6 });
  const shop = (over: Partial<HatcheryState> = {}) =>
    state({ visitors: [seel, ditto], nextId: 7, ...over });

  it('sells the visitors, each once', () => {
    const one = act(shop(), { t: 'buy', i: 0 });
    expect(one).toMatchObject({ money: 920, visitors: [null, ditto] });
    expect(one.stable.at(-1)).toEqual(seel);
    expect(isRefused(one, { t: 'buy', i: 0 })).toBe(true);
    expect(act(one, { t: 'buy', i: 1 }).money).toBe(770);
  });

  it('wants enough Taler and room', () => {
    expect(isRefused(shop({ money: 79 }), { t: 'buy', i: 0 })).toBe(true);
    expect(isRefused(shop({ money: 149 }), { t: 'buy', i: 1 })).toBe(true);
    const crowd = Array.from({ length: ROOM - 4 }, (_, i) =>
      animal('tauros', 'm', [], { id: 20 + i }),
    );
    const full = shop({ stable: [...FAMILY, daughter, ...crowd], nextId: 60 });
    expect(isRefused(full, { t: 'buy', i: 0 })).toBe(true);
  });

  it('sells every upgrade once', () => {
    const all = act(
      shop(),
      { t: 'upgrade', what: 'third' },
      { t: 'upgrade', what: 'incubator' },
      { t: 'upgrade', what: 'bracer' },
    );
    expect(all).toMatchObject({
      money: 330,
      owned: { third: true, incubator: true, bracer: true },
    });
    expect(isRefused(all, { t: 'upgrade', what: 'third' })).toBe(true);
    expect(isRefused(shop({ money: 249 }), { t: 'upgrade', what: 'incubator' })).toBe(true);
  });

  it('makes an order certain with the incubator', () => {
    const late = running(FAMILY, [order('eevee', ['wish'], { due: 5 })], { money: 300 });
    expect(certainOf(late).size).toBe(0);
    expect(certainOf(act(late, { t: 'upgrade', what: 'incubator' })).has(1)).toBe(true);
  });

  it('has a judge who shows the six values once', () => {
    const seen = act(shop(), { t: 'judge', id: 1 });
    expect(seen.money).toBe(970);
    expect(seen.stable[0]!.judged).toBe(true);
    expect(isRefused(seen, { t: 'judge', id: 1 })).toBe(true);
    expect(isRefused(shop({ money: 29 }), { t: 'judge', id: 1 })).toBe(true);
    expect(isRefused(shop(), { t: 'judge', id: 99 })).toBe(true);
  });
});

describe('sending a client away', () => {
  const never = order('eevee', ['fake-tears'], { no: 1 });

  it('works when the order is impossible, and somebody else comes', () => {
    const stuck = running(FAMILY, [never, PIKACHU]);
    const after = act(stuck, { t: 'dismiss', no: 1 });
    expect(after.orders.map(({ no }) => no)).toEqual([2, 3]);
    expect(after.missed).toBe(0);
  });

  it('does not work for an order that is possible, for the big one or for nobody', () => {
    expect(isRefused(state(), { t: 'dismiss', no: 1 })).toBe(true);
    const big = order('eevee', ['fake-tears', 'wish'], { no: 0, kind: 3 });
    expect(isRefused(running(FAMILY, [big]), { t: 'dismiss', no: 0 })).toBe(true);
    expect(isRefused(state(), { t: 'dismiss', no: 9 })).toBe(true);
  });
});

describe('the tips', () => {
  it('are counted until the big order is done', () => {
    const big = order('eevee', ['wish'], { no: 0, kind: 3 });
    expect(act(running(FAMILY, [big]), { t: 'tip' }, { t: 'tip' }).tips).toBe(2);
    expect(isRefused(state(), { t: 'tip' })).toBe(true);
  });

  it('are counted on the closing day too, as long as the big order is open', () => {
    const last = { week: 13, phase: 'closing' } as const;
    const big = order('pikachu', ['wish'], { no: 0, kind: 3 });
    expect(act(running(FAMILY, [big], last), { t: 'tip' }).tips).toBe(1);
    expect(isRefused(running(FAMILY, [], last), { t: 'tip' })).toBe(true);
  });
});

describe('the end of a week', () => {
  it('brings new clients and visitors, and says so', () => {
    const quiet = running(FAMILY, [PIKACHU]);
    const after = act(quiet, { t: 'endWeek' });
    expect(after.week).toBe(2);
    expect(after.last?.came).toEqual([3]);
    expect(after.visitors.map((one) => one!.id)).toEqual([4, 5]);
  });

  it('uses the natures of the hatched as soon as everybody sees them', () => {
    const big = order('pikachu', ['wish'], { no: 0, kind: 3, nature: 7, due: 3 });
    const egg = { ...daughter, nature: 7, left: 1, sure: false };
    const waiting = running(FAMILY.slice(2), [big], { eggs: [egg], nextId: 5 });
    expect(certainOf(waiting).size).toBe(0);
    expect(certainOf(act(waiting, { t: 'endWeek' })).has(0)).toBe(true);
  });

  it('empties the nest and the shop on the closing day', () => {
    const last = state({ week: 12, places: [1, 2, null], items: { everstone: 1, bracer: null } });
    expect(act(last, { t: 'endWeek' })).toMatchObject({
      phase: 'closing',
      week: 13,
      places: [null, null, null],
      items: { everstone: null, bracer: null },
      visitors: [],
    });
  });
});

describe('the closing day', () => {
  const closing = state({ phase: 'closing', week: 13 });

  it('has an heir, who hatched here; the same press again takes that back', () => {
    const chosen = act(closing, { t: 'heir', id: 4 });
    expect(chosen.heir).toBe(4);
    expect(act(chosen, { t: 'heir', id: 4 }).heir).toBeNull();
    expect(isRefused(closing, { t: 'heir', id: 1 })).toBe(true);
    expect(isRefused(closing, { t: 'heir', id: 99 })).toBe(true);
    // Who is delivered leaves for good.
    expect(act(chosen, { t: 'deliver', no: 2, id: 4 }).heir).toBeNull();
  });

  it('has no heir in the daily run', () => {
    const daily = state({ phase: 'closing', week: 7, weeks: 6 });
    expect(isRefused(daily, { t: 'heir', id: 4 })).toBe(true);
  });

  it('ends the run, and open orders are missed', () => {
    expect(act(closing, { t: 'finish' })).toMatchObject({ phase: 'end', closed: true, missed: 2 });
    expect(isRefused(state(), { t: 'finish' })).toBe(true);
    // More than that would not load.
    const many = act({ ...closing, missed: MAX_ORDERS }, { t: 'finish' });
    expect(many.missed).toBe(MAX_ORDERS);
  });

  it('allows nothing else', () => {
    for (const action of [
      { t: 'endWeek' },
      { t: 'place', at: 0, id: 1 },
      { t: 'sell', id: 4 },
      { t: 'forget', id: 4, move: WISH },
      { t: 'upgrade', what: 'third' },
      { t: 'tip' },
    ] as const)
      expect(isRefused(closing, action)).toBe(true);
  });
});

describe('giving up', () => {
  it('is always possible, and the run is not closed', () => {
    const start = startHatchery(SEED, { weeks: 12 }, DATA);
    for (const one of [start, state(), state({ phase: 'closing', week: 13 })])
      expect(act(one, { t: 'end' })).toMatchObject({ phase: 'end', closed: false });
    expect(isRefused(act(state(), { t: 'end' }), { t: 'end' })).toBe(true);
  });

  it('is all that is left when the data has lost a line or a move', () => {
    const lost = state({ stable: [...FAMILY, { ...daughter, moves: [{ id: 99_998, links: 1 }] }] });
    expect(isRefused(lost, { t: 'endWeek' })).toBe(true);
    expect(act(lost, { t: 'end' }).phase).toBe('end');
    const baby = state({ stable: [...FAMILY, { ...daughter, dex: 172 }] });
    expect(isRefused(baby, { t: 'endWeek' })).toBe(true);
  });
});

it('counts every accepted action, but never beyond what loads', () => {
  expect(act(state(), { t: 'judge', id: 1 }, { t: 'judge', id: 99 }).rev).toBe(1);
  expect(act(state({ rev: MAX_REV }), { t: 'judge', id: 1 }).rev).toBe(MAX_REV);
});

it('does not act on a note that proves nothing', () => {
  const good = state();
  const wrong = { ...good, note: { plans: good.note!.plans, rows: [] } };
  const after = act(wrong, { t: 'judge', id: 1 });
  expect(certainOf(after)).toEqual(certainOf(good));
  expect(after.note!.rows.length).toBeGreaterThan(0);
});

it('knows Ditto by its number', () => {
  expect(dexOf('ditto')).toBe(DITTO);
});
