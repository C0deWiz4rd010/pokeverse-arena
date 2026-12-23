/**
 * What changes between a default form and another one, and which species a search finds. Pure:
 * the Forms Lab turns it into text.
 */
import type { FormEntry, FormKind, FormSpecies } from '../../core/api/form-index';
import { generationOfDexId } from '../../core/utils/dex';
import {
  bestMatchRank,
  localNameKeys,
  normalizePokemonQuery,
  parseDexNumber,
} from '../../core/utils/search';
import { POKEMON_TYPES, defensiveProfile, type PokemonType } from '../../core/utils/type-chart';

export interface FormDiff {
  /** form - base, in the order hp, atk, def, spa, spd, spe. */
  readonly stats: readonly number[];
  readonly total: number;
  readonly typesChanged: boolean;
  /** Attacking types: did not hit the base super-effectively, but hit the form that way. */
  readonly newlyWeak: readonly PokemonType[];
  readonly noLongerWeak: readonly PokemonType[];
  /** Attacking types the base did not resist and the form does (immunity included). */
  readonly newlyResisted: readonly PokemonType[];
}

export function statTotal(entry: Pick<FormEntry, 'stats'>): number {
  return entry.stats.reduce((sum, n) => sum + n, 0);
}

/** Compare by type chart only; abilities are listed, not mixed in. */
export function diffForms(base: FormEntry, form: FormEntry): FormDiff {
  const before = defensiveProfile(base.types);
  const after = defensiveProfile(form.types);
  return {
    stats: form.stats.map((n, i) => n - base.stats[i]!),
    total: statTotal(form) - statTotal(base),
    typesChanged: [...base.types].sort().join() !== [...form.types].sort().join(),
    newlyWeak: POKEMON_TYPES.filter((t) => before[t] <= 1 && after[t] > 1),
    noLongerWeak: POKEMON_TYPES.filter((t) => before[t] > 1 && after[t] <= 1),
    newlyResisted: POKEMON_TYPES.filter((t) => before[t] >= 1 && after[t] < 1),
  };
}

export interface FormQuery {
  readonly text: string;
  readonly kind: FormKind | null;
  readonly type: PokemonType | null;
  readonly gen: number | null;
}

/** How well a species matches the typed text: 0 starts with it, 1 contains it, -1 neither. */
function textRank(entry: FormSpecies, query: string): number {
  let best = -1;
  for (const form of [entry.base, ...entry.forms]) {
    const rank = bestMatchRank(
      form.slug,
      [entry.slug, ...localNameKeys(form.de), ...localNameKeys(form.en)],
      query,
    );
    if (rank >= 0 && (best < 0 || rank < best)) best = rank;
  }
  return best;
}

/**
 * The species that pass every filter. With text, names that start with it come first;
 * "#6" or "6" finds the dex number. A type matches if any of the species' forms has it.
 */
export function filterForms(list: readonly FormSpecies[], query: FormQuery): FormSpecies[] {
  const number = parseDexNumber(query.text);
  const text = normalizePokemonQuery(query.text);
  const hits = list.filter(
    (entry) =>
      (query.kind === null || entry.forms.some((f) => f.kind === query.kind)) &&
      (query.gen === null || generationOfDexId(entry.species) === query.gen) &&
      (query.type === null ||
        [entry.base, ...entry.forms].some((f) => f.types.includes(query.type!))),
  );
  if (number !== null) return hits.filter((entry) => entry.species === number);
  if (!text) return hits;
  const ranked = hits.map((entry) => ({ entry, rank: textRank(entry, text) }));
  return ranked
    .filter((r) => r.rank >= 0)
    .sort((a, b) => a.rank - b.rank)
    .map((r) => r.entry);
}
