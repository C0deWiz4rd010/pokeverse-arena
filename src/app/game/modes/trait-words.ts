/**
 * The words for what two species can have in common: PokéAPI slugs to English UI texts, which are
 * the keys of the German ones. One table for all modes, so a group has the same name everywhere.
 */
import type { Trait } from '../../core/api/trait-index';
import { titleCase } from '../../core/ui/format';
import { POKEMON_TYPES } from '../../core/utils/type-chart';

export type TraitFeature = 'type' | 'egg' | 'color' | 'shape';

const titled = (slugs: readonly string[]): Record<string, string> =>
  Object.fromEntries(slugs.map((slug) => [slug, titleCase(slug)]));

/** The label of every slug in `traits.json`; a spec checks that none is missing. */
export const TRAIT_LABELS: Readonly<Record<TraitFeature, Readonly<Record<string, string>>>> = {
  type: titled(POKEMON_TYPES),
  // Written out where the games use another name than the slug.
  egg: {
    ...titled(['monster', 'plant', 'dragon', 'bug', 'flying', 'fairy', 'mineral', 'ditto']),
    ground: 'Field',
    water1: 'Water 1',
    water2: 'Water 2',
    water3: 'Water 3',
    humanshape: 'Human-Like',
    indeterminate: 'Amorphous',
    'no-eggs': 'Undiscovered',
  },
  color: titled([
    'green',
    'red',
    'blue',
    'white',
    'brown',
    'yellow',
    'purple',
    'pink',
    'gray',
    'black',
  ]),
  shape: titled([
    'quadruped',
    'upright',
    'armor',
    'squiggle',
    'bug-wings',
    'wings',
    'humanoid',
    'legs',
    'blob',
    'heads',
    'tentacles',
    'arms',
    'fish',
    'ball',
  ]),
};

/** The slugs of one feature of a species: one or two types or egg groups, else one. */
export function slugsOf(mon: Trait, feature: TraitFeature): readonly string[] {
  switch (feature) {
    case 'type':
      return mon.types;
    case 'egg':
      return mon.eggGroups;
    default:
      return [mon[feature]];
  }
}

/** The values of one feature of a species, as English UI texts. */
export function traitWords(mon: Trait, feature: TraitFeature): string[] {
  const labels = TRAIT_LABELS[feature];
  // A newer data file may know a word this table does not have yet.
  return slugsOf(mon, feature).map((slug) => labels[slug] ?? titleCase(slug));
}
