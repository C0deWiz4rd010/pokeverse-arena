/**
 * Species pools for the themed tournament modes and sampling without replacement. Pure and
 * request-free: the Legendary Cup draws from a fixed list of legendary, mythical and
 * pseudo-legendary species; the Little Cup filter judges a species record (unevolved, not
 * legendary, low base-stat total).
 */

/**
 * Legendary and mythical species (Gen 1–9) plus the 600-BST pseudo-legendaries — the "titans
 * only" pool. Weak pre-evolutions of legendaries (Cosmog, Cosmoem, Meltan, Kubfu, Type: Null,
 * Poipole) are left out on purpose.
 */
export const LEGENDARY_POOL: readonly number[] = [
  // Gen 1–2
  144, 145, 146, 149, 150, 151, 243, 244, 245, 248, 249, 250, 251,
  // Gen 3
  373, 376, 377, 378, 379, 380, 381, 382, 383, 384, 385, 386,
  // Gen 4
  445, 480, 481, 482, 483, 484, 485, 486, 487, 488, 489, 490, 491, 492, 493,
  // Gen 5
  494, 635, 638, 639, 640, 641, 642, 643, 644, 645, 646, 647, 648, 649,
  // Gen 6
  706, 716, 717, 718, 719, 720, 721,
  // Gen 7
  773, 784, 785, 786, 787, 788, 791, 792, 800, 801, 802, 807, 809,
  // Gen 8
  887, 888, 889, 890, 892, 893, 894, 895, 896, 897, 898, 905,
  // Gen 9
  998, 1001, 1002, 1003, 1004, 1007, 1008, 1014, 1015, 1016, 1017, 1024, 1025,
];

/** Highest base-stat total a Little Cup entrant may have. */
export const LITTLE_CUP_MAX_BST = 420;

/** The species facts the Little Cup filter needs (a subset of the PokéAPI species record). */
export interface SpeciesFacts {
  readonly evolves_from_species: unknown;
  readonly is_legendary: boolean;
  readonly is_mythical: boolean;
}

/** Little Cup: an unevolved, non-legendary species with a low base-stat total. */
export function isLittleCupEligible(species: SpeciesFacts, bst: number): boolean {
  return (
    species.evolves_from_species === null &&
    !species.is_legendary &&
    !species.is_mythical &&
    bst <= LITTLE_CUP_MAX_BST
  );
}

/**
 * Draw up to `n` distinct ids from `pool`, skipping any in `exclude` (sampling without
 * replacement — a field never sees the same species twice while the pool lasts).
 */
export function sampleDistinct(
  pool: readonly number[],
  n: number,
  exclude: ReadonlySet<number> = new Set(),
  random: () => number = Math.random,
): number[] {
  const free = [...new Set(pool)].filter((id) => !exclude.has(id));
  for (let i = free.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [free[i], free[j]] = [free[j]!, free[i]!];
  }
  return free.slice(0, Math.max(0, n));
}
