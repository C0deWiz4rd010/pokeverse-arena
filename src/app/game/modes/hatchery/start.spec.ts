import { prove, certainOf, factsOf, orderState } from './note';
import { DATA, animal, dexOf, moveId } from './hatchery.testing';
import { reduce } from './reduce';
import { clientsOf } from './stable';
import { GIFTS, begin, drawStart, pickSize, previewPick, startHatchery, suggestion } from './start';
import type { Animal, HatcheryState } from './types';

const free = (n: number, level = 0) =>
  startHatchery(`hatchery:free:${n}`, { weeks: 12, level }, DATA);
const daily = (day: string) => startHatchery(`hatchery:${day}`, { weeks: 6 }, DATA);
const DAYS = Array.from({ length: 28 }, (_, i) => `2027-02-${String(i + 1).padStart(2, '0')}`);
const bigOf = (state: HatcheryState) => state.orders.find(({ kind }) => kind === 3)!;

describe('a free run', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('%i offers ten animals and a big order for them', (n) => {
    const state = free(n);
    expect(state).toMatchObject({ phase: 'pick', week: 1, money: 100, stable: [], visitors: [] });
    expect(state.offer).toHaveLength(10);
    const [bridge] = state.offer;
    expect(bridge).toMatchObject({ dex: state.bridge, sex: 'f', id: 1 });
    expect(DATA.lines.get(bridge!.dex)!.groups).toHaveLength(2);
    // Male and female in turn, so there is always a pair.
    expect(state.offer.map(({ sex }) => sex).join('')).toBe('fmfmfmfmfm');
    for (const { dex, moves } of state.offer) {
      expect(DATA.lines.get(dex)!.mask & DATA.lines.get(state.bridge)!.mask).not.toBe(0);
      for (const { id } of moves) expect(DATA.lines.get(dex)!.level.has(id)).toBe(true);
    }
    const big = bigOf(state);
    expect(big).toMatchObject({ no: 0, due: 13 });
    expect(big.moves).toHaveLength(2);
    const steps = state.note!.plans[0]!.steps;
    expect(steps.filter(({ t }) => t === 'breed').length).toBeGreaterThanOrEqual(3);
    const { ends } = prove(state.note!, factsOf({ ...state, stable: state.offer }), DATA)!;
    expect(ends[0]).toBeGreaterThanOrEqual(4);
    expect(ends[0]).toBeLessThanOrEqual(8);
  });

  it('suggests six with which the big order is certain and two clients come', () => {
    for (let n = 1; n <= 20; n++) {
      const state = free(n);
      const ids = suggestion(state);
      expect(new Set(ids).size).toBe(6);
      const run = begin(state, ids, `hatchery:free:${n}`, DATA);
      expect(clientsOf(run)).toHaveLength(2);
      expect([...certainOf(run)].sort()).toEqual([0, 1, 2]);
      expect(previewPick(state, ids, `hatchery:free:${n}`, DATA)).toEqual({
        big: 'certain',
        clients: 2,
      });
    }
  });

  it('says what a poor choice means', () => {
    const state = free(1);
    expect(previewPick(state, [], 'hatchery:free:1', DATA)).toEqual({ big: 'none', clients: 0 });
    expect(previewPick(state, [1], 'hatchery:free:1', DATA).clients).toBe(0);
  });

  it('is the same for the same seed', () => {
    expect(free(3)).toEqual(free(3));
    expect(free(3)).not.toEqual(free(4));
  });
});

describe('the gifts of the reputation', () => {
  it('put more animals on offer and change nothing else of a try', () => {
    const [plain, more, most] = [0, GIFTS.offer, GIFTS.offerMore].map(
      (level) => drawStart('gifts', firstTry(), 12, level, DATA)!,
    );
    expect(more!.offer).toHaveLength(11);
    expect(most!.offer).toHaveLength(12);
    expect(more!.offer.slice(0, 10)).toEqual(plain!.offer);
    expect(more!.big).toEqual(plain!.big);
    expect(most!.offer.slice(0, 11)).toEqual(more!.offer);
  });

  const firstTry = () => {
    for (let t = 0; ; t++) if (drawStart('gifts', t, 12, 0, DATA)) return t;
  };

  it('bring money, a seventh animal and the Power Bracer', () => {
    expect(free(1, 1).money).toBe(100);
    expect(free(1, 2).money).toBe(150);
    expect([2, 3].map((level) => pickSize({ level }))).toEqual([6, 7]);
    expect(suggestion(free(1, 3))).toHaveLength(7);
    expect(free(1, 4).owned.bracer).toBe(false);
    expect(free(1, 5).owned).toEqual({ third: false, incubator: false, bracer: true });
  });

  it('let the heir wait in the stable, with a number of its own', () => {
    const heir = animal('eevee', 'f', ['wish'], { id: 1, judged: true });
    const state = startHatchery('hatchery:free:1', { weeks: 12, level: 1, heir }, DATA);
    expect(state.stable).toEqual([{ ...heir, id: 12 }]);
    expect(state.nextId).toBe(13);
    const run = begin(state, suggestion(state), 'hatchery:free:1', DATA);
    expect(run.stable).toHaveLength(7);
    expect(clientsOf(run)).toHaveLength(2);
  });

  it('take an heir only as far as the data still know it, so that the run can be played', () => {
    const seed = 'hatchery:free:1';
    const startWith = (over: Partial<Animal>) => {
      const heir = animal('eevee', 'f', ['wish'], { id: 1, ...over });
      const state = startHatchery(seed, { weeks: 12, heir }, DATA);
      const run = reduce(state, { t: 'pick', ids: suggestion(state) }, seed, DATA);
      expect(run.phase).toBe('week');
      return state.stable;
    };
    // Raichu is no line, and a move with this number does not exist.
    expect(startWith({ dex: 26 })).toEqual([]);
    const known = { id: moveId('wish'), links: 1 };
    expect(startWith({ moves: [{ id: 99_998, links: 1 }, known] })[0]!.moves).toEqual([known]);
  });
});

describe('the daily run', () => {
  it('begins at once, with the same six animals and three certain orders for everybody', () => {
    for (const day of DAYS) {
      const state = daily(day);
      expect(state).toMatchObject({ phase: 'week', week: 1, weeks: 6, money: 100, offer: [] });
      expect(state.stable).toHaveLength(6);
      expect(state.visitors).toHaveLength(2);
      expect([...certainOf(state)].sort(), day).toEqual([0, 1, 2]);
      expect(orderState(state, bigOf(state).no, DATA)).toBe('certain');
    }
    expect(daily(DAYS[0]!)).toEqual(daily(DAYS[0]!));
  });

  it('takes neither gifts nor an heir', () => {
    const heir = animal('eevee', 'f', [], { dex: dexOf('eevee') });
    const seed = 'hatchery:2027-02-01';
    expect(startHatchery(seed, { weeks: 6, level: 5, heir }, DATA)).toEqual(daily('2027-02-01'));
  });
});
