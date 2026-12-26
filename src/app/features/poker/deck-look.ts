/** Three cards out of each starter deck that show what it is about. The specs look them up in it. */
import type { DeckId } from '../../game/modes/poker/types';

export const DECK_LOOK: Readonly<Record<DeckId, readonly [number, number, number]>> = {
  meadow: [399, 133, 506],
  tide: [60, 7, 728],
  ember: [77, 58, 725],
  grove: [495, 1, 810],
  sky: [396, 16, 722],
  dusk: [23, 92, 109],
};

/** The hand the rules are explained with: three blue cards of water and one that only brings chips. */
export const EXAMPLE = [7, 60, 728] as const;
