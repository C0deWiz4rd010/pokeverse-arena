import { SeededRng } from '../../../core/utils/rng';
import { WAYS } from './areas';
import { reduce, startSafari } from './reduce';
import {
  BULBASAUR,
  CTX,
  EASY,
  MEWTWO,
  SHIPPED,
  TRAITS,
  freeSeed,
  meeting,
  stateOf,
} from './safari.testing';
import { MAX_REV, parseSafariState } from './state';
import type { Catch, Rank, SafariAction, SafariState } from './types';

const BUTTONS: readonly SafariAction[] = [
  ...(['walk', 'walk', 'walk', 'ball', 'ball', 'ball', 'bait', 'camp', 'look'] as const).map(
    (t) => ({ t }),
  ),
  ...([0, 1, 2] as const).map((i) => ({ t: 'area', i }) as const),
  ...WAYS.map((way) => ({ t: 'way', way }) as const),
];

const saved = (state: SafariState): unknown => JSON.parse(JSON.stringify(state));

describe('a run', () => {
  it('comes back from the save unchanged after every action, and repeats itself', () => {
    let presses = 0;
    for (let i = 0; i < 200; i++) {
      const seed = freeSeed(i);
      const region = SHIPPED[i % 8]!;
      const ctx = { region, traits: TRAITS };
      const luck = new SeededRng(`${seed}:buttons`);
      const start = startSafari(seed, region, ((i % 5) + 1) as Rank, i % 7);
      let state = start;
      const pressed: SafariAction[] = [];
      while (state.phase !== 'end') {
        const action: SafariAction = luck.chance(0.01) ? { t: 'end' } : luck.pick(BUTTONS);
        const next = reduce(state, action, seed, ctx);
        if (next === state) {
          // Nothing left but the end: 0 balls, and nothing to bring to camp.
          if (!state.balls) state = reduce(state, { t: 'end' }, seed, ctx);
          if (state.phase === 'end') pressed.push({ t: 'end' });
          continue;
        }
        expect(next.rev).toBe(state.rev + 1);
        const loaded = parseSafariState(saved(next));
        expect(loaded).toEqual(next);
        pressed.push(action);
        // Go on with the loaded one, as after a reload.
        state = loaded!;
      }
      expect(parseSafariState(saved(state))).toEqual(state);
      const again = pressed.reduce((at, action) => reduce(at, action, seed, ctx), start);
      expect(again).toEqual(state);
      presses += pressed.length;
    }
    expect(presses).toBeGreaterThan(200 * 15);
  });

  it('still loads after the highest count of actions', () => {
    const top = parseSafariState(saved(stateOf({ rev: MAX_REV })))!;
    for (const action of [{ t: 'walk' }, { t: 'end' }] as const) {
      const next = reduce(top, action, 'safari:free:test', CTX);
      expect(next).not.toBe(top);
      expect(parseSafariState(saved(next))).toEqual(next);
    }
  });

  it('is loaded without what does not belong to it', () => {
    const state = meeting(EASY);
    expect(parseSafariState({ ...state, extra: 1 })).toEqual(state);
    expect(JSON.stringify(state).length).toBeLessThan(2000);
  });
});

const CATCH = { id: BULBASAUR, p: 88, a: 1 };

