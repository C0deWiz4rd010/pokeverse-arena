import type { SeededRng } from '../../core/utils/rng';
import type { SideIndex } from '../engine';
import type { TeamSet } from '../team/team-set';
import type { Pair } from './types';

export const MAX_NAME = 16;
const MAX_MOVES = 4;

/**
 * A name fit for the screen: no control or direction characters (they could turn the rest of a
 * line around), single spaces, at most {@link MAX_NAME} characters.
 */
export function cleanName(raw: string, fallback: string): string {
  const plain = raw
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ')
    .replace(/\p{Cf}/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  // By character, not by UTF-16 unit: an emoji must not be cut in half.
  return [...plain].slice(0, MAX_NAME).join('').trim() || fallback;
}

/** Two players with the same name could not be told apart. */
export function distinctNames(a: string, b: string): [string, string] {
  return a.toLocaleLowerCase() === b.toLocaleLowerCase() ? [a, `${b} 2`] : [a, b];
}

/**
 * The set without anything its species cannot have. A pasted team may ask for any move; the
 * battle would use it.
 */
export function legalSet(
  set: TeamSet,
  learnable: ReadonlySet<string>,
  abilities: ReadonlySet<string>,
): TeamSet {
  return {
    ...set,
    ability: abilities.has(set.ability) ? set.ability : '',
    moves: [...new Set(set.moves)].filter((m) => learnable.has(m)).slice(0, MAX_MOVES),
  };
}

export interface Replacement {
  readonly side: SideIndex;
  readonly to: number;
}

/**
 * Both players replace a fainted Pokémon at once: the faster newcomer comes in first, a tie is
 * decided by `coin`.
 */
export function replacementOrder(
  sends: Pair<number>,
  speeds: Pair<number>,
  coin: SeededRng,
): [Replacement, Replacement] {
  const first: Replacement = { side: 0, to: sends[0] };
  const second: Replacement = { side: 1, to: sends[1] };
  const swap = speeds[0] === speeds[1] ? coin.chance(0.5) : speeds[1] > speeds[0];
  return swap ? [second, first] : [first, second];
}
