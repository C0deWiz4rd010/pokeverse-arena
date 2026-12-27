/** Who can go into the rift, with one honest sentence on how it plays. English keys, for `t`. */
import type { PokemonType } from '../../../core/utils/type-chart';
import { KITS } from '../../../game/rift/data/kits';
import { speciesBase } from '../../../game/rift/data/rift-data';
import { FREE_HEROES } from '../../../game/rift/meta';

export interface Hero {
  readonly species: number;
  /** Names it, for `pvSpecies`. */
  readonly slug: string;
  readonly types: readonly PokemonType[];
  readonly text: string;
  /** For whom it is, where that makes a difference. */
  readonly tag?: 'easy' | 'hard';
}

/**
 * The tags follow the beginner of `tools/rift-sim.mjs` (`--runs --bot simple`, 55 runs each): it wins
 * 38 % with Pikachu, 22 and 13 % with Bulbasaur and Charmander, and at most 5 % with the others.
 */
const WORDS: Readonly<Record<number, Pick<Hero, 'text' | 'tag'>>> = {
  25: {
    text: 'Very fast. Its lightning hits everybody around it, but it cannot take much itself.',
    tag: 'easy',
  },
  1: { text: 'Plants seeds on the ground that hit again and again.' },
  4: { text: 'Quick. Its flames hit foes in front of it and all around it.' },
  7: { text: 'Slow but tough. Shoots through whole rows of foes.', tag: 'hard' },
  133: { text: 'Bites and shouts, so it has to get close to its foes.', tag: 'hard' },
  448: { text: 'Throws waves of aura and dashes right through its foes.', tag: 'hard' },
};

export const HERO_TAGS: Readonly<Record<NonNullable<Hero['tag']>, string>> = {
  easy: 'Good first choice',
  hard: 'Needs practice',
};

/** Those you can choose. The camp (D-9) adds the ones it has unlocked. */
export const HEROES: readonly Hero[] = FREE_HEROES.map((species) => ({
  species,
  slug: slugOf(species),
  types: speciesBase(species)!.types,
  ...WORDS[species]!,
}));

/** The name of a Pokémon with a kit, as a slug. */
export function slugOf(species: number): string {
  return KITS.find((kit) => kit.species === species)?.slug ?? '';
}
