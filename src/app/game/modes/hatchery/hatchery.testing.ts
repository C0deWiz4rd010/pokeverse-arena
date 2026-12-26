/** Data and animals for the specs of the Hatchery: the shipped lines and moves. */
import breedingFile from '../../../../../public/data/breeding.json';
import traitFile from '../../../../../public/data/traits.json';
import { parseBreeding } from '../../../core/api/breeding-data';
import { parseTraits } from '../../../core/api/trait-index';
import { DITTO } from './compat';
import type { Animal, EggContext, Sex } from './types';

export const TRAITS = parseTraits(traitFile);
export const DATA = parseBreeding(breedingFile, TRAITS);

const dexOf = (name: string): number => {
  const trait = TRAITS.find((t) => t.name === name);
  if (!trait || (trait.id !== DITTO && !DATA.lines.has(trait.id))) throw new Error(`no ${name}`);
  return trait.id;
};

/** The id of a special move. */
export const moveId = (slug: string): number => {
  for (const [id, name] of DATA.slug) if (name === slug) return id;
  throw new Error(`no ${slug}`);
};

let nextId = 1;

/** An animal by the name of its line; moves are slugs and start their chain here. */
export function animal(
  name: string,
  sex: Sex,
  moves: readonly string[] = [],
  over: Partial<Animal> = {},
): Animal {
  return {
    id: nextId++,
    dex: dexOf(name),
    sex,
    nature: 0,
    ivs: [10, 10, 10, 10, 10, 10],
    moves: moves.map((slug) => ({ id: moveId(slug), links: 1 })),
    gen: 0,
    judged: false,
    shiny: false,
    from: null,
    ...over,
  };
}

/** The first egg of a pair in a run without any item. */
export const context = (over: Partial<EggContext> = {}): EggContext => ({
  seed: 'hatchery:2027-01-15',
  eggNo: 1,
  id: 500,
  last: null,
  everstone: null,
  bracer: null,
  incubator: false,
  wanted: new Set(),
  data: DATA,
  ...over,
});