describe('a damaged run', () => {
  const met = { id: EASY, level: 5, throws: 0, baited: false };
  it.each<[string, object]>([
    ['another version of the state', { gen: 2 }],
    ['an unknown region', { region: 'paldea' }],
    ['two areas', { areas: [1, 2] }],
    ['the same area twice', { areas: [1, 2, 2] }],
    ['an area that is no id', { areas: [1, 2, 'x'] }],
    ['an unknown way', { way: 'fly' }],
    ['an unknown phase', { phase: 'camp' }],
    ['a place beyond the third', { at: 3 }],
    ['rank 6', { rank: 6 }],
    ['equipment 7', { kit: 7 }],
    ['31 steps', { steps: 31 }],
    ['23 balls', { balls: 23 }],
    ['6 baits', { bait: 6 }],
    ['half a step', { walks: 1.5 }],
    ['negative unrest', { unrest: -20 }],
    ['too much unrest', { unrest: 1001 }],
    ['too many points', { banked: 20_001 }],
    ['too many actions', { rev: MAX_REV + 1 }],
    ['a text for a number', { rev: '1' }],
    ['no backpack', { bag: null }],
    ['a species that does not exist', { bag: [{ ...CATCH, id: 1026 }] }],
    ['a catch without points', { bag: [{ id: 1, a: 1 }] }],
    ['23 catches', { bag: Array(12).fill(CATCH), done: Array(11).fill(CATCH) }],
    ['a meeting on the trail', { meet: met }],
    ['no meeting where one should be', { phase: 'meet' }],
    ['a damaged meeting', { phase: 'meet', meet: { ...met, level: 0 } }],
    ['a meeting without a ball', { phase: 'meet', meet: met, balls: 0 }],
    ['no steps, and yet not over', { steps: 0 }],
    ['over with a full backpack', { phase: 'end', bag: [CATCH] }],
    ['binoculars that show a later step', { lookAt: 5 }],
    ['more steps than a run has', { walks: 30, steps: 30 }],
    ['more camps than the steps allow', { camps: 30, steps: 20 }],
    ['more scares than the steps allow', { scares: 30, steps: 20 }],
    ['more balls and catches than a run has', { balls: 20, done: Array(3).fill(CATCH) }],
    ['more throws than balls', { phase: 'meet', meet: { ...met, throws: 3 }, balls: 20 }],
    ['unrest that the next steps lift too high', { unrest: 990 }],
    ['points that the next camp lifts too high', { banked: 19_990, bag: [CATCH] }],
    ['a result that does not exist', { last: { t: 'won', id: 1, p: 1 } }],
    ['no result', { last: undefined }],
  ])('is refused: %s', (_, over) => {
    expect(parseSafariState(stateOf())).not.toBeNull();
    expect(parseSafariState({ ...stateOf(), ...over })).toBeNull();
  });

  it('is refused when loaded or never: no action makes a loaded run unreadable', () => {
    const luck = new SeededRng('damaged');
    const count = () => luck.pick([0, 0, 1, 2, 3, 5, 10, 15, 20, 29, 30]);
    const lost: unknown[] = [];
    let tried = 0;
    for (let i = 0; i < 40_000; i++) {
      const walks = count();
      const meet = {
        id: luck.pick([EASY, MEWTWO]),
        level: 5,
        throws: luck.pick([0, 1, 5, 20]),
        baited: false,
      };
      const raw = stateOf({
        rank: luck.int(1, 5) as Rank,
        kit: luck.int(0, 6),
        walks,
        steps: count(),
        balls: Math.min(22, count()),
        bait: luck.int(0, 5),
        looks: luck.int(0, 2),
        lookAt: luck.chance(0.2) ? walks + 1 : 0,
        unrest: luck.pick([0, 20, 400, 800, 900, 960, 980, 1000]),
        scares: count(),
        camps: count(),
        banked: luck.pick([0, 500, 16_000, 18_000, 19_900, 20_000]),
        bag: Array<Catch>(luck.pick([0, 1, 5, 20])).fill({ ...CATCH, p: 100 }),
        done: Array<Catch>(luck.pick([0, 1, 5, 20])).fill(CATCH),
        ...(luck.chance(0.5) ? { phase: 'meet', meet } : {}),
      });
      const state = parseSafariState(raw);
      if (!state) continue;
      tried++;
      for (const action of [...BUTTONS, { t: 'end' } as const]) {
        const next = reduce(state, action, freeSeed(i), CTX);
        if (!parseSafariState(next)) lost.push({ action, state });
      }
    }
    expect(lost.slice(0, 3)).toEqual([]);
    expect(tried).toBeGreaterThan(500);
  });

  it('is refused when it is no object at all', () => {
    for (const raw of [null, undefined, 3, 'x', [], {}]) expect(parseSafariState(raw)).toBeNull();
  });
});
