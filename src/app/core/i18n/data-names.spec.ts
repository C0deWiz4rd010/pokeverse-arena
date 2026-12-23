import { describe, expect, it } from 'vitest';
import { GAUNTLET } from '../../game/arena/elite-four';
import { GYM_LEADERS } from '../../game/arena/gym-leaders';
import { BIOMES } from '../../game/odyssey/odyssey';
import { generateFloorChoices } from '../../game/spire';
import { titleCase } from '../ui/format';
import { DE, DE_PATTERNS } from './de.bundle';
import { Translator } from './translator';

// The i18n check only reads literals next to `t`; names that travel as data are checked here.
const translator = new Translator({ DE, DE_PATTERNS });
const untranslated = (texts: readonly string[]) =>
  [...new Set(texts)].filter((text) => !(text in DE) && translator.translate(text) === text);

describe('German names from game data', () => {
  it('covers the gym leaders and what they say', () => {
    const texts = GYM_LEADERS.flatMap((l) => [
      l.title,
      l.badge,
      l.blurb,
      ...Object.values(l.dialogue),
    ]);
    expect(untranslated(texts)).toEqual([]);
  });

  it('covers the field chips of the gyms', () => {
    const fields = GYM_LEADERS.flatMap((l) => [l.gymField?.weather, l.gymField?.terrain])
      .filter((field) => field !== undefined)
      .map(titleCase)
      // "Sand" is the same word in German.
      .filter((field) => field !== 'Sand');
    expect(fields.length).toBeGreaterThan(0);
    expect(untranslated(fields)).toEqual([]);
  });

  it('covers the gauntlet, the biomes and the Spire map', () => {
    const nodes = Array.from({ length: 60 }, (_, i) =>
      generateFloorChoices(1 + (i % 15), i),
    ).flat();
    const texts = [
      ...GAUNTLET.flatMap((t) => [t.title, t.blurb]),
      ...BIOMES.flatMap((b) => [b.name, b.field.label]),
      // "Boss" is the same word in German.
      ...nodes.map((n) => n.label).filter((label) => label !== 'Boss'),
      ...nodes.flatMap((n) => (n.foe ? [n.foe.name] : [])),
    ];
    expect(untranslated(texts)).toEqual([]);
  });

  it('joins a guardian to its biome, but not to the crown of the wave label', () => {
    expect(translator.translate('👑 Guardian')).toBe('👑 Wächter');
    for (const { name } of BIOMES)
      expect(translator.translate(`${name} Guardian`)).toBe(
        `${translator.translate(name)}-Wächter`,
      );
  });
});
