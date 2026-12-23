import { InjectionToken } from '@angular/core';
import { isPokemonType, type PokemonType } from '../utils/type-chart';
import { isNationalDexId, isPokemonId } from '../utils/dex';

/** Where the alternate forms live (built by tools/gen-form-index.mjs). */
export const FORM_INDEX_PATH = 'data/forms.json';
const TIMEOUT_MS = 8000;

export type FormKind = 'mega' | 'primal' | 'regional' | 'other';
export type RegionTag = 'alola' | 'galar' | 'hisui' | 'paldea';

export interface FormEntry {
  readonly id: number;
  readonly slug: string;
  readonly de: string;
  readonly en: string;
  readonly kind: FormKind | 'base';
  readonly region: RegionTag | null;
  readonly battleOnly: boolean;
  readonly types: readonly PokemonType[];
  /** hp, atk, def, spa, spd, spe. */
  readonly stats: readonly [number, number, number, number, number, number];
  readonly abilities: readonly { readonly name: string; readonly hidden: boolean }[];
  /** Decimetres and hectograms. */
  readonly height: number;
  readonly weight: number;
}

export interface FormSpecies {
  readonly species: number;
  readonly slug: string;
  readonly base: FormEntry;
  /** At least one. */
  readonly forms: readonly FormEntry[];
}

const KINDS = ['base', 'mega', 'primal', 'regional', 'other'] as const;
const REGIONS = [null, 'alola', 'galar', 'hisui', 'paldea'] as const;
const SLUG = /^[a-z0-9-]{1,60}$/;

const fail = () => new Error('form index: unexpected format');

const list = (value: unknown, length?: number): unknown[] => {
  if (!Array.isArray(value) || (length !== undefined && value.length !== length)) throw fail();
  return value;
};

const int = (value: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): number => {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw fail();
  }
  return value;
};

const word = (value: unknown, shape?: RegExp): string => {
  if (typeof value !== 'string' || !value || (shape && !shape.test(value))) throw fail();
  return value;
};

/**
 * Validate the file and decode it; throws on anything unexpected or incomplete. All versions of
 * the app share the data files, so the file may be newer than this code: Pokémon and forms with a
 * number this version does not know are left out. (A new kind or region needs a new `v`.)
 */
export function parseForms(data: unknown): FormSpecies[] {
  const file = (data ?? {}) as Record<string, unknown>;
  if (file['v'] !== 1) throw fail();
  const types = list(file['types']).map((type) => {
    if (typeof type !== 'string' || !isPokemonType(type)) throw fail();
    return type;
  });
  const abilities = list(file['abilities']).map((name) => word(name, SLUG));
  const species = list(file['species']).map((row) => {
    const [number, slug] = list(row, 2);
    return { number: int(number, 1), slug: word(slug, SLUG) };
  });

  const ids = list(file['id']);
  const column = (key: string) => list(file[key], ids.length);
  const col = {
    of: column('of'),
    slug: column('slug'),
    de: column('de'),
    en: column('en'),
    kind: column('kind'),
    region: column('region'),
    battle: column('battle'),
    t: column('t'),
    s: column('s'),
    a: column('a'),
    h: column('h'),
    w: column('w'),
  };

  const entries: FormEntry[][] = species.map(() => []);
  ids.forEach((id, i) => {
    const own = list(col.t[i]);
    const kind = KINDS[int(col.kind[i], 0, KINDS.length - 1)]!;
    const of = entries[int(col.of[i], 0, species.length - 1)]!;
    // The default form comes first and is the only one of kind "base".
    if (own.length < 1 || own.length > 2 || (kind === 'base') !== !of.length) throw fail();
    of.push({
      id: int(id, 1),
      slug: word(col.slug[i], SLUG),
      de: word(col.de[i]),
      en: word(col.en[i]),
      kind,
      region: REGIONS[int(col.region[i], 0, REGIONS.length - 1)]!,
      battleOnly: int(col.battle[i], 0, 1) === 1,
      types: own.map((n) => types[int(n, 0, types.length - 1)]!),
      stats: list(col.s[i], 6).map((n) => int(n, 1)) as unknown as FormEntry['stats'],
      abilities: list(col.a[i]).map((n) => {
        const packed = int(n, 0, 2 * abilities.length - 1);
        return { name: abilities[packed >> 1]!, hidden: (packed & 1) === 1 };
      }),
      height: int(col.h[i]),
      weight: int(col.w[i]),
    });
  });

  return species
    .map(({ number, slug }, i): FormSpecies => {
      const [base, ...forms] = entries[i]!;
      if (!base || !forms.length) throw fail();
      return { species: number, slug, base, forms: forms.filter((f) => isPokemonId(f.id)) };
    })
    .filter((entry) => isNationalDexId(entry.species) && entry.forms.length);
}

/** Fetch and validate the index (same origin; the service worker keeps it for offline use). */
export async function fetchForms(): Promise<FormSpecies[]> {
  const base = typeof document !== 'undefined' ? document.baseURI : '/';
  const res = await fetch(new URL(FORM_INDEX_PATH, base), {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`form index: HTTP ${res.status}`);
  return parseForms(await res.json());
}

/** Loads the form index (swap it in specs). */
export const FORM_INDEX_LOADER = new InjectionToken<() => Promise<FormSpecies[]>>(
  'FORM_INDEX_LOADER',
  { providedIn: 'root', factory: () => fetchForms },
);
