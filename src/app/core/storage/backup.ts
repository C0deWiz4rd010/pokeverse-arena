import { currentVersion } from './migrations';

/**
 * Whole-save export/import. The site shares its origin with other GitHub Pages
 * projects, so only keys that belong to this app are touched. Everything the player owns
 * lives in localStorage (the Team Builder roster moved there in 3.1); the IndexedDB API
 * cache is deliberately excluded — it is re-fetchable.
 *
 * Format history: 1 = owned localStorage keys; 2 = also sound settings (`sfx:`, `music:`), the
 * language and battle speed (plain strings, not JSON) and the roster. A format-1 file
 * still imports.
 */
export const BACKUP_APP = 'pokeverse-arena';
export const BACKUP_FORMAT = 2;

/** Namespaced saves (`pv:`) plus the few legacy un-namespaced keys. */
const OWNED_PREFIXES = [
  'pv:',
  'arena:',
  'cry:',
  'music:',
  'odyssey:',
  'sfx:',
  'spire:',
  'tournaments:',
] as const;

/** Preferences stored as plain strings rather than JSON — accepted as they are. */
const RAW_STRING_KEYS: ReadonlySet<string> = new Set([
  'pv:locale',
  'pv:battle:speed',
  'pv:battle:coach',
  'sfx:muted',
  'sfx:volume',
  'music:enabled',
  'music:volume',
  'cry:muted',
  'pv:whats-new:seen',
]);
const MAX_RAW_STRING = 32;

/**
 * Settings rather than progress: "Reset all progress" keeps them, and a restore from a file
 * that lacks them (an older backup) leaves the current ones alone.
 */
const PREFERENCE_KEYS: ReadonlySet<string> = new Set([
  ...RAW_STRING_KEYS,
  'pv:theme:accent',
  'pv:haptics-enabled',
  'pv:install-dismissed',
  'pv:settings:single-key-shortcuts',
  'pv:pokedex:sort',
  'pv:pokedex:view',
  'pv:pokedex:shiny',
  'pv:rift:options',
]);

const MAX_ENTRIES = 500;
const MAX_VALUE_CHARS = 2_000_000;
const MAX_TOTAL_CHARS = 8_000_000;
/** Refuse to even read bigger files (a real save is a few hundred kB at most). */
export const MAX_BACKUP_BYTES = 10_000_000;

export interface BackupFile {
  readonly app: typeof BACKUP_APP;
  readonly format: number;
  readonly exportedAt: string;
  readonly appVersion: string;
  readonly entries: Readonly<Record<string, string>>;
}

type ReadableStorage = Pick<Storage, 'length' | 'key' | 'getItem'>;
type WritableStorage = ReadableStorage & Pick<Storage, 'setItem' | 'removeItem'>;

export function isOwnedKey(key: string): boolean {
  return (
    OWNED_PREFIXES.some((p) => key.startsWith(p)) &&
    !key.endsWith(':corrupt') &&
    !key.endsWith(':future') &&
    key !== 'pv:chunk-reload'
  );
}

export function isPreferenceKey(key: string): boolean {
  return PREFERENCE_KEYS.has(key);
}

/** Every owned key/value currently in `storage`. */
export function ownedEntries(storage: ReadableStorage): Record<string, string> {
  const entries: Record<string, string> = {};
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key && isOwnedKey(key)) {
      const value = storage.getItem(key);
      if (value !== null) entries[key] = value;
    }
  }
  return entries;
}

/** `unwritten`: newer values that did not fit into `storage` (`EnvelopeStore.unwritten`). */
export function buildBackup(
  storage: ReadableStorage,
  appVersion: string,
  now = new Date(),
  unwritten: Readonly<Record<string, string>> = {},
): BackupFile {
  return {
    app: BACKUP_APP,
    format: BACKUP_FORMAT,
    exportedAt: now.toISOString(),
    appVersion,
    entries: { ...ownedEntries(storage), ...unwritten },
  };
}

