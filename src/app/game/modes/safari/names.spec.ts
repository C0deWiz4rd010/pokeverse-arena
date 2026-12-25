import { DE } from '../../../core/i18n/de.bundle';
import { SAFARI_REGIONS, WAYS } from './areas';
import { SAFARI_NAMES, moodOf } from './names';
import { KIT } from './risk';

describe('the names of the Safari', () => {
  it('cover everything and differ within a table', () => {
    expect(Object.keys(SAFARI_NAMES.region)).toEqual(SAFARI_REGIONS);
    expect(Object.keys(SAFARI_NAMES.way)).toEqual(WAYS);
    expect(Object.keys(SAFARI_NAMES.kit)).toEqual(KIT);
    for (const table of Object.values(SAFARI_NAMES)) {
      const names = Object.values(table);
      expect(new Set(names).size).toBe(names.length);
    }
  });

  it('are German too; most regions are called the same', () => {
    const { region, ...rest } = SAFARI_NAMES;
    for (const table of Object.values(rest)) {
      const german = Object.values(table).map((name) => DE[name]);
      expect(german).not.toContain(undefined);
      expect(new Set(german).size).toBe(german.length);
    }
    expect(DE[region.unova]).toBe('Einall');
  });

  it.each([
    [0, 'calm'],
    [79, 'calm'],
    [80, 'alert'],
    [159, 'alert'],
    [160, 'wild'],
    [1000, 'wild'],
  ])('call an unrest of %i per mille %s', (unrest, mood) => {
    expect(moodOf(unrest)).toBe(mood);
  });
});
