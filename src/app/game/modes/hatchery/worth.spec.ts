/**
 * Whether the numbers of the Hatchery still make a good game: every band of
 * docs/hatchery-contract.md, section 10, that is about points. Players with a fixed plan play whole
 * runs, always the same seeds; `node tools/hatchery-sim.mjs` measures the same with many more. If a
 * band breaks, change first the stars, then the prices, then how long clients wait. All of it is in
 * `npm run test:cost`, because counting coverage makes it too slow.
 */
import { countsCoverage } from '../../../../testing/coverage';
import {
  playHatchery,
  type HatcheryPlayer,
  type HatcherySetup,
} from '../../../../testing/hatchery-bot';
import { DATA } from './hatchery.testing';
import { BIG } from './order';
import { hasBig, stars } from './score';
import type { HatcheryState } from './types';

type Runs = readonly HatcheryState[];

const RUNS = 200;
/** For whoever buys visitors: they are compared with the same seeds without, which needs fewer. */
const SOME = 100;

const results = (player: HatcheryPlayer, runs: number, setup: HatcherySetup) =>
  Array.from({ length: runs }, (_, i) => playHatchery(`hatchery:spec:${i}`, player, DATA, setup));
const play = (player: HatcheryPlayer, runs: number, setup: HatcherySetup): Runs =>
  results(player, runs, setup).map(({ state }) => state);

const mean = (runs: Runs, of: (run: HatcheryState) => number) =>
  runs.reduce((sum, run) => sum + of(run), 0) / runs.length;
const points = (runs: Runs) => mean(runs, (run) => run.points);
const median = (runs: Runs) =>
  runs.map((run) => run.points).sort((a, b) => a - b)[Math.floor(runs.length / 2)]!;
/** Percent of the runs. */
const share = (runs: Runs, hit: (run: HatcheryState) => boolean) =>
  100 * mean(runs, (run) => Number(hit(run)));
/** Percent more points than the same seeds without visitors. */
const gain = (runs: Runs, base: Runs) =>
  100 * (points(runs) / points(base.slice(0, runs.length)) - 1);

function expectBand(value: number, least: number, most: number): void {
  expect(value).toBeGreaterThanOrEqual(least);
  expect(value).toBeLessThanOrEqual(most);
}

describe.skipIf(countsCoverage()).each([
  // Near the end of its band, 200 runs of the expert say too little: their error is 3 points.
  { weeks: 12, normal: 7, experts: 500 },
  { weeks: 6, normal: 3, experts: RUNS },
] as const)('in $weeks weeks', ({ weeks, normal, experts }) => {
  let note: Runs = [];
  let expert: Runs = [];
  /** Second pairs that the expert wanted. */
  let seconds = 0;
  let direct: Runs = [];
  let random: Runs = [];

  // Not outside of a hook: that would also run when the tests are skipped.
  beforeAll(() => {
    note = play('note', RUNS, { weeks });
    const all = results('expert', experts, { weeks });
    expert = all.map(({ state }) => state);
    seconds = all.reduce((sum, { second }) => sum + second, 0);
    direct = play('direct', RUNS, { weeks });
    random = play('random', RUNS, { weeks });
  }, 60_000);

  const star = (n: number) => (run: HatcheryState) => stars(run.points, weeks) >= n;

  it('the tip is good for two stars, and a better plan for the third', () => {
    expectBand(share(note, star(3)), 10, 45);
    expectBand(share(expert, star(3)), 55, 80);
    expectBand(share(direct, star(1)), 65, 90);
    expect(points(expert.slice(0, RUNS))).toBeGreaterThanOrEqual(1.07 * points(note));
  });

  it('whoever thinks more gets more', () => {
    const sender = play('directPlus', RUNS, { weeks });
    const medians = [random, direct, sender, note, expert].map(median);
    expect(medians).toEqual([...new Set(medians)].sort((a, b) => a - b));
  }, 60_000);

  // Here and not with the other promises, because these runs cost the most.
  it('three places and all upgrades break no promise', () => {
    expect(expert.filter(({ missed }) => missed > 0)).toEqual([]);
    expect(seconds).toBeGreaterThan(50);
  });

  it('the big order needs a plan', () => {
    expect(share(note, hasBig)).toBe(100);
    expect(share(expert, hasBig)).toBe(100);
    expectBand(share(direct, hasBig), 2, 20);
    expect(share(random, hasBig)).toBeLessThan(2);
  });

  it('the note is asked for enough normal orders', () => {
    const normals = (run: HatcheryState) =>
      run.delivered.filter(({ order }) => order.kind !== BIG).length;
    expect(mean(note, normals)).toBeGreaterThanOrEqual(normal);
  });

  it('visitors are no trap', () => {
    expect(gain(play('note', SOME, { weeks, visitors: 'why' }), note)).toBeGreaterThanOrEqual(-2);
    expect(gain(play('note', SOME, { weeks, visitors: 'blind' }), note)).toBeGreaterThanOrEqual(-2);
    expect(gain(play('expert', SOME, { weeks, visitors: 'why' }), expert)).toBeGreaterThanOrEqual(
      -2,
    );
  }, 60_000);
});
