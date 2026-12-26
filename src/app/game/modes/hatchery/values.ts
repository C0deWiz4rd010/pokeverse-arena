/** The six values of an animal before the judge has seen it: one sentence about the highest. */
import type { Six, Stat } from './types';

/** One per {@link Stat}. They are ours: PokéAPI's sentences are not part of the data. */
export const VALUE_HINTS = [
  'Loves to eat',
  'Proud of its power',
  'Sturdy body',
  'Very curious',
  'Strong will',
  'Loves to run',
] as const satisfies Record<Stat, string>;

/** The highest value; of equal ones the first. `VALUE_HINTS` has its sentence. */
export const hintOf = (ivs: Six): Stat => ivs.indexOf(Math.max(...ivs)) as Stat;
