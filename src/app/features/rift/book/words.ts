/** What the collector's book says besides the texts of the cards. English keys, for `t`. */
import type { ArchetypeId, BoonId } from '../../../game/rift/types';

/** What each kind of foe does, see `docs/rift-contract.md`, section 5. */
export const FOE_WORDS: Readonly<Record<ArchetypeId, string>> = {
  swarmer: 'Comes in crowds and attacks up close.',
  runner: 'Takes aim at you and then dashes in a straight line.',
  shooter: 'Keeps away from you and shoots.',
  thrower: 'Keeps away and throws at the place where you stand.',
  guard: 'Slow and tough. Hits from the front hurt it much less.',
  caller: 'Keeps away and calls more foes.',
};

/** These three only lie on the table when they would do something. */
export const NEEDS: Readonly<Partial<Record<BoonId, string>>> = {
  'fire-passive': 'It only comes once your attacks or cards can burn foes.',
  'ice-passive': 'It only comes once your attacks or cards can slow foes down.',
  'water-passive': 'It only comes once your attacks or cards can push foes.',
};
