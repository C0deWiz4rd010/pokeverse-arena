/**
 * Whether a promise of the Hatchery ever breaks (docs/hatchery-contract.md, section 10): players with
 * a fixed plan play whole runs, always the same seeds. Whether the numbers still make a good game,
 * and the promises to the expert, are in `worth.spec.ts`. The large part is in `npm run test:cost`, because counting coverage makes it
 * too slow.
 */
import { countsCoverage } from '../../../../testing/coverage';
import {
  HATCHERY_PLAYERS,
  loadsAgain,
  playHatchery,
  type HatcheryPlayer,
  type HatcheryResult,
  type HatcherySetup,
} from '../../../../testing/hatchery-bot';
import { ROOM } from './check';
import { DATA } from './hatchery.testing';
import { hasBig } from './score';
import { work } from './solver';
import type { HatcheryState } from './types';

const LENGTHS = [12, 6] as const;
/** Section 10: what one change of the week may cost. */
const MOST_SEARCHES = 2100;
const MOST_FACTS = 128;

const play = (player: HatcheryPlayer, runs: number, setup: HatcherySetup = {}) =>
  Array.from({ length: runs }, (_, i) => playHatchery(`hatchery:spec:${i}`, player, DATA, setup));

const sum = (runs: readonly HatcheryResult[], of: (run: HatcheryResult) => number) =>
  runs.reduce((total, run) => total + of(run), 0);
const missed = (runs: readonly HatcheryResult[]) => sum(runs, ({ state }) => state.missed);
const withoutBig = (runs: readonly HatcheryResult[]) =>
  runs.filter(({ state }) => !hasBig(state)).length;

/** Fails on a state that does not load again as it was saved. */
function reload(state: HatcheryState): void {
  if (!loadsAgain(state, DATA)) throw new Error(`week ${state.week}: ${JSON.stringify(state)}`);
}

beforeEach(() => {
  work.mostFacts = 0;
});

describe.each(LENGTHS)('in %i weeks', (weeks) => {
  // A refused action would throw.
  it.each(HATCHERY_PLAYERS)('%s plays to the end', (player) => {
    const [{ state } = {}] = play(player, 1, { weeks });
    expect(state).toMatchObject({ phase: 'end', closed: true, week: weeks + 1 });
  });

  it('every order on the note is delivered, whatever the eggs bring', () => {
    for (const setup of [{}, { worst: true }] as const) {
      const watch = vi.fn(reload);
      const runs = play('note', 4, { weeks, watch, look: true, prove: true, ...setup });
      expect(missed(runs)).toBe(0);
      expect(sum(runs, ({ broken }) => broken)).toBe(0);
      expect(watch.mock.calls.length).toBeGreaterThan(50);
    }
  });
});

// In this run a move is learnt for one order while the big one waits for it behind another lesson.
it.each(['tip', 'note'] as const)('%s is never told to teach what is known already', (player) => {
  const seed = 'hatchery:report:1154:before';
  const { state } = playHatchery(seed, player, DATA, { watch: reload });
  expect(state.missed).toBe(0);
  expect(hasBig(state)).toBe(true);
});

describe.skipIf(countsCoverage()).each(LENGTHS)('in %i weeks and many runs', (weeks) => {
  it('the note keeps every promise, also after a reload', () => {
    const runs = play('note', 200, { weeks, look: true, watch: reload });
    expect(missed(runs)).toBe(0);
    expect(withoutBig(runs)).toBe(0);
    // Two clients from the first week on.
    expect(runs.filter(({ log }) => log[0]!.empty > 0)).toEqual([]);
  }, 60_000);

  it('the note keeps every promise with the worst luck', () => {
    const runs = play('note', 200, { weeks, worst: true });
    expect(missed(runs)).toBe(0);
    expect(withoutBig(runs)).toBe(0);
  }, 60_000);

  it('the forecast is right for whoever does not follow the note, and impossible stays so', () => {
    const seen = { weeks, look: true, prove: true, incubator: true } as const;
    const runs = [...play('direct', 60, seen), ...play('random', 60, seen)];
    expect(sum(runs, ({ broken }) => broken)).toBe(0);
    expect(sum(runs, ({ wrongNone }) => wrongNone)).toBe(0);
    // Worth something only if promises did break, and orders were impossible.
    expect(missed(runs)).toBeGreaterThan(100);
    expect(sum(runs, ({ log }) => log.filter(({ none }) => none > 0).length)).toBeGreaterThan(100);
  }, 60_000);

  it('visitors cost neither a promise, nor room, nor too much work', () => {
    const runs = [
      ...play('note', 40, { weeks, look: true, visitors: 'why' }),
      ...play('expert', 40, { weeks, look: true, visitors: 'blind' }),
    ];
    expect(missed(runs)).toBe(0);
    expect(sum(runs, ({ bought }) => bought)).toBeGreaterThan(30);
    expect(Math.max(...runs.map(({ crowd }) => crowd))).toBeLessThanOrEqual(ROOM);
    const searches = runs.flatMap(({ log }) => log.map((week) => week.searches));
    expect(Math.max(...searches)).toBeLessThanOrEqual(MOST_SEARCHES);
    expect(work.mostFacts).toBeLessThanOrEqual(MOST_FACTS);
    expect(Math.max(...runs.map(({ bytes }) => bytes))).toBeLessThan(12_000);
  }, 60_000);
});
