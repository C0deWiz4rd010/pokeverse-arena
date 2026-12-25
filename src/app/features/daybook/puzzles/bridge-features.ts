/** Words for the four features of the bridge puzzle; most of them are those of all modes. */
import type { Trait } from '../../../core/api/trait-index';
import { NEVER_COUNTS, type BridgeFeature } from '../../../game/modes/daybook/bridge';
import { TRAIT_LABELS, traitWords } from '../../../game/modes/trait-words';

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

/** The one egg group that matches nothing here, so its word says so. */
const NO_EGGS = 'Undiscovered (never counts)';

/** The values of one feature of a species, as English UI texts. */
export function featureWords(mon: Trait, feature: BridgeFeature): string[] {
  const words = traitWords(mon, feature);
  return feature === 'egg'
    ? words.map((word) => (word === TRAIT_LABELS.egg[NEVER_COUNTS] ? NO_EGGS : word))
    : words;
}

/** The values two species have in common. */
export function sharedWords(a: Trait, b: Trait, feature: BridgeFeature): string[] {
  const theirs = new Set(featureWords(b, feature));
  if (feature === 'egg') theirs.delete(NO_EGGS);
  return featureWords(a, feature).filter((word) => theirs.has(word));
}
