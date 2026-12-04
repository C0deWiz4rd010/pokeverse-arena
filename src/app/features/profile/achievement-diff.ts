export interface UnlockDiff {
  /** Ids newly unlocked since the last check — these get a toast. */
  readonly newly: readonly string[];
  /** What to persist as earned: everything ever unlocked (the stored set plus the new ones). */
  readonly nextSeen: readonly string[];
}

/**
 * Compare currently unlocked ids against the persisted "earned" set.
 * `seen === null` means first ever run: baseline silently (no toasts for
 * progress earned before this feature existed). The set only grows: an achievement whose
 * test stops passing (lost streak, spent coins) stays earned and never toasts twice. Only the
 * explicit "reset all progress" action clears it.
 */
export function diffUnlocked(
  unlocked: readonly string[],
  seen: readonly string[] | null,
): UnlockDiff {
  if (seen === null) return { newly: [], nextSeen: unlocked };
  const seenSet = new Set(seen);
  const newly = unlocked.filter((id) => !seenSet.has(id));
  return { newly, nextSeen: [...seen, ...newly] };
}
