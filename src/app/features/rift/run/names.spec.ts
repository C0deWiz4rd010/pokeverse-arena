import { DE } from '../../../core/i18n/de';
import { titleCase } from '../../../core/ui/format';
import { POKEMON_TYPES } from '../../../core/utils/type-chart';
import { QUESTIONS, TRUTHS } from '../riddle/riddle';
import { BOSSES } from '../../../game/rift/data/kits';
import { BOSS_HINTS, ROOM_FACES, ZONE_NAMES } from './names';

describe('the words of a run', () => {
  it('are all translated, also those the check of literals cannot see', () => {
    const rooms = Object.values(ROOM_FACES).flatMap(({ name, text }) => [name, text]);
    const riddles = [...Object.values(QUESTIONS), ...Object.values(TRUTHS)];
    const types = POKEMON_TYPES.map(titleCase);
    const hints = Object.values(BOSS_HINTS).flat();
    const all = [...hints, ...Object.values(ZONE_NAMES), ...rooms, ...riddles, ...types];
    expect(all.filter((key) => !DE[key])).toEqual([]);
  });

  // The hints say what comes in which order, so a new order needs new words.
  it('fit what the bosses do in their second phase', () => {
    const [snorlax, steelix, giratina] = BOSSES.map(({ order }) => order[1]);
    expect(BOSS_HINTS.snorlax[1]).toContain('jumps twice in a row');
    expect(snorlax![0]).toMatchObject({ first: 'slam', then: 'slam2' });
    expect(BOSS_HINTS.steelix[1]).toContain('a cross follows right after the lanes');
    expect(steelix![0]).toMatchObject({ first: 'lanes', then: 'cross' });
    expect(BOSS_HINTS.giratina[1]).toContain('always follows');
    expect(giratina!.filter(({ then }) => !then)).toEqual([]);
  });

  it('give every kind of room a sign of its own', () => {
    const icons = Object.values(ROOM_FACES).map(({ icon }) => icon);
    expect(new Set(icons).size).toBe(icons.length);
  });
});
