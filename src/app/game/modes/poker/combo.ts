/** Which cards belong together, and what a combo is worth. */
import type { Trait } from '../../../core/api/trait-index';
import { slugsOf } from '../trait-words';
import { bossOf } from './bosses';
import { FEATURES, WORDS, type BossId, type Feature, type Group } from './types';

/** Bonus in percent for 3, 4 and 5 cards. */
export const BONUS: Readonly<Record<Feature, readonly [number, number, number]>> = {
  color: [60, 150, 400],
  type: [50, 150, 350],
  shape: [40, 120, 300],
  egg: [20, 80, 200],
};
/** A combo starts with this many cards; more than {@link MAX_SIZE} bring nothing. */
export const MIN_SIZE = 3;
export const MAX_SIZE = 5;

/** Before this round only the two features count that one sees at a glance. */
export const ALL_COUNT_FROM = 4;
const EASY_FEATURES: readonly Feature[] = ['color', 'type'];

/** The words of a card that can make a combo: one or two types or egg groups, else at most one. */
export const wordsOf = (mon: Trait, feature: Feature): readonly string[] =>
  slugsOf(mon, feature).filter((slug) => WORDS[feature].includes(slug));

/** The features that count in a round. */
export function countingFeatures(round: number, boss: BossId | null): readonly Feature[] {
  const muted = (boss && bossOf(boss).mutes) ?? [];
  return (round < ALL_COUNT_FROM ? EASY_FEATURES : FEATURES).filter((f) => !muted.includes(f));
}

/** Every group of the cards, single cards too, in the order of the features and of `WORDS`. */
export function groupsIn(mons: readonly Trait[], features: readonly Feature[]): Group[] {
  return features.flatMap((feature) => {
    const byWord = new Map<string, number[]>();
    mons.forEach((mon, i) => {
      for (const word of wordsOf(mon, feature)) {
        const at = byWord.get(word);
        if (at) at.push(i);
        else byWord.set(word, [i]);
      }
    });
    const order = WORDS[feature];
    return [...byWord]
      .map(([word, at]) => ({ feature, word, at }))
      .sort((a, b) => order.indexOf(a.word) - order.indexOf(b.word));
  });
}
