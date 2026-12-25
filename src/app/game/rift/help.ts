/** The help a player can switch on (`docs/rift-contract.md`, sections 11 and 12). */
import type { Assist } from './types';

/** From no help to the most. */
export const HELP_STEPS: { readonly [K in keyof Assist]: readonly Assist[K][] } = {
  tempo: [100, 85, 70],
  warnPct: [100, 130, 160],
  damagePct: [100, 70, 40],
};

/** Whether all three are steps that exist. */
export function isHelp({ tempo, warnPct, damagePct }: Assist): boolean {
  return (
    HELP_STEPS.tempo.includes(tempo) &&
    HELP_STEPS.warnPct.includes(warnPct) &&
    HELP_STEPS.damagePct.includes(damagePct)
  );
}

/** Of each kind the stronger one: slower, longer warnings, less damage. */
export function strongerHelp(a: Assist, b: Assist): Assist {
  return {
    tempo: a.tempo < b.tempo ? a.tempo : b.tempo,
    warnPct: a.warnPct > b.warnPct ? a.warnPct : b.warnPct,
    damagePct: a.damagePct < b.damagePct ? a.damagePct : b.damagePct,
  };
}
