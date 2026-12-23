import { InjectionToken } from '@angular/core';
import type { Ref, TeamData, TeamForm } from '../../game/team/team-set';
import { NATIONAL_DEX_MAX, isPokemonId } from '../utils/dex';
import { isPokemonType } from '../utils/type-chart';
import { fetchDexIndex, type DexIndexEntry } from './dex-index';

/** Ids and slugs for the team link and the team text (built by tools/gen-team-data.mjs). */
export const TEAM_DATA_PATH = 'data/team-data.json';
const TIMEOUT_MS = 8000;

const fail = (): Error => new Error('team data: unexpected format');

const isSlug = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9-]+$/.test(v);
const isId = (v: unknown): v is number => Number.isInteger(v) && (v as number) > 0;

function list(value: unknown): unknown[] {
  if (!Array.isArray(value) || !value.length) throw fail();
  return value as unknown[];
}

function ref(value: unknown): Ref {
  const [id, slug] = list(value);
  if (!isId(id) || !isSlug(slug)) throw fail();
  return [id, slug];
}

/**
 * Validate the file and merge the names and types of the dex index into it; throws when odd.
 * All versions of the app share the data files, so a file may be newer than this code: Pokémon it
 * does not know are left out, because a save could not keep them.
 */
export function parseTeamData(raw: unknown, dex: readonly DexIndexEntry[]): TeamData {
  const { v, types, species, forms, moves, abilities } = (raw ?? {}) as Record<string, unknown>;
  if (v !== 1) throw fail();
  const typeNames = list(types).map((t) => {
    if (typeof t !== 'string' || !isPokemonType(t)) throw fail();
    return t;
  });
  const slugs = list(species).map((s) => {
    if (!isSlug(s)) throw fail();
    return s;
  });
  if (slugs.length !== dex.length) throw fail();
  const known = dex.slice(0, NATIONAL_DEX_MAX);
  const allForms = list(forms).map((row): TeamForm => {
    const [id, slug, speciesId, own] = list(row);
    if (!isId(id) || !isSlug(slug) || !isId(speciesId) || speciesId > slugs.length) throw fail();
    const formTypes = list(own).map((i) => {
      const type = typeof i === 'number' ? typeNames[i] : undefined;
      if (!type) throw fail();
      return type;
    });
    return { id, slug, speciesId, types: formTypes };
  });
  return {
    species: slugs.slice(0, NATIONAL_DEX_MAX),
    pokemon: known.map((d) => d.name),
    types: known.map((d) => d.types),
    forms: allForms.filter((f) => isPokemonId(f.id) && f.speciesId <= NATIONAL_DEX_MAX),
    moves: list(moves).map(ref),
    abilities: list(abilities).map(ref),
  };
}

let loading: Promise<TeamData> | null = null;

async function load(): Promise<TeamData> {
  const base = typeof document !== 'undefined' ? document.baseURI : '/';
  const [res, dex] = await Promise.all([
    fetch(new URL(TEAM_DATA_PATH, base), { signal: AbortSignal.timeout(TIMEOUT_MS) }),
    fetchDexIndex(),
  ]);
  if (!res.ok) throw new Error(`team data: HTTP ${res.status}`);
  return parseTeamData(await res.json(), dex);
}

/** Load the data once; a failure is forgotten, so the next call tries again. */
export function fetchTeamData(): Promise<TeamData> {
  return (loading ??= load().catch((err: unknown) => {
    loading = null;
    throw err;
  }));
}

/** Loads the team data (swap it in specs). */
export const TEAM_DATA_LOADER = new InjectionToken<() => Promise<TeamData>>('TEAM_DATA_LOADER', {
  providedIn: 'root',
  factory: () => fetchTeamData,
});
