import traitFile from '../../../../../public/data/traits.json';
import { parseTraits } from '../../../core/api/trait-index';
import { compareGuess, isFamilyMiss } from './compare';

const traits = parseTraits(traitFile);

describe('compareGuess', () => {
  it('says which types, generation and weight the target has', () => {
    // Guess Bulbasaur (grass/poison, 69 hg), target Lucario (#448, fighting/steel, 540 hg).
    expect(compareGuess(1, 448, traits)).toEqual({
      id: 1,
      types: [
        { type: 'grass', hit: false },
        { type: 'poison', hit: false },
      ],
      generation: 'later',
      weight: 'heavier',
      family: false,
    });
    expect(compareGuess(448, 1, traits)).toMatchObject({
      generation: 'earlier',
      weight: 'lighter',
    });
  });

  it('marks a family member, but not the target itself', () => {
    expect(compareGuess(1, 3, traits)).toMatchObject({
      generation: 'same',
      weight: 'heavier',
      family: true,
      types: [
        { type: 'grass', hit: true },
        { type: 'poison', hit: true },
      ],
    });
    expect(isFamilyMiss(3, 3, traits)).toBe(false);
  });

  it('knows nothing about an unknown id', () => {
    expect(compareGuess(0, 1, traits)).toBeNull();
  });
});
