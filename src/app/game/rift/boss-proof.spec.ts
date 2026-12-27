/**
 * Every attack of a boss can be walked out of, from everywhere: by the slowest Pokémon, without a
 * dodge, also with the shorter warnings from risk 2 on. The places lie one tile apart in here, with
 * the worst ones known from finer grids on top; `node tools/rift-sim.mjs --proof` takes those grids,
 * the whole room and the longest warnings too, which is some minutes.
 */
import { countsCoverage } from '../../../testing/coverage';
import {
  STILL,
  proofSteps,
  prove,
  proveCases,
  stepName,
  type ProofCase,
} from './boss-proof.testing';
import { BOSSES, type BossStep } from './data/kits';
import { TILE } from './fixed';
import { roomSpec } from './rooms';

/**
 * One attack alone: with the usual warnings the way is the same and the time longer, so counting
 * coverage skips them. Not so for two: the second comes after a fixed number of ticks, so there longer
 * warnings leave no more time between the two hits, and with shorter ones a gap that is too short can
 * stay hidden.
 */
const warningsOf = ({ then }: BossStep): readonly number[] =>
  countsCoverage() && !then ? [85] : [85, 100];

describe('the attacks of the bosses', () => {
  const jobs = proofSteps().flatMap(({ boss, step }) =>
    warningsOf(step).map((warnPct) => [boss, stepName(step), warnPct, step] as const),
  );

  it('are all looked at', () => {
    const names = proofSteps().map(({ boss, step }) => `${boss}: ${stepName(step)}`);
    expect(names).toEqual([
      'snorlax: slam',
      'snorlax: quake',
      'snorlax: slam, then slam2',
      'steelix: lanes',
      'steelix: cross',
      'steelix: tail',
      'steelix: lanes, then cross',
      'giratina: star',
      'giratina: ring',
      'giratina: disc',
      'giratina: star, then ring',
      'giratina: star, then star2',
      'giratina: ring, then disc',
    ]);
  });

  // The proof puts the boss into a quarter of the room only.
  it('happen in rooms that look the same mirrored', () => {
    for (const [zone] of BOSSES.entries()) {
      const { solid, w, h } = roomSpec(
        { room: zone * 5 + 4, kind: 'boss', risk: 0, warnPct: 100 },
        'proof',
      );
      const rows = Array.from({ length: h }, (_, y) => solid.slice(y * w, (y + 1) * w).join(''));
      expect(rows).toEqual(rows.map((row) => [...row].reverse().join('')));
      expect(rows).toEqual([...rows].reverse());
    }
  });

  it.each(jobs)(
    'leave a way out: %s, %s, warnings at %i %%',
    (boss, _, warnPct, step) => {
      const proof = prove({ boss, step, warnPct }, TILE, true);
      const where = `boss and you at ${proof.worst.join(', ')}`;
      expect(proof.cases).toBeGreaterThan(200);
      expect(proof.still, where).toBeGreaterThanOrEqual(STILL);
      expect([proof.caught, proof.careless], where).toEqual([0, 0]);
    },
    // Slow while coverage is counted.
    120_000,
  );

  /**
   * Where the time is shortest, found with fine grids, and between those by going on from the narrowest
   * places a little at a time: boss x, y, you x, y.
   */
  const worst: readonly (readonly [string, ...ProofCase])[] = [
    ['slam', 5934, 13652, 16084, 1324],
    ['quake', 6019, 2689, 1357, 1324],
    ['quake', 11377, 11794, 13706, 11792],
    ['lanes', 3239, 3239, 1324, 1324],
    ['lanes', 3298, 3298, 1324, 1324],
    ['lanes', 2860, 2788, 1324, 1324],
    ['tail', 3022, 3022, 1324, 1324],
    ['tail', 16304, 3161, 18043, 1405],
    ['star', 3688, 2689, 2356, 1324],
    ['disc', 3688, 3022, 2356, 1324],
    ['star', 3716, 16721, 2560, 18132],
    ['disc', 3824, 3124, 2424, 1324],
    ['disc', 3623, 16534, 2386, 18130],
    ['lanes, then cross', 3239, 3239, 1324, 1324],
    ['lanes, then cross', 3298, 3298, 1324, 1324],
    ['lanes, then cross', 2965, 2939, 1328, 1324],
    ['star, then star2', 3688, 2689, 2356, 1324],
    ['ring, then disc', 3824, 3124, 2424, 1324],
    ['ring, then disc', 3355, 2689, 2356, 1324],
  ];
  it.each(worst)('leave a way out of the narrowest places: %s, %i, %i, %i, %i', (name, ...one) => {
    const { boss, step } = proofSteps().find((job) => stepName(job.step) === name)!;
    for (const warnPct of [85, 100, 110, 130, 136, 160]) {
      const { still, caught, careless } = proveCases({ boss, step, warnPct }, [one]);
      expect(still, `${warnPct} %`).toBeGreaterThanOrEqual(STILL);
      expect([caught, careless], `${warnPct} %`).toEqual([0, 0]);
    }
  });
});
