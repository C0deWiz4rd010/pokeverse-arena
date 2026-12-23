import { InjectionToken } from '@angular/core';
import { NATIONAL_DEX_MAX } from '../utils/dex';
import { POKEMON_TYPES, isPokemonType, type PokemonType } from '../utils/type-chart';

/** Where the species traits live (built by tools/gen-trait-index.mjs). */
export const TRAIT_INDEX_PATH = 'data/traits.json';
const TIMEOUT_MS = 8000;

/** What the collection modes know about a species (default form). Words are PokéAPI slugs. */
export interface Trait {
  /** National Dex number. */
  readonly id: number;
  readonly name: string;
  /** In {@link POKEMON_TYPES} order. */
  readonly types: PokemonType[];
  readonly color: string;
  readonly shape: string;
  readonly eggGroups: string[];
  readonly growth: string;
  /** Eighths that are female; -1 = genderless. */
  readonly genderRate: number;
  /** Hatch counter. */
  readonly hatch: number;
  /** Capture rate, 3–255. */
  readonly capture: number;
  readonly legendary: boolean;
  readonly mythical: boolean;
  readonly baby: boolean;
  readonly evolvesFrom: number | null;
  /** Evolution chain id: equal for all members of a family. */
  readonly chain: number;
  /** Pal Park base score; only species up to Gen 4 have one. */
  readonly palPark: number | null;
  /** Decimetres. */
  readonly height: number;
  /** Hectograms. */
  readonly weight: number;
  readonly stats: [hp: number, atk: number, def: number, spa: number, spd: number, spe: number];
}

const fail = () => new Error('trait index: unexpected format');

const list = (value: unknown, length?: number): unknown[] => {
  if (!Array.isArray(value) || (length !== undefined && value.length !== length)) throw fail();
  return value;
};

const int = (value: unknown, min = 0): number => {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min) throw fail();
  return value;
};

const word = (value: unknown): string => {
  if (typeof value !== 'string' || !value) throw fail();
  return value;
};

/** Validate the file and decode it; throws on anything unexpected or incomplete. */
export function parseTraits(data: unknown): Trait[] {
  const file = (data ?? {}) as Record<string, unknown>;
  if (file['v'] !== 1) throw fail();
  const names = list(file['names']);
  const count = names.length;
  if (count < NATIONAL_DEX_MAX) throw fail();

  const column = (key: string) => list(file[key], count);
  const words = (key: string) => list(file[key]).map(word);
  const pick = (from: string[], index: unknown): string => word(from[int(index)]);
  const several = (value: unknown, max: number): unknown[] => {
    const own = list(value);
    if (own.length < 1 || own.length > max) throw fail();
    return own;
  };

  const types = words('types');
  const colors = words('colors');
  const shapes = words('shapes');
  const eggGroups = words('eggGroups');
  const growths = words('growths');
  const col = {
    t: column('t'),
    color: column('color'),
    shape: column('shape'),
    egg: column('egg'),
    growth: column('growth'),
    gender: column('gender'),
    hatch: column('hatch'),
    capture: column('capture'),
    flags: column('flags'),
    from: column('from'),
    chain: column('chain'),
    pal: column('pal'),
    height: column('height'),
    weight: column('weight'),
    stats: column('stats'),
  };

  return names.map((name, i): Trait => {
    const own = several(col.t[i], 2).map((n) => {
      const type = pick(types, n);
      if (!isPokemonType(type)) throw fail();
      return type;
    });
    own.sort((a, b) => POKEMON_TYPES.indexOf(a) - POKEMON_TYPES.indexOf(b));
    const flags = int(col.flags[i]);
    const from = int(col.from[i]);
    if (from > count) throw fail();
    return {
      id: i + 1,
      name: word(name),
      types: own,
      color: pick(colors, col.color[i]),
      shape: pick(shapes, col.shape[i]),
      eggGroups: several(col.egg[i], 2).map((n) => pick(eggGroups, n)),
      growth: pick(growths, col.growth[i]),
      genderRate: int(col.gender[i], -1),
      hatch: int(col.hatch[i]),
      capture: int(col.capture[i]),
      legendary: (flags & 1) !== 0,
      mythical: (flags & 2) !== 0,
      baby: (flags & 4) !== 0,
      evolvesFrom: from || null,
      chain: int(col.chain[i], 1),
      palPark: int(col.pal[i]) || null,
      height: int(col.height[i]),
      weight: int(col.weight[i]),
      stats: list(col.stats[i], 6).map((n) => int(n)) as Trait['stats'],
    };
  });
}

/** Fetch and validate the traits (same origin; the service worker keeps them for offline use). */
export async function fetchTraits(): Promise<Trait[]> {
  const base = typeof document !== 'undefined' ? document.baseURI : '/';
  const res = await fetch(new URL(TRAIT_INDEX_PATH, base), {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`trait index: HTTP ${res.status}`);
  return parseTraits(await res.json());
}

/** Loads the species traits (swap it in specs). */
export const TRAIT_INDEX_LOADER = new InjectionToken<() => Promise<Trait[]>>('TRAIT_INDEX_LOADER', {
  providedIn: 'root',
  factory: () => fetchTraits,
});
