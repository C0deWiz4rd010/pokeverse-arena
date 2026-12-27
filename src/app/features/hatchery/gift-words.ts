/** What the reputation brings, in words. The start page lists it, the result tells what is new. */
import { levelOf } from '../../game/modes/hatchery/score';
import { GIFTS } from '../../game/modes/hatchery/start';

/** One sentence for each level from 1 on; gift-words.spec.ts checks the numbers against the rules. */
export const GIFT_TEXTS: readonly string[] = [
  'You choose from 11 Pokémon.',
  'You start with 150 Taler.',
  'Seven Pokémon come along.',
  'You choose from 12 Pokémon.',
  'The Power Bracer is there from the start.',
];

/** What is open at this level. The bigger choice takes the place of the smaller one. */
export const openGifts = (level: number): readonly string[] =>
  GIFT_TEXTS.filter((_, i) => i < level && !(i + 1 === GIFTS.offer && level >= GIFTS.offerMore));

/** What the last `earned` of these points have opened. */
export const newGifts = (points: number, earned: number): readonly string[] =>
  GIFT_TEXTS.slice(levelOf(points - earned), levelOf(points));
