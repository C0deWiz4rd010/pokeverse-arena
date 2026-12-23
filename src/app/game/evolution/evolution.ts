/**
 * Pure level-up evolution helpers. Parses a PokéAPI evolution chain into a
 * species → next-evolution map (level-up trigger only) and decides whether a
 * Pokémon should evolve at a given level. Friendship evolutions have their own
 * map; item and trade evolutions are ignored.
 */
import { idFromUrl } from '../../core/api/pokeapi-endpoints';
import type {
  ChainLinkDto,
  EvolutionChainDto,
  EvolutionDetailDto,
} from '../../core/dto/pokeapi.dto';
import type { DayNight, TimeBand } from '../rpg/time';

export interface EvoStep {
  readonly to: string;
  readonly toId: number;
  readonly minLevel: number;
}

/** species name → the level-up evolution it can undergo (if any). */
export function levelUpEvolutions(chain: EvolutionChainDto): Record<string, EvoStep> {
  const out: Record<string, EvoStep> = {};
  const walk = (link: ChainLinkDto): void => {
    for (const next of link.evolves_to) {
      const detail = next.evolution_details.find(
        (d) => d.trigger?.name === 'level-up' && d.min_level != null,
      );
      if (detail && detail.min_level != null) {
        out[link.species.name] = {
          to: next.species.name,
          toId: idFromUrl(next.species.url),
          minLevel: detail.min_level,
        };
      }
      walk(next);
    }
  };
  walk(chain.chain);
  return out;
}

/** The evolution a species should undergo at `level`, or null. */
export function evolutionAt(
  map: Record<string, EvoStep>,
  species: string,
  level: number,
): EvoStep | null {
  const e = map[species];
  return e && level >= e.minLevel ? e : null;
}

export interface FriendStep {
  readonly to: string;
  readonly toId: number;
  readonly minHappiness: number;
  readonly time: '' | DayNight;
}

/** The highest friendship asked for, so "trusts you" always means "may evolve". */
const FRIEND_CAP = 160;

/** Friendship alone: no level, item, move or place, and nothing this game has no notion of. */
function byFriendship(d: EvolutionDetailDto): boolean {
  return (
    d.trigger?.name === 'level-up' &&
    d.min_happiness != null &&
    d.min_level == null &&
    !d.item &&
    !d.held_item &&
    !d.known_move &&
    !d.known_move_type &&
    !d.location &&
    d.gender == null &&
    d.min_affection == null &&
    ['', 'day', 'night'].includes(d.time_of_day)
  );
}

/** species name → its friendship evolutions. A species that evolves by level never takes these. */
export function friendshipEvolutions(
  chain: EvolutionChainDto,
): Record<string, readonly FriendStep[]> {
  const byLevel = levelUpEvolutions(chain);
  const out: Record<string, readonly FriendStep[]> = {};
  const walk = (link: ChainLinkDto): void => {
    const steps = link.evolves_to.flatMap((next) =>
      next.evolution_details.filter(byFriendship).map((d) => ({
        to: next.species.name,
        toId: idFromUrl(next.species.url),
        minHappiness: Math.min(d.min_happiness!, FRIEND_CAP),
        time: d.time_of_day as FriendStep['time'],
      })),
    );
    if (steps.length && !byLevel[link.species.name]) out[link.species.name] = steps;
    link.evolves_to.forEach(walk);
  };
  walk(chain.chain);
  return out;
}

/** The friendship evolution open now; dawn and dusk count as day. */
export function friendshipAt(
  map: Record<string, readonly FriendStep[]>,
  species: string,
  happiness: number,
  band: TimeBand,
): FriendStep | null {
  const now: DayNight = band === 'night' ? 'night' : 'day';
  return (
    map[species]?.find((s) => happiness >= s.minHappiness && (!s.time || s.time === now)) ?? null
  );
}