export type ParsedBackup =
  | {
      ok: true;
      entries: Record<string, string>;
      /** Entries skipped because a newer app version wrote them. */
      newer: number;
    }
  | { ok: false; error: string };

/** The schema version inside a `pv:` envelope, if the value is one. */
function envelopeVersion(value: string): number | null {
  try {
    const parsed: unknown = JSON.parse(value);
    if (parsed && typeof parsed === 'object' && 'v' in parsed && 'data' in parsed) {
      const v = (parsed as { v: unknown }).v;
      return typeof v === 'number' ? v : null;
    }
  } catch {
    /* not JSON */
  }
  return null;
}

/** Validate untrusted backup text; only plain string values for owned keys are accepted. */
export function parseBackup(text: string): ParsedBackup {
  if (text.length > MAX_BACKUP_BYTES) return { ok: false, error: 'The backup is too large.' };
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, error: 'This file is not valid JSON.' };
  }
  const o = json as Partial<BackupFile> | null;
  if (!o || typeof o !== 'object' || o.app !== BACKUP_APP)
    return { ok: false, error: 'This is not a PokéVerse Arena backup.' };
  if (typeof o.format !== 'number' || o.format > BACKUP_FORMAT)
    return { ok: false, error: 'This backup comes from a newer version of the app.' };
  if (!o.entries || typeof o.entries !== 'object' || Array.isArray(o.entries))
    return { ok: false, error: 'The backup contains no data.' };

  const entries: Record<string, string> = {};
  let total = 0;
  let newer = 0;
  for (const [key, value] of Object.entries(o.entries)) {
    if (!isOwnedKey(key) || typeof value !== 'string' || value.length > MAX_VALUE_CHARS) continue;
    if (RAW_STRING_KEYS.has(key)) {
      if (value.length > MAX_RAW_STRING) continue;
    } else {
      try {
        JSON.parse(value);
      } catch {
        continue; // every other stored value is JSON; skip anything else
      }
      // A save written by a newer app version would be frozen (unusable) here — skip it.
      const v = key.startsWith('pv:') ? envelopeVersion(value) : null;
      if (v !== null && v > currentVersion(key.slice(3))) {
        newer++;
        continue;
      }
    }
    total += value.length;
    if (total > MAX_TOTAL_CHARS) return { ok: false, error: 'The backup is too large.' };
    entries[key] = value;
    if (Object.keys(entries).length > MAX_ENTRIES)
      return { ok: false, error: 'The backup contains too many entries.' };
  }
  if (Object.keys(entries).length === 0)
    return { ok: false, error: 'The backup contains no usable data.' };
  return { ok: true, entries, newer };
}

export type RestoreResult = { ok: true } | { ok: false; rolledBack: boolean };

/**
 * Replace this device's save with `entries`: owned progress keys that the backup does not
 * contain are removed (a restore is a replacement, not a merge), preferences missing from the
 * backup are kept. If any write fails (quota), everything is rolled back to the snapshot
 * taken first, so a failed restore never leaves a half-mixed save.
 */
export function applyRestore(
  storage: WritableStorage,
  entries: Readonly<Record<string, string>>,
): RestoreResult {
  const snapshot = ownedEntries(storage);
  try {
    for (const key of Object.keys(snapshot)) {
      if (!(key in entries) && !isPreferenceKey(key)) storage.removeItem(key);
    }
    for (const [key, value] of Object.entries(entries)) storage.setItem(key, value);
    return { ok: true };
  } catch {
    return { ok: false, rolledBack: rollback(storage, snapshot) };
  }
}

/** Remove every owned progress key (preferences stay). Used by "Reset all progress". */
export function resetProgress(storage: WritableStorage): void {
  for (const key of Object.keys(ownedEntries(storage))) {
    if (!isPreferenceKey(key)) storage.removeItem(key);
  }
}

function rollback(storage: WritableStorage, snapshot: Readonly<Record<string, string>>): boolean {
  try {
    for (const key of Object.keys(ownedEntries(storage))) storage.removeItem(key);
    for (const [key, value] of Object.entries(snapshot)) storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}
