/**
 * Whether the numbers of the Safari still make a game of decisions (docs/safari-contract.md,
 * section 10): players with a fixed strategy play the shipped regions, always the same seeds.
 * If a band breaks, first move the stars, then the balls of the rank, then the unrest, never the
 * points. The large part is in `npm run test:cost`, because counting coverage makes it too slow.
 */
import { countsCoverage } from '../../../../testing/coverage';
import {
  after,
  child,
  good,
  never,
  playSafari,
  type SafariPlayer,
  type SafariSetup,
} from '../../../../testing/safari-bot';
import { SHIPPED, TRAITS, freeSeed } from './safari.testing';
import { STAR_POINTS, stars } from './score';

const RUNS = 2000;

interface Summary {
  readonly mean: number;
  /** Shares of the runs with at least 1, 2 and 3 stars. */
  readonly stars: readonly number[];
  readonly stretch: number;
  /** Means of the regions, in their order. */
  readonly regions: readonly number[];
}

const meanOf = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const share = (hits: readonly boolean[]) => meanOf(hits.map(Number));

function play(player: SafariPlayer, setup?: SafariSetup, runs = RUNS): Summary {
  const results = Array.from({ length: runs }, (_, i) =>
    playSafari(freeSeed(i + 1), SHIPPED[i % 8]!, TRAITS, player, setup),
  );
  const points = results.map((run) => run.points);
  return {
    mean: meanOf(points),
    stars: STAR_POINTS.map((_, i) => share(points.map((one) => stars(one) > i))),
    stretch: share(results.map((run) => run.stretch)),
    regions: SHIPPED.map((_, r) => meanOf(points.filter((_, i) => i % 8 === r))),
  };
}

describe('a few runs of the players', () => {
  it('end, and thinking brings more than never going back', () => {
    const few = (player: SafariPlayer) => play(player, {}, 80).mean;
    const [bad, some, best] = [few(never), few(after(4)), few(good)];
    expect(bad).toBeGreaterThan(100);
    expect(some).toBeGreaterThan(bad);
    expect(best).toBeGreaterThan(some);
  });

  it('press only what is allowed, on every rank and with all equipment', () => {
    for (const rank of [1, 2, 3, 4, 5] as const) {
      const run = playSafari(freeSeed(rank), SHIPPED[rank]!, TRAITS, good, { rank, kit: 6 });
      expect(run.state.phase).toBe('end');
      expect(run.state.walks).toBeLessThanOrEqual(30);
    }
  });
});

describe.skipIf(countsCoverage())('the balance', () => {
  const always = { ...good, leave: false };
  let played: Record<'never' | 'child' | 'good' | 'always', Summary>;
  /** Means of a camp after 1 to 6 meetings. */
  let rhythm: readonly number[];
  let four: number;

  // Not outside of a hook: that would also run when the tests are skipped.
  beforeAll(() => {
    played = {
      never: play(never),
      child: play(child),
      good: play(good),
      always: play(always),
    };
    rhythm = [1, 2, 3, 4, 5, 6].map((n) => play(after(n)).mean);
    four = rhythm[3]!;
    // A second or two here; the computers of the CI are slower.
  }, 60_000);

  it('is best with a camp after 3, 4 or 5 meetings', () => {
    expect([3, 4, 5]).toContain(rhythm.indexOf(Math.max(...rhythm)) + 1);
  });

  it('rewards going back to camp, but not at once', () => {
    expect(four / played.never.mean).toBeGreaterThanOrEqual(1.4);
    expect(four / rhythm[0]!).toBeGreaterThanOrEqual(1.15);
  });

  it('rewards a good player, but not beyond reach', () => {
    expect(played.good.mean / four).toBeGreaterThanOrEqual(1.25);
    expect(played.good.mean / four).toBeLessThanOrEqual(1.6);
  });

  it('makes the way and the place worth 80 points each', () => {
    expect(played.always.mean - play({ ...always, way: false }).mean).toBeGreaterThanOrEqual(80);
    expect(played.always.mean - play({ ...always, place: false }).mean).toBeGreaterThanOrEqual(80);
  });

  it('makes the bait and leaving a poor throw worth 15 points each', () => {
    expect(played.good.mean - play({ ...good, bait: false }).mean).toBeGreaterThanOrEqual(15);
    expect(played.good.mean - played.always.mean).toBeGreaterThanOrEqual(15);
  });

  it('shows enough on the area cards: three species per way', () => {
    const cards = play({ ...good, cards: true }).mean;
    expect(cards / played.good.mean).toBeGreaterThanOrEqual(0.95);
  });

  it('brings most runs to the final stretch', () => {
    expect(played.child.stretch).toBeGreaterThanOrEqual(0.85);
    expect(played.good.stretch).toBeGreaterThanOrEqual(0.85);
  });

  it('gives 3 stars to a good player in 35 to 55 % of runs, on rank 5 in 5 to 15 %', () => {
    expect(played.good.stars[2]).toBeGreaterThanOrEqual(0.35);
    expect(played.good.stars[2]).toBeLessThanOrEqual(0.55);
    const top = play(good, { rank: 5 }).stars[2];
    expect(top).toBeGreaterThanOrEqual(0.05);
    expect(top).toBeLessThanOrEqual(0.15);
  });

  it('gives a child the first star in 60 to 80 % of runs', () => {
    expect(played.child.stars[0]).toBeGreaterThanOrEqual(0.6);
    expect(played.child.stars[0]).toBeLessThanOrEqual(0.8);
  });

  it('has no region that is much poorer than the others', () => {
    for (const mean of played.good.regions) {
      expect(mean / played.good.mean).toBeGreaterThanOrEqual(0.85);
    }
  });
});
