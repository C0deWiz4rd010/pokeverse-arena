/** Words for the four features of the bridge puzzle (PokéAPI slugs to English UI text). */
import type { Trait } from '../../../core/api/trait-index';
import { titleCase } from '../../../core/ui/format';
import { NEVER_COUNTS, type BridgeFeature } from '../../../game/modes/daybook/bridge';

export const FEATURE_NAMES: Readonly<Record<BridgeFeature, string>> = {
  type: 'Type',
  egg: 'Egg group',
  color: 'Color',
  shape: 'Shape',
};

export const GOAL_FILTERS: Readonly<Record<BridgeFeature, string>> = {
  type: 'Goal type',
  egg: 'Goal egg group',
  color: 'Goal color',
  shape: 'Goal shape',
};

/** Egg groups whose title-cased slug is not the games' name. */
const EGG_GROUPS: Readonly<Record<string, string>> = {
  ground: 'Field',
  water1: 'Water 1',
  water2: 'Water 2',
  water3: 'Water 3',
  humanshape: 'Human-Like',
  indeterminate: 'Amorphous',
  [NEVER_COUNTS]: 'Undiscovered (never counts)',
};

const SHAPES: Readonly<Record<string, string>> = { 'bug-wings': 'Bug Wings' };

/** The values of one feature of a species, as English UI texts. */
export function featureWords(mon: Trait, feature: BridgeFeature): string[] {
  switch (feature) {
    case 'type':
      return mon.types.map(titleCase);
    case 'egg':
      return mon.eggGroups.map((group) => EGG_GROUPS[group] ?? titleCase(group));
    case 'color':
      return [titleCase(mon.color)];
    default:
      return [SHAPES[mon.shape] ?? titleCase(mon.shape)];
  }
}

/** The values two species have in common. */
export function sharedWords(a: Trait, b: Trait, feature: BridgeFeature): string[] {
  const theirs = new Set(featureWords(b, feature));
  if (feature === 'egg') theirs.delete(EGG_GROUPS[NEVER_COUNTS]!);
  return featureWords(a, feature).filter((word) => theirs.has(word));
}
