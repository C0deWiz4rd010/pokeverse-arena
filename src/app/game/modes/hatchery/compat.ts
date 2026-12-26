/** Who can lay an egg with whom (docs/hatchery-contract.md, 2.2). Relatives may, as in the games. */
import type { Animal, Breeding } from './types';

/** Fits every line and has no line of its own. */
export const DITTO = 132;

/** What this file needs to know: an animal of the stable, or a fact of the search. */
export type Mate = Pick<Animal, 'id' | 'dex' | 'sex'>;

/** Why two do not fit, as the player gets to read it. */
export const MISFITS = {
  dittos: 'Two Ditto never lay an egg.',
  /** {0} = the first one without a sex. */
  sexless: '{0} has no sex and only fits Ditto.',
  females: 'Both are female.',
  males: 'Both are male.',
  /** {0} and {1} = the groups of each. */
  groups: 'They share no egg group: {0} / {1}.',
} as const;

/** `incomplete`: a place is empty or both hold the same animal, so there is nothing to explain. */
export type Misfit = 'incomplete' | keyof typeof MISFITS;

export type Fit =
  /** The egg groups they share, as slugs; none with a Ditto, which fits without one. */
  | { readonly ok: true; readonly groups: readonly string[] }
  | { readonly ok: false; readonly why: Misfit };

const no = (why: Misfit): Fit => ({ ok: false, why });

/** Whether the two are a pair; the first reason against it counts. */
export function fits(a: Mate | null, b: Mate | null, data: Breeding): Fit {
  if (!a || !b || a.id === b.id) return no('incomplete');
  const dittos = [a, b].filter((mate) => mate.dex === DITTO).length;
  if (dittos === 2) return no('dittos');
  const [one, two] = [data.lines.get(a.dex), data.lines.get(b.dex)];
  if (dittos === 1) {
    // A line the data no longer have (a save from before) must not pass as a pair.
    return one || two ? { ok: true, groups: [] } : no('groups');
  }
  if (a.sex === 'n' || b.sex === 'n') return no('sexless');
  if (a.sex === b.sex) return no(a.sex === 'f' ? 'females' : 'males');
  if (!one || !two || (one.mask & two.mask) === 0) return no('groups');
  return { ok: true, groups: one.groups.filter((group) => two.groups.includes(group)) };
}

/** The one of a fitting pair whose line the child belongs to: the female, or who is with a Ditto. */
export function motherOf<T extends Mate>(a: T, b: T): T {
  if (a.dex === DITTO) return b;
  if (b.dex === DITTO) return a;
  return a.sex === 'f' ? a : b;
}
