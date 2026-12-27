/**
 * What the trainer profile counts of the Hatchery. The profile is part of the start of the app, so
 * this file knows nothing but the save.
 */
import { asCount, isRecord, type Guard } from '../../../core/storage/guards';

export const HATCHERY_META_KEY = 'modes:hatchery:meta';

export interface HatcheryFacts {
  /** The longest chain of a move within one run: it grows with every step into another line, also back. */
  readonly chain: number;
  /** Big orders with 31 in the value the client wished for, or without any tip before them. */
  readonly bigClean: number;
}

export const NO_HATCHERY_FACTS: HatcheryFacts = { chain: 0, bigClean: 0 };

/** Read them from the stored progress; what is damaged counts as nothing, like in `asHatcheryMeta`. */
export const asHatcheryFacts: Guard<HatcheryFacts> = (v) => {
  if (!isRecord(v) || v['v'] !== 1) return undefined;
  return { chain: asCount(v['chain']) ?? 0, bigClean: asCount(v['bigClean']) ?? 0 };
};
