import { isCaught, flees, meetAt } from './encounter';
import { atCamp, canCamp, odds, reduce, seenAhead, startSafari } from './reduce';
import { isScared } from './risk';
import {
  BULBASAUR,
  CTX,
  EASY,
  MEWTWO,
  PIKACHU,
  SHIPPED,
  TINY,
  TRAITS,
  meeting,
  regionOf,
  seedWhere,
  stateOf,
} from './safari.testing';
import type { Catch, SafariAction, SafariState } from './types';

const act = (state: SafariState, action: SafariAction, seed = 'safari:free:test') =>
  reduce(state, action, seed, CTX);
const press = (
  state: SafariState,
  t: 'walk' | 'ball' | 'bait' | 'camp' | 'look' | 'end',
  seed?: string,
) => act(state, { t }, seed);

/** Two species: 176 points, worth 211 at camp. */
const BAG: readonly Catch[] = [
  { id: BULBASAUR, p: 88, a: 1 },
  { id: 4, p: 88, a: 1 },
];
/** A seed whose first ball at step 1 brings this for a chance of 36 % (Bulbasaur). */
const HIT = seedWhere((seed) => isCaught(seed, 1, 0, 36));
const MISS = seedWhere((seed) => !isCaught(seed, 1, 0, 36));
const SCARE = seedWhere((seed) => isScared(seed, 6, 100));
const QUIET = seedWhere((seed) => !isScared(seed, 6, 100));
/** Before step 6 with a full backpack and 10 % risk. */
const risky = (over: Partial<SafariState> = {}) =>
  stateOf({ walks: 5, steps: 20, unrest: 100, bag: BAG, ...over });

describe('the start', () => {
  it('is at camp in the first area, on its first way with species', () => {
    const state = startSafari('safari:2027-01-15', SHIPPED[1]!);
    expect(state).toMatchObject({
      region: 'johto',
      rank: 1,
      kit: 0,
      phase: 'trail',
      at: 0,
      steps: 30,
      balls: 20,
      bait: 4,
      looks: 0,
      unrest: 0,
    });
    expect(atCamp(state)).toBe(true);
    expect(canCamp(state)).toBe(false);
  });

  it('takes balls, bait and binoculars from rank and equipment', () => {
    const state = startSafari('a', TINY, 4, 6);
    expect(state).toMatchObject({ rank: 4, kit: 6, balls: 18, bait: 5, looks: 2 });
  });
});

describe('a step', () => {
  it('brings a meeting and raises the unrest by the rank', () => {
    const state = press(risky(), 'walk', QUIET);
    const spots = TINY.areas[0]!.ways.foot;
    expect(state).toMatchObject({ phase: 'meet', walks: 6, steps: 19, unrest: 120, rev: 1 });
    expect(state.meet).toEqual({ ...meetAt(QUIET, 6, spots), throws: 0, baited: false });
    expect(state.bag).toBe(BAG);
    expect(press(risky({ rank: 3 }), 'walk', QUIET).unrest).toBe(125);
  });

  it('leaves an open meeting', () => {
    const state = press(meeting(MEWTWO, { unrest: 0 }), 'walk');
    expect(state).toMatchObject({ phase: 'meet', walks: 2 });
    expect(state.meet?.throws).toBe(0);
  });

  it('is safe without unrest', () => {
    const seed = seedWhere((one) => isScared(one, 1, 20));
    expect(press(stateOf(), 'walk', seed).phase).toBe('meet');
  });

  it('can end in a scare: the backpack is lost, two more steps too, and it is quiet again', () => {
    const state = press(risky({ banked: 300 }), 'walk', SCARE);
    expect(state).toMatchObject({
      phase: 'trail',
      walks: 6,
      steps: 17,
      unrest: 0,
      scares: 1,
      banked: 300,
      bag: [],
      done: [],
      meet: null,
      last: { t: 'scare', id: 0, p: 211 },
    });
    expect(atCamp(state)).toBe(true);
  });

  it.each([1, 2, 3])('that scares with %i steps left ends the run', (steps) => {
    const state = press(risky({ steps, banked: 300 }), 'walk', SCARE);
    expect(state).toMatchObject({ phase: 'end', steps: 0, banked: 300, bag: [], done: [] });
    expect(state.last?.t).toBe('scare');
  });

  it('is refused without balls and without steps', () => {
    const noBalls = risky({ balls: 0 });
    expect(press(noBalls, 'walk')).toBe(noBalls);
    const noSteps = meeting(EASY, { steps: 0 });
    expect(press(noSteps, 'walk')).toBe(noSteps);
  });

  it('may be the last one and still bring a meeting', () => {
    const met = press(risky({ steps: 1 }), 'walk', QUIET);
    expect(met).toMatchObject({ phase: 'meet', steps: 0 });
    expect(press(met, 'camp')).toBe(met);
    // Leaving it is only possible by ending, and there are no steps for the way to camp.
    expect(press(met, 'end')).toMatchObject({ phase: 'end', banked: 105 });
  });
});

