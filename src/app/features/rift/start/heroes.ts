/** Who can go into the rift, with one honest sentence on how it plays. English keys, for `t`. */
import type { PokemonType } from '../../../core/utils/type-chart';
import { KITS } from '../../../game/rift/data/kits';
import { speciesBase } from '../../../game/rift/data/rift-data';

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
 * The tags follow the beginner of `tools/rift-sim.mjs` (`--runs --bot simple`, at least 200 runs each,
 * nothing from the camp). `easy` wins as often as Pikachu (31 %) or more: Clefairy 69, Gengar 60,
 * Crobat 51. `hard` wins at most every fifteenth run. All others are between 8 and 26 %.
 */
const WORDS: Readonly<Record<number, readonly [text: string, tag?: Hero['tag']]>> = {
  25: [
    'Very fast. Its lightning hits everybody around it, but it cannot take much itself.',
    'easy',
  ],
  1: ['Plants seeds on the ground that hit again and again.'],
  4: ['Quick. Its flames hit foes in front of it and all around it.'],
  7: ['Slow but tough. Shoots through whole rows of foes.', 'hard'],
  133: ['Bites and shouts, so it has to get close to its foes.', 'hard'],
  448: ['Throws waves of aura and dashes right through its foes.', 'hard'],
  473: ['Tough. Its ice flies far, but its hardest blow hurts it too.', 'hard'],
  169: ['Very fast. Poisons the ground and hits foes all around it.', 'easy'],
  105: ['Very slow. Its bone flies through whole rows of foes.', 'hard'],
  823: ['Tough. Fights up close, and its fastest attack hurts it too.'],
  150: ['Fast. Fights from afar, and its first attack finds its target by itself.'],
  212: ['Dashes right through its foes and cuts them up close.'],
  248: ['Tough but slow. Bites, throws rocks and makes the ground shake.', 'hard'],
  94: ['Very fast, but it cannot take much. One of its attacks heals it.', 'easy'],
  149: ['Sends storms ahead of it and strikes hard up close.', 'hard'],
  359: ['Bites, dashes and hits all around it, but it cannot take much itself.'],
  376: ['Tough. Has to get close to its foes for its heavy blows.', 'hard'],
  35: ['Slow, but it hits foes all around it, and one attack heals it.', 'easy'],
};

export const HERO_TAGS: Readonly<Record<NonNullable<Hero['tag']>, string>> = {
  easy: 'Good first choice',
  hard: 'Needs practice',
};

/** A Pokémon with a kit, whether it is yours already or still in the camp. */
export function heroOf(species: number): Hero {
  const [text, tag] = WORDS[species]!;
  return { species, slug: slugOf(species), types: speciesBase(species)!.types, text, tag };
}

/** The name of a Pokémon with a kit, as a slug. */
export function slugOf(species: number): string {
  return KITS.find((kit) => kit.species === species)?.slug ?? '';
}
