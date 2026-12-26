import { DE } from '../../../core/i18n/de';
import { titleCase } from '../../../core/ui/format';
import { POKEMON_TYPES } from '../../../core/utils/type-chart';
import { QUESTIONS, TRUTHS } from '../riddle/riddle';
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

  it('give every kind of room a sign of its own', () => {
    const icons = Object.values(ROOM_FACES).map(({ icon }) => icon);
    expect(new Set(icons).size).toBe(icons.length);
  });
});
