/** Which move a side may use: locks (charging, Encore, Choice), Taunt, PP and Struggle. */
import { STRUGGLE, hasPp } from './core-shared';
import { itemById } from './items';
import { canUseStatusMoves, isStatusMove } from './move-checks';
import { hasOmen } from './omens';
import type { CoreHost } from './core-host';
import type { BattleMove, BattleSide, SideIndex } from './battle-types';

/** Why a move cannot be chosen: another move is forced, or it was used last turn. */
export type MoveLock = 'forced' | 'repeat';

/** The move a side is locked into (charging, Encore, Choice lock), or null when it is free to choose. */
export function forcedMoveIndex(host: CoreHost, side: SideIndex): number | null {
  const s = host.active(side);
  const v = s.volatiles;
  if (v.charging !== null) return v.charging;
  if (v.encore && hasPp(s, v.encore.index)) return v.encore.index;
  const locked = v.lockedMove;
  if (locked !== null && itemById(s.battler.item)?.choiceLock && hasPp(s, locked)) return locked;
  return null;
}

/** Stage Fright: the move used last turn is out, unless a lock forces it. */
function repeats(host: CoreHost, s: BattleSide, index: number): boolean {
  return hasOmen(host.rules, 'no-repeat') && s.volatiles.lastMove === index;
}

/** Why the side cannot choose this move right now, or null. */
export function moveLock(host: CoreHost, side: SideIndex, index: number): MoveLock | null {
  const forced = forcedMoveIndex(host, side);
  if (forced !== null) return forced === index ? null : 'forced';
  return repeats(host, host.active(side), index) ? 'repeat' : null;
}

/** Not a status move while Taunt or an Assault Vest forbids them. */
function selectable(s: BattleSide, index: number): boolean {
  const move = s.battler.moves[index];
  return !!move && (!isStatusMove(move) || canUseStatusMoves(s));
}

/**
 * True when nothing can be chosen, so the side can only Struggle: no PP left anywhere, only
 * status moves under Taunt / Assault Vest, or locked into such a status move.
 */
export function mustStruggle(host: CoreHost, side: SideIndex): boolean {
  const s = host.active(side);
  // A charged move already paid its PP and always strikes.
  if (s.volatiles.charging !== null) return false;
  const forced = forcedMoveIndex(host, side);
  if (forced !== null) return !selectable(s, forced);
  return !s.battler.moves.some((_, i) => hasPp(s, i) && selectable(s, i) && !repeats(host, s, i));
}

/** The move indices the side could end up using this turn (empty means Struggle). */
export function usableMoveIndices(host: CoreHost, side: SideIndex): number[] {
  if (mustStruggle(host, side)) return [];
  const forced = forcedMoveIndex(host, side);
  if (forced !== null) return [forced];
  const s = host.active(side);
  return s.battler.moves
    .map((_, i) => i)
    .filter((i) => hasPp(s, i) && selectable(s, i) && !repeats(host, s, i));
}

/** The move a side must actually use: charging, Encore and Choice locks override the request. */
export function resolveMoveIndex(host: CoreHost, side: SideIndex, requested: number): number {
  if (mustStruggle(host, side)) return -1;
  const s = host.active(side);
  const forced = forcedMoveIndex(host, side);
  if (forced !== null) return forced;
  if (hasPp(s, requested) && !repeats(host, s, requested)) return requested;
  return usableMoveIndices(host, side)[0] ?? -1;
}

/** The move behind a resolved index (-1, or a Pokémon without moves, is Struggle). */
export function moveFor(host: CoreHost, side: SideIndex, index: number): BattleMove {
  const move = index < 0 ? STRUGGLE : (host.active(side).battler.moves[index] ?? STRUGGLE);
  return host.moveOverride?.(side, move) ?? move;
}
