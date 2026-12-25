/**
 * Whether the numbers of Dex Poker still make a good game (docs/poker-contract.md, section 10):
 * players with a fixed strategy play whole runs, always the same seeds. Only the wide bands are
 * checked here, those that so few runs can carry; `node tools/poker-sim.mjs` checks the others. If
 * one breaks, change targets, prices, charms or decks, never the bands. The large part is in
 * `npm run test:cost`, because counting coverage makes it too slow.
 */
import { SeededRng } from '../../../core/utils/rng';
import { countsCoverage } from '../../../../testing/coverage';
import {
  PLAYERS,
  loadsAgain,
  playPoker,
  star,
  type PlayerId,
  type PokerSetup,
} from '../../../../testing/poker-bot';
import { BOSS_IDS } from './bosses';
import { TRAITS, ctx } from './cards.testing';
import { CHARM_IDS } from './charms';
import { DECKS, DECK_IDS } from './decks';
import { bestHand } from './score';
import { parsePokerState } from './state';
import { FEATURES, type PokerState } from './types';

const meanOf = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
/** Percent of the runs. */
const share = (runs: readonly PokerState[], hit: (run: PokerState) => boolean) =>
  100 * meanOf(runs.map((run) => Number(hit(run))));

/** The last states of so many runs with each deck; `from` = number of the first seed. */
const play = (player: PlayerId, runs: number, setup?: PokerSetup, from = 0): PokerState[][] =>
  DECK_IDS.map((deck) =>
    Array.from(
      { length: runs },
      (_, i) => playPoker(`spec ${from + i}`, deck, TRAITS, PLAYERS[player], setup).state,
    ),
  );

/** Fails on a state that does not load again as it was saved. */
function reload(state: PokerState): void {
  // Asked first, because comparing with Vitest is much slower. It says what is wrong.
  if (!loadsAgain(state)) expect(parsePokerState(state)).toEqual(state);
}

describe('the players', () => {
  it('find the same best hand as the star on the table', () => {
    const rng = new SeededRng('hands');
    for (let i = 0; i < 300; i++) {
      // Cards of two colors, or there would hardly be a combo to decide about.
      const colors = [rng.pick(TRAITS).color, rng.pick(TRAITS).color];
      const mons = TRAITS.filter((mon) => colors.includes(mon.color));
      const streak = rng.int(0, 3);
      const view = {
        hand: rng.shuffle(mons).slice(0, 8),
        ctx: ctx({
          round: rng.int(1, 15),
          boss: rng.pick([null, ...BOSS_IDS]),
          charms: rng.shuffle(CHARM_IDS).slice(0, rng.int(0, 5)),
          eggs: rng.int(0, 9),
          first: streak === 0,
          last: rng.chance(0.3),
          prev: streak ? rng.pick(FEATURES) : null,
          streak,
        }),
        traits: TRAITS,
      };
      const { at, score } = star(view);
      expect({ at, score }).toEqual(bestHand(view.hand, view.ctx, TRAITS));
    }
  });

  // A refused action would throw.
  it.each(Object.keys(PLAYERS) as PlayerId[])('%s plays a run to its end', (player) => {
    const { state } = playPoker('spec', 'tide', TRAITS, PLAYERS[player]);
    expect(state.phase).toBe('end');
    expect(state.quit).toBe(false);
  });

  it('only make states that load again', () => {
    const watch = vi.fn(reload);
    play('sensible', 1, { watch });
    expect(watch.mock.calls.length).toBeGreaterThan(300);
  });
});

describe.skipIf(countsCoverage())('the balance', () => {
  let runs: PokerState[][];

  // Not outside of a hook: that would also run when the tests are skipped. All states of the first 25
  // runs also go through the parser, so that they are not played twice. The CI is much slower.
  beforeAll(() => {
    const more = play('sensible', 75, {}, 25);
    runs = play('sensible', 25, { watch: reload }).map((own, i) => [...own, ...more[i]!]);
  }, 120_000);

  it('lets the sensible player win about half of the runs, with every deck', () => {
    const wins = runs.map((own) => share(own, ({ won }) => won));
    expect(meanOf(wins)).toBeGreaterThanOrEqual(42);
    expect(meanOf(wins)).toBeLessThanOrEqual(58);
    expect(Math.min(...wins)).toBeGreaterThanOrEqual(33);
    expect(Math.max(...wins)).toBeLessThanOrEqual(67);
  });

  it('brings whoever only presses the star to round 5', () => {
    // Fewer runs are enough: 80 is six standard errors below the true mean.
    const five = play('button', 30).map((own) => share(own, ({ cleared }) => cleared >= 5));
    expect(meanOf(five)).toBeGreaterThanOrEqual(80);
  }, 60_000);

  it('makes new cards worth their Marks with the Ember deck', () => {
    // Its cards share more than those of the other decks: with too much Fire it is strongest when
    // left alone, above all with the charms that are open at first. `--table cards` checks all decks.
    const setup = { pool: DECKS.ember.open };
    const winsOf = (player: PlayerId) => {
      const own = Array.from(
        { length: 100 },
        (_, i) => playPoker(`spec ${i}`, 'ember', TRAITS, PLAYERS[player], setup).state,
      );
      return share(own, ({ won }) => won);
    };
    expect(winsOf('noCards')).toBeLessThanOrEqual(winsOf('sensible') + 5);
  }, 60_000);

  it('makes only states that load again on the highest stake too', () => {
    // Many more runs: `node tools/poker-sim.mjs --table saves`.
    const hard = play('sensible', 15, { stake: 8, watch: reload }).flat();
    // Worth something only if late rounds were seen.
    expect(share(hard, ({ cleared }) => cleared >= 9)).toBeGreaterThan(10);
  }, 60_000);
});
