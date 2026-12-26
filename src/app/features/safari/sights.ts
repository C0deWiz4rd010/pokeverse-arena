/** Who lives on a way, and who waits there next, as the camp and the picture on the trail show it. */
import type { Trait } from '../../core/api/trait-index';
import { isKnown, pointsNow } from '../../game/modes/safari/score';
import type { SafariArea, SafariMeta, SafariState, Way } from '../../game/modes/safari/types';

export interface Sight {
  readonly id: number;
  /** PokéAPI slug. */
  readonly name: string;
  /** Points of the next one. */
  readonly points: number;
  /** Caught in this run already, so it brings half. */
  readonly known: boolean;
  /** Where it waits; only through the binoculars. */
  readonly way?: Way;
}

export interface Sights {
  /** The three most common species. */
  readonly common: readonly Sight[];
  /** How many more live there. */
  readonly more: number;
  /** How many of all of them the Safari book of this area does not have yet. */
  readonly unseen: number;
}

const SHOWN = 3;

type Caught = Pick<SafariState, 'bag' | 'done'>;

/** One species with what the next one of it brings; empty without its traits. */
function sight(id: number, state: Caught, traits: readonly Trait[]): Sight[] {
  const mon = traits[id - 1];
  if (!mon) return [];
  const known = isKnown(state, id);
  return [{ id, name: mon.name, points: pointsNow(mon.capture, known), known }];
}

/** What the binoculars show: one Pokémon for each way. */
export const sightsAhead = (
  seen: readonly { readonly id: number; readonly way: Way }[],
  state: Caught,
  traits: readonly Trait[],
): Sight[] =>
  seen.flatMap(({ id, way }) => sight(id, state, traits).map((one) => ({ ...one, way })));

export function sightsOf(
  area: SafariArea,
  way: Way,
  state: Caught,
  traits: readonly Trait[],
  book: SafariMeta['book'],
): Sights {
  const spots = area.ways[way];
  return {
    common: spots.slice(0, SHOWN).flatMap(([id]) => sight(id, state, traits)),
    more: Math.max(0, spots.length - SHOWN),
    unseen: spots.filter(([id]) => !book[area.id]?.includes(id)).length,
  };
}
