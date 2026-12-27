/**
 * What the trainer profile counts of Rift Hunter. The profile is part of the start of the app, so this
 * file knows nothing but the save.
 */
import { asCount, isRecord, type Guard } from '../../core/storage/guards';

export const RIFT_META_KEY = 'modes:rift:meta';

export interface RiftFacts {
  /** Runs won, free or daily. */
  readonly wins: number;
  /** With so many different Pokémon. */
  readonly heroes: number;
  /** A run was won at this level of risk or a higher one; 0 also stands for no win at all. */
  readonly risk: number;
}

export const NO_RIFT_FACTS: RiftFacts = { wins: 0, heroes: 0, risk: 0 };

/** As in `data/kits.ts`, which would bring the rules along; a spec compares them. */
export const FACT_HEROES: readonly number[] = [
  25, 1, 4, 7, 133, 448, 473, 169, 105, 823, 150, 212, 248, 94, 149, 359, 376, 35,
];
/** As in `risk.ts`. */
export const FACT_RISKS = 5;

/**
 * Read them from the stored progress; what is damaged counts as nothing, like in `asRiftMeta`: an
 * achievement stays for good. The save knows which level is open and not at which you won, but only a
 * win at a level opens the next one.
 */
export const asRiftFacts: Guard<RiftFacts> = (v) => {
  if (!isRecord(v) || v['v'] !== 1) return undefined;
  const { won } = v;
  const heroes = Array.isArray(won) ? FACT_HEROES.filter((one) => won.includes(one)).length : 0;
  const wins = Math.max(heroes, asCount(v['wins']) ?? 0);
  const open = asCount(v['risk']) ?? 0;
  return { wins, heroes, risk: wins && open && open <= FACT_RISKS ? open - 1 : 0 };
};
