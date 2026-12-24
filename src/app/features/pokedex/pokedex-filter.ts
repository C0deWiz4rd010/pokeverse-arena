/**
 * Pure, client-side filtering + sorting for the Pokédex. Operates on the enriched
 * in-memory index (entries already carry `types` + `gen`), so everything stays
 * synchronous, deterministic and unit-testable — no network in here.
 */
import { SeededRng } from '../../core/utils/rng';
import type { PokedexEntry } from '../../core/models/pokemon.model';
import { isPokemonType, type PokemonType } from '../../core/utils/type-chart';
import { bestMatchRank, normalizePokemonQuery } from '../../core/utils/search';
import { STAR_COUNT } from '../../game/progress/species';

export type DexSort = 'id' | 'id-desc' | 'name' | 'gen' | 'type' | 'fav' | 'research' | 'random';
export type DexView = 'gallery' | 'compact' | 'list';
export type TypeMode = 'or' | 'and';

export interface DexCriteria {
  readonly query: string;
  readonly types: readonly PokemonType[];
  readonly typeMode: TypeMode;
  readonly gen: number | null;
  readonly favOnly: boolean;
  readonly favorites: ReadonlySet<number>;
  /** Only species with some research stars, but not all of them. */
  readonly unfinishedOnly?: boolean;
  /** Research stars earned by a species; none when left out. */
  readonly stars?: (id: number) => number;
  /** Extra normalised name keys per dex id (the German name), see `SpeciesNamesService`. */
  readonly aliases?: (id: number) => readonly string[];
  /** The type label shown in the UI ("Feuer"), so a type search works in every language. */
  readonly typeLabel?: (type: PokemonType) => string;
}

/** The optional, language-aware parts of {@link DexCriteria} a query match uses. */
export type QueryOptions = Pick<DexCriteria, 'aliases' | 'typeLabel'>;

interface IdRange {
  readonly min: number;
  readonly max: number;
}

/** Parse a "#1-151" / "1 - 151" id-range query, or null when it isn't one. */
export function parseRange(query: string): IdRange | null {
  const m = /^#?(\d+)\s*-\s*#?(\d+)$/.exec(query.trim());
  if (!m) return null;
  const a = Number(m[1]);
  const b = Number(m[2]);
  return { min: Math.min(a, b), max: Math.max(a, b) };
}

/**
 * Whether a single entry satisfies a free-text query (name / id / range / type). Names go
 * through the shared normalisation, so "Mr. Mime", "tapu koko" or "Farfetch’d" match, and so do
 * the German aliases ("Glurak", "Mähikel" or "Maehikel") and translated type labels ("Feuer").
 */
export function matchesQuery(
  entry: PokedexEntry,
  query: string,
  options: QueryOptions = {},
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const range = parseRange(q);
  if (range) return entry.id >= range.min && entry.id <= range.max;
  if (String(entry.id) === q || `#${entry.id}` === q) return true;
  const slug = normalizePokemonQuery(q);
  if (slug && bestMatchRank(entry.name, options.aliases?.(entry.id) ?? [], slug) >= 0) return true;
  if (entry.types.some((t) => t.includes(q))) return true;
  const label = options.typeLabel;
  return (
    !!slug && !!label && entry.types.some((t) => normalizePokemonQuery(label(t)).includes(slug))
  );
}

function isUnfinished(stars: number): boolean {
  return stars > 0 && stars < STAR_COUNT;
}

/** Apply every active filter to the index. */
export function applyDexFilters(index: readonly PokedexEntry[], c: DexCriteria): PokedexEntry[] {
  return index.filter((e) => {
    if (c.favOnly && !c.favorites.has(e.id)) return false;
    if (c.gen != null && e.gen !== c.gen) return false;
    if (c.unfinishedOnly && !isUnfinished(c.stars?.(e.id) ?? 0)) return false;
    if (c.types.length) {
      const ok =
        c.typeMode === 'and'
          ? c.types.every((t) => e.types.includes(t))
          : c.types.some((t) => e.types.includes(t));
      if (!ok) return false;
    }
    return matchesQuery(e, c.query, c);
  });
}

/**
 * Sort a filtered list. `random` is seeded so it stays stable across re-renders. `nameOf` gives
 * the displayed name (German in the German UI) and `locale` its collation, so "Name A–Z" sorts
 * what the trainer reads.
 */
export function sortDex(
  entries: readonly PokedexEntry[],
  sort: DexSort,
  favorites: ReadonlySet<number>,
  seed = 0,
  nameOf: (e: PokedexEntry) => string = (e) => e.name,
  locale?: string,
  stars: (id: number) => number = () => 0,
): PokedexEntry[] {
  const out = [...entries];
  switch (sort) {
    case 'id-desc':
      return out.sort((a, b) => b.id - a.id);
    case 'name': {
      const collator = new Intl.Collator(locale, { sensitivity: 'base', numeric: true });
      const keyed = out.map((e) => ({ e, key: nameOf(e) }));
      keyed.sort((a, b) => collator.compare(a.key, b.key) || a.e.id - b.e.id);
      return keyed.map((k) => k.e);
    }
    case 'gen':
      return out.sort((a, b) => a.gen - b.gen || a.id - b.id);
    case 'type':
      return out.sort((a, b) => (a.types[0] ?? '').localeCompare(b.types[0] ?? '') || a.id - b.id);
    case 'fav':
      return out.sort(
        (a, b) => Number(favorites.has(b.id)) - Number(favorites.has(a.id)) || a.id - b.id,
      );
    case 'research':
      return out.sort((a, b) => stars(b.id) - stars(a.id) || a.id - b.id);
    case 'random':
      return new SeededRng(`dex-${seed}`).shuffle(out);
    default:
      return out.sort((a, b) => a.id - b.id);
  }
}

/** Coerce an arbitrary string to a known sort id (for URL/state restore). */
export function asSort(value: string | null): DexSort {
  const all: DexSort[] = ['id', 'id-desc', 'name', 'gen', 'type', 'fav', 'research', 'random'];
  return all.includes(value as DexSort) ? (value as DexSort) : 'id';
}

/** Coerce an arbitrary string to a known view id. */
export function asView(value: string | null): DexView {
  const all: DexView[] = ['gallery', 'compact', 'list'];
  return all.includes(value as DexView) ? (value as DexView) : 'gallery';
}

/** Parse a comma-separated list of type names, keeping only valid types. */
export function parseTypes(csv: string | null): PokemonType[] {
  if (!csv) return [];
  return csv
    .split(',')
    .map((s) => s.trim())
    .filter(isPokemonType);
}
