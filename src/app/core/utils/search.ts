/**
 * One shared Pokémon name search. The UI shows names like "Mr Mime", "Tapu Koko" or
 * "Farfetch’d" while PokéAPI uses slugs ("mr-mime", "tapu-koko", "farfetchd"), so every query
 * is normalised to slug form before it is compared. Used by the Pokédex filter, the command
 * palette and every other name search.
 */

/** Minimal shape a searchable entry needs. */
export interface SearchableMon {
  readonly id: number;
  readonly name: string;
}

/**
 * Turn what a trainer types into PokéAPI slug form: lower case, accents and punctuation
 * dropped ("é" → "e", "." / "’" removed), gender signs spelled out, and runs of spaces or
 * underscores joined with single hyphens. "Mr. Mime" → "mr-mime", "Nidoran♀" → "nidoran-f".
 */
export function normalizePokemonQuery(query: string): string {
  return query
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/♀/g, '-f')
    .replace(/♂/g, '-m')
    .replace(/[.'’`:]/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

/** The slug without hyphens — lets "hooh" or "mrmime" match too. */
function compact(slug: string): string {
  return slug.replace(/-/g, '');
}

/**
 * How well `slug` matches an already normalised query: 0 = prefix match, 1 = contains,
 * -1 = no match. Hyphen-free spellings count as well.
 */
export function nameMatchRank(slug: string, normalizedQuery: string): number {
  if (!normalizedQuery) return 0;
  const at = slug.indexOf(normalizedQuery);
  if (at === 0) return 0;
  if (at > 0) return 1;
  const flat = compact(normalizedQuery);
  if (!flat) return -1;
  const flatAt = compact(slug).indexOf(flat);
  if (flatAt === 0) return 0;
  return flatAt > 0 ? 1 : -1;
}

/** Whether a Pokémon slug matches a free-text query (normalised here). */
export function matchesPokemonName(slug: string, query: string): boolean {
  return nameMatchRank(slug, normalizePokemonQuery(query)) >= 0;
}

/** Parse "25" or "#25" into a dex number (null otherwise). */
export function parseDexNumber(query: string): number | null {
  const m = /^#?(\d{1,5})$/.exec(query.trim());
  return m ? Number(m[1]) : null;
}

/**
 * Search entries by name or number: an exact number first, then prefix matches, then the
 * rest, each group in input order. Returns at most `limit` entries.
 */
export function searchDexEntries<T extends SearchableMon>(
  entries: readonly T[],
  query: string,
  limit = Infinity,
): T[] {
  const q = normalizePokemonQuery(query);
  if (!q || limit <= 0) return [];
  const num = parseDexNumber(query);
  const exact: T[] = [];
  const starts: T[] = [];
  const contains: T[] = [];
  for (const e of entries) {
    if (num !== null && e.id === num) {
      exact.push(e);
      continue;
    }
    const rank = nameMatchRank(e.name, q);
    if (rank === 0) starts.push(e);
    else if (rank === 1) contains.push(e);
    if (exact.length + starts.length >= limit) break;
  }
  return [...exact, ...starts, ...contains].slice(0, limit);
}
