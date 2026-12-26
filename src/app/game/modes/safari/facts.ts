/**
 * The three numbers of the Safari that the trainer profile counts. The profile is part of the start
 * of the app, so this file knows nothing but the save.
 */
import { asCount, asIdList, isRecord, type Guard } from '../../../core/storage/guards';

export const SAFARI_META_KEY = 'modes:safari:meta';

export interface SafariFacts {
  /** Most points in one run. */
  readonly best: number;
  /** Areas whose species were all caught. */
  readonly complete: number;
  /** Runs with a star and without a scare. */
  readonly calm: number;
}

export const NO_SAFARI_FACTS: SafariFacts = { best: 0, complete: 0, calm: 0 };

/**
 * Read them from the stored progress; a damaged number counts as 0. Areas are counted like in
 * `asSafariMeta`: an achievement stays for good, so nothing damaged may bring one.
 */
export const asSafariFacts: Guard<SafariFacts> = (v) => {
  if (!isRecord(v) || v['v'] !== 1) return undefined;
  const { best, complete, calm } = v;
  return {
    best: asCount(best) ?? 0,
    complete: asIdList(complete)?.length ?? 0,
    calm: asCount(calm) ?? 0,
  };
};