describe('a ball', () => {
  it('that hits fills the backpack and ends the meeting', () => {
    const state = press(meeting(BULBASAUR), 'ball', HIT);
    expect(state).toMatchObject({ phase: 'trail', balls: 19, meet: null });
    expect(state.bag).toEqual([{ id: BULBASAUR, p: 88, a: 1 }]);
    expect(state.last).toEqual({ t: 'caught', id: BULBASAUR, p: 88 });
  });

  it('brings half for a species of this run, but not for one that a scare took', () => {
    expect(press(meeting(BULBASAUR, { bag: BAG }), 'ball', HIT).last?.p).toBe(44);
    expect(press(meeting(BULBASAUR, { done: BAG }), 'ball', HIT).last?.p).toBe(44);
    const scared = press(risky(), 'walk', SCARE);
    expect(odds({ ...meeting(BULBASAUR), bag: scared.bag, done: scared.done }, TRAITS)).toEqual({
      chance: 36,
      points: 88,
    });
  });

  it('that misses costs only the ball, and the next one has its own luck', () => {
    const state = press(meeting(BULBASAUR), 'ball', MISS);
    expect(state).toMatchObject({ phase: 'meet', balls: 19, unrest: 20, steps: 20 });
    expect(state.meet?.throws).toBe(1);
    expect(state.last).toEqual({ t: 'missed', id: BULBASAUR, p: 0 });
    const seed = seedWhere((one) => !isCaught(one, 1, 0, 36) && isCaught(one, 1, 1, 36));
    expect(press(press(meeting(BULBASAUR), 'ball', seed), 'ball', seed).last?.t).toBe('caught');
  });

  it('can make it flee on ranks 4 and 5 only', () => {
    const seed = seedWhere((one) => !isCaught(one, 1, 0, 36) && flees(one, 1, 0, 10));
    for (const rank of [1, 2, 3] as const) {
      expect(press(meeting(BULBASAUR, { rank }), 'ball', seed).phase).toBe('meet');
    }
    for (const rank of [4, 5] as const) {
      expect(press(meeting(BULBASAUR, { rank }), 'ball', seed)).toMatchObject({
        phase: 'trail',
        meet: null,
        last: { t: 'fled', id: BULBASAUR },
      });
    }
  });

  it('ends the meeting when it was the last one, and the run too without steps', () => {
    const last = (steps: number) =>
      press(meeting(BULBASAUR, { balls: 1, bag: BAG, steps }), 'ball', MISS);
    expect(last(0)).toMatchObject({ phase: 'end', balls: 0, meet: null, banked: 105 });
    for (const steps of [1, 5]) {
      const state = last(steps);
      expect(state).toMatchObject({ phase: 'trail', balls: 0, meet: null, banked: 0 });
      expect(state.last?.t).toBe('missed');
      expect(press(state, 'walk')).toBe(state);
      expect(press(state, 'ball')).toBe(state);
    }
    expect(press(last(1), 'end').banked).toBe(105);
    expect(press(last(5), 'end').banked).toBe(211);
    expect(press(last(5), 'camp')).toMatchObject({ phase: 'trail', steps: 3, banked: 211 });
  });

  it('ends the run after the last step; the backpack counts half', () => {
    const state = press(meeting(BULBASAUR, { steps: 0 }), 'ball', HIT);
    expect(state).toMatchObject({ phase: 'end', banked: 48, bag: [], last: { t: 'caught' } });
    // Its species is safe all the same.
    expect(state.done).toEqual([{ id: BULBASAUR, p: 88, a: 1 }]);
  });

  it('is refused without a meeting', () => {
    const state = stateOf();
    expect(press(state, 'ball')).toBe(state);
  });
});

describe('a bait', () => {
  it('raises the chance once per meeting and costs unrest, the same on every rank', () => {
    for (const rank of [1, 5] as const) {
      const before = meeting(MEWTWO, { rank });
      expect(odds(before, TRAITS)?.chance).toBe(25);
      const state = press(before, 'bait');
      expect(state).toMatchObject({ bait: 3, unrest: 40, steps: 20, balls: 20 });
      expect(odds(state, TRAITS)?.chance).toBe(40);
      expect(press(state, 'bait')).toBe(state);
    }
  });

  it('is refused when the chance is 90 already, without a meeting and without baits', () => {
    for (const state of [meeting(EASY), stateOf(), meeting(MEWTWO, { bait: 0 })]) {
      expect(press(state, 'bait')).toBe(state);
    }
    expect(press(meeting(PIKACHU), 'bait').bait).toBe(3);
  });
});

