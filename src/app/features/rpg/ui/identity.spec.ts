import { describe, expect, it } from 'vitest';
import { PLAYER_LOOKS, isCast } from '../../../game/rpg/cast';
import { LOOK_NAMES, NAME_MAX, trainerName } from './identity';

describe('trainerName', () => {
  it('trims, collapses spaces and keeps letters of any language', () => {
    expect(trainerName('  Jürgen   II  ', 'Red')).toBe('Jürgen II');
    expect(trainerName('レッド', 'Red')).toBe('レッド');
  });

  it('drops what would break the layout and caps the length', () => {
    expect(trainerName('a\n\u202e<b>\u200b', 'Red')).toBe('ab');
    expect(trainerName('Z\u0351\u0352\u0353', 'Red').length).toBeLessThanOrEqual(2);
    expect([...trainerName('x'.repeat(40), 'Red')]).toHaveLength(NAME_MAX);
  });

  it('falls back when nothing usable is left', () => {
    expect(trainerName('   ', 'Leaf')).toBe('Leaf');
    expect(trainerName('<>\t', 'Leaf')).toBe('Leaf');
  });

  it('has a default name for every look', () => {
    for (const look of PLAYER_LOOKS) {
      expect(isCast(look)).toBe(true);
      expect(LOOK_NAMES[look]).toBeTruthy();
    }
  });
});
