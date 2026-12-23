import type { Trait } from '../../../core/api/trait-index';
import { generationOfDexId } from '../../../core/utils/dex';
import type { GuessFeedback } from './types';

/** What a wrong guess tells about the target; `null` for an id the traits do not know. */
export function compareGuess(
  guess: number,
  target: number,
  traits: readonly Trait[],
): GuessFeedback | null {
  const mine = traits[guess - 1];
  const theirs = traits[target - 1];
  if (!mine || !theirs) return null;
  const generation = generationOfDexId(target) - generationOfDexId(guess);
  return {
    id: guess,
    types: mine.types.map((type) => ({ type, hit: theirs.types.includes(type) })),
    generation: generation > 0 ? 'later' : generation < 0 ? 'earlier' : 'same',
    weight:
      theirs.weight > mine.weight ? 'heavier' : theirs.weight < mine.weight ? 'lighter' : 'same',
    family: isFamilyMiss(guess, target, traits),
  };
}

/** A different species of the target's evolution family. */
export function isFamilyMiss(guess: number, target: number, traits: readonly Trait[]): boolean {
  const chain = traits[guess - 1]?.chain;
  return guess !== target && chain !== undefined && chain === traits[target - 1]?.chain;
}
