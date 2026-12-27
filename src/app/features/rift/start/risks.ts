/** What each level of risk adds, in one honest sentence. English keys, for `t`. */
import type { RiskLevel } from '../../../game/rift/types';

export const RISK_TEXTS: Readonly<Record<RiskLevel, string>> = {
  0: 'Everything as you know it.',
  1: 'Foes and bosses have 15% more HP.',
  2: 'You see attacks for a shorter time before they hit.',
  3: 'Foes attack more often, and one more of them at the same time.',
  4: 'Everything that heals you gives back only half as much.',
  5: 'Bosses use their hardest attacks right from the start.',
};
