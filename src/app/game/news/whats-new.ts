/** Which release notes a player has not seen yet. Pure: the caller reads and writes the storage. */

export interface ReleaseNote {
  readonly version: string;
  /** `YYYY-MM-DD`. */
  readonly date: string;
  /** Both languages side by side, so a note can never be half translated. */
  readonly en: readonly string[];
  readonly de: readonly string[];
}

/** More than this on the home page would be too much reading; the full list is in Settings. */
export const MAX_UNSEEN = 3;

const VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;

export function isVersion(value: string | null): value is string {
  return value !== null && VERSION.test(value);
}

/** Negative when `a` is older than `b`. Parts are numbers: 3.6.10 is newer than 3.6.9. */
export function compareVersions(a: string, b: string): number {
  const left = a.split('.');
  const right = b.split('.');
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const diff = Number(left[i] ?? 0) - Number(right[i] ?? 0);
    if (diff !== 0) return Math.sign(diff);
  }
  return 0;
}

/**
 * The newest notes after `seen` up to `current`. Without a usable `seen` there is nothing to
 * tell: a new player needs no history.
 */
export function unseenNotes(
  notes: readonly ReleaseNote[],
  seen: string | null,
  current: string,
): readonly ReleaseNote[] {
  if (!isVersion(seen)) return [];
  return notes
    .filter((n) => compareVersions(n.version, seen) > 0 && compareVersions(n.version, current) <= 0)
    .sort((a, b) => compareVersions(b.version, a.version))
    .slice(0, MAX_UNSEEN);
}
