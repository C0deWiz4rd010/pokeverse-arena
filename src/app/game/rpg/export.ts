/** A partner as the Team Builder stores it: copying never changes the Adventure. */
import type { PartyMon } from './rpg-types';

export interface ExportMember {
  id: number;
  nickname: string;
  ability: string;
  moves: string[];
  level: number;
  natureName: string;
}

export const toExport = (m: PartyMon): ExportMember => ({
  id: m.dexId,
  nickname: m.nickname ?? '',
  ability: m.ability ?? '',
  moves: [...(m.moves ?? [])],
  level: m.level,
  natureName: m.nature ?? '',
});

/**
 * Whether `copy` is already there as `stored`. A field the Adventure has not filled in yet matches
 * anything, since the Team Builder puts its own default there. It also drops moves outside the
 * species' `movePool` (kept from before an evolution), so those don't count.
 */
export function sameSet(copy: ExportMember, stored: ExportMember, movePool?: readonly string[]): boolean {
  const moves = movePool ? copy.moves.filter((m) => movePool.includes(m)) : copy.moves;
  return (
    copy.id === stored.id &&
    copy.nickname === stored.nickname &&
    copy.level === stored.level &&
    (!copy.natureName || copy.natureName === stored.natureName) &&
    (!copy.ability || copy.ability === stored.ability) &&
    (!copy.moves.length || moves.join() === stored.moves.join())
  );
}
