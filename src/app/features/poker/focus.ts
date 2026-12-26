/** What a deck is built around, and what a card shares with it: the shop and the pickers mark that. */
import type { Trait } from '../../core/api/trait-index';
import { wordsOf } from '../../game/modes/poker/combo';
import { focusOf } from '../../game/modes/poker/deck';
import { FEATURES } from '../../game/modes/poker/types';
import type { CardTag } from './hand-card';

/** The most frequent color, type, shape and egg group of a deck. */
export const focusTags = (
  deck: readonly number[],
  traits: readonly Trait[],
): readonly CardTag[] => {
  const focus = focusOf(deck, traits);
  return FEATURES.flatMap((feature) => {
    const word = focus[feature];
    return word === null ? [] : [{ feature, word }];
  });
};

/** Those of the tags that a card has too. */
export const sharedTags = (mon: Trait, tags: readonly CardTag[]): readonly CardTag[] =>
  tags.filter(({ feature, word }) => wordsOf(mon, feature).includes(word));
