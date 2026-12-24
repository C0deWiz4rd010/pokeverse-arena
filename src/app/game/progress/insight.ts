/** What the diary can tell the player about their own battles. Pure. */
import { POKEMON_TYPES, type PokemonType } from '../../core/utils/type-chart';
import { totals, type Journal, type Tally } from './journal';
import type { SpeciesLog } from './species';

/** Wins together before a Pokémon is called the best partner. */
const PARTNER_WINS = 3;
/** Battles against a type before the diary says something about it. */
const TYPE_BATTLES = 5;

export interface Partner {
  readonly dex: number;
  readonly wins: number;
}

export interface ToughType extends Tally {
  readonly type: PokemonType;
}

/** The species with the most wins; of two with the same number, the lower one. */
export function bestPartner(log: SpeciesLog): Partner | null {
  let best: Partner | null = null;
  // Keys that are numbers come in ascending order.
  for (const [dex, [, , wins]] of Object.entries(log)) {
    if (wins >= PARTNER_WINS && wins > (best?.wins ?? 0)) best = { dex: Number(dex), wins };
  }
  return best;
}

/** No type met often enough, all of those at least half won, or one of them below half. */
export type TypeOutlook = 'unknown' | 'fine' | 'weak';

/**
 * How the player does against the types met often enough. 'weak' without a `toughType` means that
 * battles go badly everywhere, which is no reason to praise.
 */
export function typeOutlook(journal: Journal): TypeOutlook {
  const known = Object.values(journal.vsType).filter((tally) => tally.n >= TYPE_BATTLES);
  if (!known.length) return 'unknown';
  return known.every(({ n, w }) => w * 2 >= n) ? 'fine' : 'weak';
}

/**
 * The opposing type the player wins least against: fewer than half of those battles, and fewer
 * than of all battles. Of two equally hard ones, the one met more often.
 */
export function toughType(journal: Journal): ToughType | null {
  const all = totals(journal);
  let worst: ToughType | null = null;
  for (const type of POKEMON_TYPES) {
    const tally = journal.vsType[type];
    if (!tally || tally.n < TYPE_BATTLES) continue;
    const { n, w } = tally;
    // Shares are compared crosswise, so that no rounding decides.
    if (w * 2 >= n || w * all.n >= all.w * n) continue;
    const harder = worst ? worst.w * n - w * worst.n : 1;
    if (harder > 0 || (harder === 0 && n > worst!.n)) worst = { type, n, w };
  }
  return worst;
}
