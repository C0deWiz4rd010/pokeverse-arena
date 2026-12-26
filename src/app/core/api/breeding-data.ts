import { InjectionToken } from '@angular/core';
import type { Breeding, Line } from '../../game/modes/hatchery/types';
import type { Trait } from './trait-index';

/** Where the egg moves live (built by tools/gen-breeding.mjs). */
export const BREEDING_PATH = 'data/breeding.json';
const TIMEOUT_MS = 8000;

const fail = () => new Error('breeding data: unexpected format');

const list = (value: unknown, length?: number): unknown[] => {
  if (!Array.isArray(value) || (length !== undefined && value.length !== length)) throw fail();
  return value;
};

const int = (value: unknown, min: number, max = Number.MAX_SAFE_INTEGER): number => {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw fail();
  }
  return value;
};

/** A set of the values, none of which may come twice. */
function distinct<T>(values: readonly T[]): Set<T> {
  const set = new Set(values);
  if (set.size !== values.length) throw fail();
  return set;
}

/** Hatch counter → weeks. */
const weeksOf = (counter: number): Line['hatch'] =>
  counter <= 15 ? 1 : counter <= 25 ? 2 : counter <= 40 ? 3 : 4;

/**
 * Validate the file and join it with the traits; throws on anything unexpected or incomplete. A
 * line that cannot lay eggs by the traits is refused too: then the two files do not belong together.
 */
export function parseBreeding(raw: unknown, traits: readonly Trait[]): Breeding {
  const file = (raw ?? {}) as Record<string, unknown>;
  if (file['v'] !== 1) throw fail();

  const moves = list(file['moves']).map((entry): [id: number, slug: string] => {
    const [id, slug] = list(entry, 2);
    if (typeof slug !== 'string' || !slug) throw fail();
    return [int(id, 1), slug];
  });
  const slug = new Map(moves);
  if (!moves.length || slug.size !== moves.length) throw fail();

  const ids = list(file['ids']).map((id) => int(id, 1));
  if (!ids.length) throw fail();
  distinct(ids);
  const egg = list(file['egg'], ids.length);
  const level = list(file['level'], ids.length);
  const movesOf = (positions: unknown): Set<number> =>
    distinct(list(positions).map((at) => moves[int(at, 0, moves.length - 1)]![0]));

  const traitOf = new Map(traits.map((trait) => [trait.id, trait]));
  // The bits only have to agree within one visit; nothing saves them.
  const bits = new Map([...new Set(traits.flatMap((t) => t.eggGroups))].map((g, i) => [g, 1 << i]));

  const lines = ids.map((dex, i): [number, Line] => {
    const trait = traitOf.get(dex);
    const groups = trait?.eggGroups ?? [];
    if (!trait || groups.includes('no-eggs') || groups.includes('ditto')) throw fail();
    const inherited = movesOf(egg[i]);
    const trained = movesOf(level[i]);
    if ([...inherited].some((move) => trained.has(move))) throw fail();
    return [
      dex,
      {
        dex,
        groups,
        mask: groups.reduce((mask, group) => mask | bits.get(group)!, 0),
        rate: int(trait.genderRate, -1, 8),
        hatch: weeksOf(trait.hatch),
        egg: inherited,
        level: trained,
      },
    ];
  });
  return { lines: new Map(lines), slug };
}

/** Fetch and validate the file (same origin; the service worker keeps it after the first use). */
export async function fetchBreeding(traits: readonly Trait[]): Promise<Breeding> {
  const base = typeof document !== 'undefined' ? document.baseURI : '/';
  const res = await fetch(new URL(BREEDING_PATH, base), {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`breeding data: HTTP ${res.status}`);
  return parseBreeding(await res.json(), traits);
}

/** Loads the egg moves for the given traits (swap it in specs). */
export const BREEDING_LOADER = new InjectionToken<(traits: readonly Trait[]) => Promise<Breeding>>(
  'BREEDING_LOADER',
  { providedIn: 'root', factory: () => fetchBreeding },
);
