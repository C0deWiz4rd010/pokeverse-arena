import traitFile from '../../../../../public/data/traits.json';
import { TRAITS, card, dex } from './cards.testing';
import { BONUS, countingFeatures, groupsIn, wordsOf } from './combo';
import { FEATURES, WORDS } from './types';

describe('the words of the features', () => {
  it('are exactly those of the data file, each once, without the two that make no combo', () => {
    const inFile = {
      color: traitFile.colors,
      type: traitFile.types,
      shape: traitFile.shapes,
      egg: traitFile.eggGroups.filter((slug) => slug !== 'no-eggs' && slug !== 'ditto'),
    };
    for (const feature of FEATURES)
      expect([...WORDS[feature]].sort(), feature).toEqual([...inFile[feature]].sort());
    // The saved combo book has one digit for each.
    expect(FEATURES.map((feature) => WORDS[feature].length)).toEqual([10, 18, 14, 13]);
  });

  it('are one or two per card, and none for an egg group without partners', () => {
    expect(wordsOf(dex(12), 'type')).toEqual(['flying', 'bug']);
    expect(wordsOf(dex(79), 'egg')).toEqual(['monster', 'water1']);
    expect(wordsOf(dex(12), 'color')).toEqual(['white']);
    expect(wordsOf(dex(132), 'egg')).toEqual([]);
    expect(wordsOf(dex(150), 'egg')).toEqual([]);
    for (const mon of TRAITS)
      for (const feature of ['color', 'type', 'shape'] as const)
        expect(wordsOf(mon, feature).length, mon.name).toBeGreaterThan(0);
  });
});

describe('groups', () => {
  it('hold the positions of their cards, and a card with two types is in both', () => {
    const mons = [
      card({ types: ['water', 'bug'], color: 'blue' }),
      card({ types: ['bug'], color: 'green' }),
      card({ types: ['water'], color: 'blue' }),
    ];
    expect(groupsIn(mons, ['color', 'type'])).toEqual([
      { feature: 'color', word: 'green', at: [1] },
      { feature: 'color', word: 'blue', at: [0, 2] },
      { feature: 'type', word: 'water', at: [0, 2] },
      { feature: 'type', word: 'bug', at: [0, 1] },
    ]);
    expect(groupsIn(mons, ['shape', 'egg'])).toEqual([]);
  });
});

describe('the features that count', () => {
  it('are color and type in rounds 1 to 3, then all four', () => {
    for (const round of [1, 2, 3]) expect(countingFeatures(round, null)).toEqual(['color', 'type']);
    for (const round of [4, 5, 15]) expect(countingFeatures(round, null)).toEqual(FEATURES);
  });

  it('are fewer against three of the bosses', () => {
    expect(countingFeatures(6, 'fog')).toEqual(['type', 'shape', 'egg']);
    expect(countingFeatures(6, 'jumble')).toEqual(['color', 'shape', 'egg']);
    expect(countingFeatures(6, 'mirrors')).toEqual(['color', 'type']);
    expect(countingFeatures(3, 'short')).toEqual(['color', 'type']);
  });

  it('pay more for more cards', () => {
    expect(BONUS).toEqual({
      color: [60, 150, 400],
      type: [50, 150, 350],
      shape: [40, 120, 300],
      egg: [20, 80, 200],
    });
  });
});
