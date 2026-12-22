import type { CacheService } from '../../core/cache/cache.service';
import type { KeyValueStore } from '../../core/storage/envelope-store';
import {
  asArrayOf,
  asFiniteNumber,
  asNullable,
  asString,
  isRecord,
  type Guard,
} from '../../core/storage/guards';
import { isNationalDexId } from '../../core/utils/dex';
import { NATURES } from '../../core/utils/natures';

/*
 * The stored form of the team roster and its one-time migration from IndexedDB. Kept apart
 * from the team builder so backup, restore and reset can use it without loading the builder.
 */

export const MAX_TEAM = 6;
export const MAX_MOVES = 4;
export const MAX_NICKNAME = 20;
/** Versioned save key (`pv:team-builder:roster`, so it is part of every backup). */
export const ROSTER_KEY = 'team-builder:roster';
/** Where versions before 3.1 kept the roster (IndexedDB `savegame` store); migrated once. */
const LEGACY_IDB_KEY = 'team-builder:roster';

/** Minimal serialisable shape for export / persistence. */
export interface StoredMember {
  id: number;
  nickname: string;
  ability: string;
  moves: string[];
  level: number;
  natureName: string;
}

const NATURE_NAMES: ReadonlySet<string> = new Set(NATURES.map((n) => n.name));
export const isNature = (name: string): boolean => NATURE_NAMES.has(name);

/** Dex numbers plus the alternate-form range PokéAPI uses (10001+). */
function isPokemonId(id: number): boolean {
  return isNationalDexId(id) || (Number.isInteger(id) && id >= 10001 && id <= 10400);
}

export function clampLevel(level: number): number {
  if (!Number.isFinite(level)) return 50;
  return Math.min(100, Math.max(1, Math.round(level)));
}

/**
 * Shape guard for one stored member, used for the save *and* for imported files: the id must be
 * a real Pokémon id; every other field falls back to a safe default when it is missing or odd.
 */
const asStoredMember: Guard<StoredMember> = (v) => {
  if (!isRecord(v)) return undefined;
  const id = v['id'];
  if (typeof id !== 'number' || !isPokemonId(id)) return undefined;
  const nature = asString(20)(v['natureName']);
  const level = asFiniteNumber(v['level']);
  return {
    id,
    nickname: (asString(200)(v['nickname']) ?? '').slice(0, MAX_NICKNAME),
    ability: asString(60)(v['ability']) ?? '',
    moves: (asArrayOf(asString(60), MAX_MOVES * 4)(v['moves']) ?? []).slice(0, MAX_MOVES),
    level: level === undefined ? 50 : clampLevel(level),
    natureName: nature && isNature(nature) ? nature : '',
  };
};
export const asStoredRoster = asArrayOf(asStoredMember, MAX_TEAM);

/** The saved roster, migrating the pre-3.1 IndexedDB copy into the versioned save once. */
export async function loadStoredRoster(
  save: KeyValueStore,
  cache: Pick<CacheService, 'loadState' | 'deleteState'>,
): Promise<StoredMember[] | null> {
  const saved = save.read<StoredMember[] | null>(ROSTER_KEY, null, asNullable(asStoredRoster));
  if (saved) return saved;
  const legacy = asStoredRoster(await cache.loadState<unknown>(LEGACY_IDB_KEY));
  if (!legacy?.length) return null;
  if (save.write(ROSTER_KEY, legacy)) await dropLegacyRoster(cache);
  return legacy;
}

/** Delete the IndexedDB copy, so a restored or reset save is never filled from it again. */
export async function dropLegacyRoster(cache: Pick<CacheService, 'deleteState'>): Promise<void> {
  await cache.deleteState(LEGACY_IDB_KEY);
}
