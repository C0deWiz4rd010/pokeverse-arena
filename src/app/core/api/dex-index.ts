import { InjectionToken } from '@angular/core';
import { POKEMON_TYPES, isPokemonType, type PokemonType } from '../utils/type-chart';
import { NATIONAL_DEX_MAX } from '../utils/dex';

/** Where the precomputed Pokédex index lives (built by tools/gen-dex-index.mjs). */
export const DEX_INDEX_PATH = 'data/dex-index.json';
const TIMEOUT_MS = 8000;

/** One species; its National Dex number is the position in the list + 1. */
export interface DexIndexEntry {
  readonly name: string;
  /** In {@link POKEMON_TYPES} order, the order the Pokédex has always shown them in. */
  readonly types: PokemonType[];
}

/** Validate the file and decode it; throws on anything unexpected or incomplete. */
export function parseDexIndex(data: unknown): DexIndexEntry[] {
  const fail = () => new Error('dex index: unexpected format');
  const { v, types, names, t } = (data ?? {}) as Record<string, unknown>;
  if (v !== 1 || !Array.isArray(types) || !Array.isArray(names) || !Array.isArray(t)) throw fail();
  if (names.length < NATIONAL_DEX_MAX || t.length !== names.length) throw fail();
  return names.map((name: unknown, i) => {
    const own: unknown = t[i];
    if (typeof name !== 'string' || !name || !Array.isArray(own)) throw fail();
    const decoded = own.map((n: unknown) => {
      const type: unknown = typeof n === 'number' ? types[n] : undefined;
      if (typeof type !== 'string' || !isPokemonType(type)) throw fail();
      return type;
    });
    if (decoded.length < 1 || decoded.length > 2) throw fail();
    decoded.sort((a, b) => POKEMON_TYPES.indexOf(a) - POKEMON_TYPES.indexOf(b));
    return { name, types: decoded };
  });
}

/** Fetch and validate the index (same origin; the service worker keeps it for offline use). */
export async function fetchDexIndex(): Promise<DexIndexEntry[]> {
  const base = typeof document !== 'undefined' ? document.baseURI : '/';
  const res = await fetch(new URL(DEX_INDEX_PATH, base), {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`dex index: HTTP ${res.status}`);
  return parseDexIndex(await res.json());
}

/** Loads the Pokédex index (swap it in specs). */
export const DEX_INDEX_LOADER = new InjectionToken<() => Promise<DexIndexEntry[]>>(
  'DEX_INDEX_LOADER',
  { providedIn: 'root', factory: () => fetchDexIndex },
);
