/**
 * Whole runs with real bosses, small version: every Pokémon once with the good bot, which avoids
 * everything that can be avoided. If it does not win, something cannot be avoided, or a room has no
 * end. How often others win is measured by `node tools/rift-sim.mjs --runs`. It is part of
 * `npm run test:cost`, because counting coverage makes it far too slow.
 */
import { countsCoverage } from '../../../testing/coverage';
import { BOSS_ROOMS, buildOf, playBoss, playRun } from '../../../testing/rift-run';
import { KITS } from './data/kits';

describe.skipIf(countsCoverage())('whole runs', () => {
  it.each(KITS.map(({ slug, species }) => ({ slug, species })))(
    'the good bot wins with $slug',
    ({ species }) => {
      const { won, endless, rooms, state } = playRun({ species, player: 'good' }, 'whole');
      expect([won, endless, state.phase]).toEqual([true, null, 'end']);
      const bosses = rooms.filter(({ kind }) => kind === 'boss');
      expect(bosses.map(({ room }) => room)).toEqual([...BOSS_ROOMS]);
    },
    // About a third of a second each here; the computers of the CI are slower.
    60_000,
  );

  it('are the same for the same seed, and other choices for another', () => {
    const play = (seed: string) => playRun({ species: 1, player: 'walker' }, seed);
    expect(play('again')).toEqual(play('again'));
    expect(play('again').state.path).not.toEqual(play('other').state.path);
  });

  it('nobody wins by standing still in the last room', () => {
    for (const { species } of KITS) {
      const { outcome } = playBoss({ species, player: 'still' }, 14, 100, 'still');
      expect(outcome, String(species)).toBe('down');
    }
  });
});

describe('a gift from the start', () => {
  it('is a boon, an item or a whole set', () => {
    expect(buildOf()).toEqual({ boons: [], items: [] });
    expect(buildOf('leftovers')).toEqual({ boons: [], items: ['leftovers'] });
    expect(buildOf('ice-first').boons).toEqual([{ id: 'ice-first', rank: 1 }]);
    expect(buildOf('set-rock').boons.map(({ id }) => id)).toEqual([
      'rock-first',
      'rock-others',
      'rock-dodge',
      'rock-passive',
    ]);
  });
});
