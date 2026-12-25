/** Who lives on a way, as the cards at camp and the picture on the trail show it. */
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

export function sightsOf(
  area: SafariArea,
  way: Way,
  state: Pick<SafariState, 'bag' | 'done'>,
  traits: readonly Trait[],
  book: SafariMeta['book'],
): Sights {
  const spots = area.ways[way];
  return {
    common: spots.slice(0, SHOWN).flatMap(([id]) => {
      const mon = traits[id - 1];
      if (!mon) return [];
      const known = isKnown(state, id);
      return [{ id, name: mon.name, points: pointsNow(mon.capture, known), known }];
    }),
    more: Math.max(0, spots.length - SHOWN),
    unseen: spots.filter(([id]) => !book[area.id]?.includes(id)).length,
  };
}
