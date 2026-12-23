import { isRecord } from '../../core/storage/guards';
import { currentVersion, migrateData } from '../../core/storage/migrations';
import { safeGet } from '../../core/storage/safe-storage';

/** The stored value of a save key, or `undefined` when it is missing or unusable. */
export type Peek = (key: string) => unknown;

/**
 * A read that leaves storage alone. `SaveService.read` keeps copies of damaged values, writes
 * upgrades back and imports legacy keys; an overview of other pages' saves must do none of that —
 * the page that owns the save will.
 */
export const peek: Peek = (key) => {
  const raw = safeGet('pv:' + key);
  if (!raw) return undefined;
  try {
    const env: unknown = JSON.parse(raw);
    if (!isRecord(env) || !('data' in env)) return undefined;
    const version = typeof env['v'] === 'number' ? env['v'] : 1;
    return version > currentVersion(key) ? undefined : migrateData(key, env['data'], version);
  } catch {
    return undefined;
  }
};
