/** Constants and state-free helpers that several battle-core modules need. */
import { isStatusMove } from './move-checks';
import type { BattleEvent, BattleMove, BattleSide, SideIndex } from './battle-types';

/**
 * Struggle — used when a Pokémon has no PP left (or no move at all). Typeless (hits Ghosts, no
 * STAB) and it costs the user 1/4 of its max HP every time it connects (Gen 4+).
 */
export const STRUGGLE: BattleMove = {
  name: 'Struggle',
  type: 'normal',
  power: 50,
  accuracy: 0,
  damageClass: 'physical',
  typeless: true,
  recoilMaxHp: 0.25,
  flags: { contact: true },
};

/** The generic failure line of the games. */
export const FAILED_TEXT = 'But it failed!';

/** Turn count used for a permanent (gym) weather or terrain. */
export const PERMANENT_TURNS = 999;

/** "It doesn't affect X…" — a type, ability or terrain immunity. */
export function doesNotAffect(name: string): string {
  return `It doesn't affect ${name}…`;
}

export function other(side: SideIndex): SideIndex {
  return side === 0 ? 1 : 0;
}

/** Logged when the boss barrier swallowed damage. */
export function barrierLine(name: string): BattleEvent {
  return { kind: 'status', text: `${name}'s barrier holds!` };
}

export function sideLabel(side: SideIndex): string {
  return side === 0 ? 'your side' : 'the foe';
}

export function hasPp(s: BattleSide, i: number): boolean {
  const pp = s.pp[i];
  return pp === undefined || !Number.isFinite(pp) || pp > 0;
}

/** Moves that act on the foe (and so are stopped by Protect and Substitute). */
export function isAimedAtFoe(move: BattleMove): boolean {
  if (move.power > 0 && !isStatusMove(move)) return true;
  if (move.target === 'self') return false;
  return !!(
    move.inflictStatus ||
    move.inflictConfusion ||
    move.taunt ||
    move.encore ||
    move.leechSeed ||
    (move.boosts && move.target === 'opponent')
  );
}
