import { describe, expect, it } from 'vitest';
import traitFile from '../../../../public/data/traits.json';
import { parseTraits, type Trait } from '../../core/api/trait-index';
import { DE } from '../../core/i18n/de.bundle';
import { englishName as fromDaybook } from './daybook/names';
import { englishName, familyOf } from './species';
import { TRAIT_LABELS, traitWords, type TraitFeature } from './trait-words';

const TRAITS = parseTraits(traitFile);
const mon = (slug: string): Trait => TRAITS.find((t) => t.name === slug)!;
const FEATURES = Object.keys(TRAIT_LABELS) as TraitFeature[];

describe('trait words', () => {
  it('have one label for exactly the slugs of the data file', () => {
    const slugs = (feature: TraitFeature) => Object.keys(TRAIT_LABELS[feature]).sort();
    expect(slugs('type')).toEqual([...traitFile.types].sort());
    expect(slugs('egg')).toEqual([...traitFile.eggGroups].sort());
    expect(slugs('color')).toEqual([...traitFile.colors].sort());
    expect(slugs('shape')).toEqual([...traitFile.shapes].sort());
  });

  it('are different within a feature, in both languages', () => {
    for (const feature of FEATURES) {
      const labels = Object.values(TRAIT_LABELS[feature]);
      const german = labels.map((label) => DE[label]);
      expect(german, feature).not.toContain(undefined);
      expect(new Set(labels).size).toBe(labels.length);
      expect(new Set(german).size).toBe(labels.length);
    }
    expect(TRAIT_LABELS.egg['no-eggs']).toBe('Undiscovered');
    expect(DE['Undiscovered']).toBe('Unbekannt');
  });

  it('name what a species has', () => {
    const butterfree = mon('butterfree');
    expect(traitWords(butterfree, 'type')).toEqual(['Flying', 'Bug']);
    expect(traitWords(butterfree, 'egg')).toEqual(['Bug']);
    expect(traitWords(butterfree, 'color')).toEqual(['White']);
    expect(traitWords(butterfree, 'shape')).toEqual(['Bug Wings']);
    expect(traitWords(mon('slowpoke'), 'egg')).toEqual(['Monster', 'Water 1']);
    expect(traitWords({ ...butterfree, shape: 'long-tail' }, 'shape')).toEqual(['Long Tail']);
  });
});

describe('species', () => {
  it('have their name and family for all modes', () => {
    expect(fromDaybook).toBe(englishName);
    expect(englishName('mr-mime')).toBe('Mr. Mime');
    expect(englishName('deoxys-normal')).toBe('Deoxys');
    expect(englishName('porygon-z')).toBe('Porygon-Z');
    expect(familyOf(TRAITS, 25).map((t) => t.name)).toEqual(['pikachu', 'raichu', 'pichu']);
    expect(familyOf(TRAITS, 9999)).toEqual([]);
  });
});
