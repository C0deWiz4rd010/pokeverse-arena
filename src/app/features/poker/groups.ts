/** The groups the table offers: which cards of a hand belong together, best first. */
import type { Trait } from '../../core/api/trait-index';
import { awake } from '../../game/modes/poker/bosses';
import { charmOf } from '../../game/modes/poker/charms';
import {
  BONUS,
  MAX_SIZE,
  MIN_SIZE,
  countingFeatures,
  groupsIn,
} from '../../game/modes/poker/combo';
import { cardChips } from '../../game/modes/poker/score';
import type { Feature, Group, HandCtx } from '../../game/modes/poker/types';

export const LETTERS = ['A', 'B', 'C', 'D'] as const;

/** A group with the letter that stands on its cards too. */
export interface LetterGroup extends Group {
  readonly letter: (typeof LETTERS)[number];
  /** What a press on it selects: at most five cards, those with the most chips. */
  readonly pick: readonly number[];
}

/** What a group of this size would pay; two cards count as if a third one came. */
function worthOf(feature: Feature, size: number, { charms, boss }: HandCtx): number {
  const base = BONUS[feature][Math.min(MAX_SIZE, Math.max(MIN_SIZE, size)) - MIN_SIZE]!;
  return awake(charms, boss)
    .map(charmOf)
    .filter((charm) => charm.bonus === feature)
    .reduce((bonus, { n }) => Math.floor((bonus * n) / 100), base);
}

/**
 * The four best groups of two or more cards: the biggest first, of equal ones the one that pays
 * more. A feature that does not count in this round is not there at all.
 */
export function letterGroups(
  hand: readonly Trait[],
  ctx: HandCtx,
  traits: readonly Trait[],
): readonly LetterGroup[] {
  const chips = hand.map((mon) => cardChips(mon, ctx, traits));
  return groupsIn(hand, countingFeatures(ctx.round, ctx.boss))
    .filter(({ at }) => at.length > 1)
    .map((group) => ({ group, worth: worthOf(group.feature, group.at.length, ctx) }))
    .sort((a, b) => b.group.at.length - a.group.at.length || b.worth - a.worth)
    .slice(0, LETTERS.length)
    .map(({ group }, i) => ({
      ...group,
      letter: LETTERS[i]!,
      pick: [...group.at]
        .sort((a, b) => chips[b]! - chips[a]!)
        .slice(0, MAX_SIZE)
        .sort((a, b) => a - b),
    }));
}
