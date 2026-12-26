import { streamRng } from '../../../core/utils/rng';
import { DITTO } from './compat';
import { MAX_SEARCHES } from './draw';
import { DATA, FAMILY, animal, dexOf, moveId, order, running } from './hatchery.testing';
import { reduce } from './reduce';
import { work } from './solver';
import { clientsOf } from './stable';
import { drawVisitors, visitorReason } from './visitors';
import type { HatcheryState } from './types';

const SEED = 'hatchery:2027-01-15';
/** Full slots, so that visitors come for their moves. */
const ORDERS = [order('pikachu', [], { no: 1 }), order('eevee', [], { no: 2 })];
const state = (over: Partial<HatcheryState> = {}) =>
  running(FAMILY, ORDERS, { week: 2, money: 500, ...over });
const drawn = (over: Partial<HatcheryState>, n: number) =>
  drawVisitors(state(over), `${SEED}${n}`, DATA);
const many = (over: Partial<HatcheryState>, count = 200) =>
  Array.from({ length: count }, (_, i) => drawn(over, i).visitors);

beforeEach(() => {
  work.searches = 0;
});

describe('the visitors', () => {
  it('are two with numbers of their own, the same after a reload', () => {
    const { visitors, nextId } = drawn({}, 1);
    expect(visitors.map((one) => one!.id)).toEqual([4, 5]);
    expect(nextId).toBe(6);
    expect(drawn({}, 1).visitors).toEqual(visitors);
  });

  it('bring a new move much more often at the first place', () => {
    let useful = 0;
    let second = 0;
    for (let i = 0; i < 100; i++) {
      const now = drawn({}, i);
      if (visitorReason(now, 1, SEED, DATA)) second++;
      const reason = visitorReason(now, 0, SEED, DATA);
      if (reason?.why !== 'move') continue;
      useful++;
      expect(now.visitors[0]!.moves.map(({ id }) => id)).toContain(reason.move);
      expect(DATA.lines.get(reason.dex)!.egg.has(reason.move)).toBe(true);
      expect(now.stable.map(({ dex }) => dex)).toContain(reason.dex);
    }
    expect(useful).toBeGreaterThan(10 + 3 * second);
  });

  it('are a Ditto at the second place about every sixth time, from week 2 on', () => {
    const dittos = (over: Partial<HatcheryState>) =>
      many(over, 600).filter(([, second]) => second!.dex === DITTO).length;
    expect(dittos({ week: 1 })).toBe(0);
    expect(dittos({})).toBeGreaterThan(70);
    expect(dittos({})).toBeLessThan(130);
  });

  it('never bring a second Ditto, but then those who only fit one', () => {
    const stable = [...FAMILY, animal('ditto', 'n', [], { id: 9 })];
    const seconds = many({ stable, nextId: 10 }).map(([, second]) => second!);
    expect(seconds.filter(({ dex }) => dex === DITTO)).toEqual([]);
    const sexless = seconds.filter(({ sex }) => sex === 'n');
    expect(sexless.length).toBeGreaterThan(60);
    expect(sexless.length).toBeLessThan(140);
    expect(many({}).every(([, second]) => second!.dex === DITTO || second!.sex !== 'n')).toBe(true);
  });

  it('do not come when the data has lost the line of the run', () => {
    expect(drawn({ bridge: 1024 }, 1).visitors).toEqual([]);
  });
});

describe('why a visitor would help', () => {
  /** Two females and nobody for them, so no client comes. */
  const lonely = running([FAMILY[0], FAMILY[2]], [], { money: 500, nextId: 6 });
  const father = animal('meowth', 'm', ['fake-out'], { id: 5 });

  it('is the client who would come, and he does', () => {
    const now = { ...lonely, visitors: [father, null] };
    expect(visitorReason(now, 0, SEED, DATA)).toEqual({ why: 'client' });
    const bought = reduce(now, { t: 'buy', i: 0 }, SEED, DATA);
    expect(clientsOf(bought).length).toBeGreaterThan(0);
    expect(bought).toMatchObject({ money: 420, visitors: [null, null] });
  });

  it('is what the first one of a run without clients is chosen for', () => {
    const now = drawVisitors(lonely, SEED, DATA);
    expect(visitorReason(now, 0, SEED, DATA)).toEqual({ why: 'client' });
  });

  it('is a move for a line that is here', () => {
    const now = { ...state(), visitors: [null, father], nextId: 6 };
    // Pikachu ♀ is in the group Field too and can inherit Fake Out; Eevee cannot.
    expect(visitorReason(now, 1, SEED, DATA)).toEqual({
      why: 'move',
      move: moveId('fake-out'),
      dex: dexOf('pikachu'),
    });
    const stable = FAMILY.slice(1);
    expect(visitorReason({ ...now, stable }, 1, SEED, DATA)).toBeNull();
  });

  it('is nothing when somebody can learn the move already, or nobody stands there', () => {
    const seel = animal('seel', 'f', [], { id: 7 });
    const other = animal('meowth', 'f', [], { id: 6 });
    const now = {
      ...state({ stable: [...FAMILY, seel, other], nextId: 8 }),
      visitors: [father, null],
    };
    expect(visitorReason(now, 0, SEED, DATA)).toBeNull();
    expect(visitorReason(now, 1, SEED, DATA)).toBeNull();
  });

  it('needs as much work as buying, whatever was searched before', () => {
    work.searches = MAX_SEARCHES;
    const now = { ...lonely, visitors: [father, null] };
    expect(visitorReason(now, 0, SEED, DATA)).toEqual({ why: 'client' });
  });
});

it('draws from the stream of the week', () => {
  const week = (n: number) => streamRng(SEED, 'visitor', n).int(0, 1e9);
  expect(week(2)).not.toBe(week(3));
  expect(drawn({ week: 2 }, 1).visitors).not.toEqual(drawn({ week: 3 }, 1).visitors);
});