describe('the camp', () => {
  it('makes the backpack safe and brings the unrest to 0', () => {
    const state = press(risky({ banked: 100 }), 'camp');
    expect(state).toMatchObject({
      phase: 'trail',
      steps: 18,
      camps: 1,
      unrest: 0,
      banked: 311,
      bag: [],
      last: { t: 'camp', id: 2, p: 211 },
    });
    expect(state.done).toEqual(BAG);
    expect(atCamp(state)).toBe(true);
  });

  it('leaves a meeting, and is allowed with an empty backpack while there is unrest', () => {
    const state = press(meeting(MEWTWO), 'camp');
    expect(state).toMatchObject({ phase: 'trail', meet: null, unrest: 0, banked: 0, steps: 18 });
    expect(press(state, 'camp')).toBe(state);
  });

  it('that takes the last steps ends the run and counts in full', () => {
    expect(press(risky({ steps: 2 }), 'camp')).toMatchObject({
      phase: 'end',
      steps: 0,
      banked: 211,
      camps: 1,
    });
  });

  it('needs 2 steps, or 1 for the first one with the shortcut', () => {
    const plain = risky({ steps: 1 });
    expect(press(plain, 'camp')).toBe(plain);
    expect(press(plain, 'end').banked).toBe(105);

    const trick = risky({ steps: 1, kit: 4 });
    expect(press(trick, 'camp')).toMatchObject({ phase: 'end', banked: 211 });
    expect(press(trick, 'end').banked).toBe(211);

    const second = risky({ steps: 1, kit: 4, camps: 1 });
    expect(press(second, 'camp')).toBe(second);
    expect(press(second, 'end').banked).toBe(105);
  });
});

describe('places and ways', () => {
  it('change the area at camp only', () => {
    for (const state of [risky(), meeting(EASY), stateOf({ unrest: 20 })]) {
      expect(act(state, { t: 'area', i: 1 })).toBe(state);
    }
    const start = stateOf({ way: 'rod' });
    expect(act(start, { t: 'area', i: 0 })).toBe(start);
    // Area 2 has no rod, so its first way is taken. A way it has would stay.
    expect(act(start, { t: 'area', i: 1 })).toMatchObject({ at: 1, way: 'foot', steps: 30 });
    expect(act(stateOf(), { t: 'area', i: 2 })).toMatchObject({ at: 2, way: 'foot' });
  });

  it('change the way at any time for free, and it counts from the next step', () => {
    const met = meeting(EASY, { unrest: 0 });
    const state = act(met, { t: 'way', way: 'rod' });
    expect(state).toMatchObject({ way: 'rod', steps: 20, phase: 'meet', meet: met.meet });
    expect([BULBASAUR, MEWTWO]).toContain(press(state, 'walk').meet?.id);
    expect(act(met, { t: 'way', way: 'surf' })).toBe(met);
    expect(act(met, { t: 'way', way: 'foot' })).toBe(met);
  });
});

describe('the binoculars', () => {
  it('show who then comes on every way', () => {
    const before = stateOf({ looks: 1, walks: 7, steps: 9 });
    expect(seenAhead(before, 'a', TINY.areas[0]!)).toEqual([]);
    const state = press(before, 'look', 'a');
    expect(state).toMatchObject({ looks: 0, lookAt: 8, steps: 9 });
    const seen = seenAhead(state, 'a', TINY.areas[0]!);
    expect(seen.map(({ way }) => way)).toEqual(['foot', 'rod']);
    for (const { way, id, level } of seen) {
      const there = way === state.way ? state : act(state, { t: 'way', way }, 'a');
      const met = press(there, 'walk', 'a');
      expect(met.meet).toMatchObject({ id, level });
      expect(met.lookAt).toBe(0);
    }
  });

  it('are refused when used up, when still open, and when no step can follow', () => {
    for (const over of [{ looks: 0 }, { looks: 2, lookAt: 1 }, { looks: 1, balls: 0 }]) {
      const state = stateOf(over);
      expect(press(state, 'look')).toBe(state);
    }
    const last = meeting(EASY, { looks: 1, steps: 0 });
    expect(press(last, 'look')).toBe(last);
  });
});

describe('the end', () => {
  it('is possible at any time and final', () => {
    for (const state of [stateOf(), risky(), meeting(EASY), risky({ balls: 0 })]) {
      const over = press(state, 'end');
      expect(over).toMatchObject({ phase: 'end', meet: null, bag: [], rev: 1 });
      const actions: SafariAction[] = [
        ...(['walk', 'ball', 'bait', 'camp', 'look', 'end'] as const).map((t) => ({ t })),
        { t: 'area', i: 1 },
        { t: 'way', way: 'rod' },
      ];
      for (const action of actions) expect(act(over, action)).toBe(over);
    }
  });

  it('is all that is left when an area is gone, and then counts in full', () => {
    const ctx = { ...CTX, region: regionOf(TINY.areas[0]!, TINY.areas[1]!) };
    const state = risky({ steps: 1 });
    for (const action of [{ t: 'walk' }, { t: 'camp' }, { t: 'area', i: 1 }] as const) {
      expect(reduce(state, action, 'a', ctx)).toBe(state);
    }
    expect(reduce(state, { t: 'end' }, 'a', ctx)).toMatchObject({ phase: 'end', banked: 211 });
  });

  it('is all that is left without the data of the region, at the usual price', () => {
    for (const region of [null, SHIPPED[0]!]) {
      const ctx = { ...CTX, region };
      const state = risky({ steps: 1 });
      expect(reduce(state, { t: 'walk' }, 'a', ctx)).toBe(state);
      expect(reduce(state, { t: 'end' }, 'a', ctx)).toMatchObject({ phase: 'end', banked: 105 });
    }
  });
});
