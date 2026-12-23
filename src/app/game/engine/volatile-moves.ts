/** Moves that only touch volatile state: Protect, Substitute, Taunt, Encore, Leech Seed. */
import { FAILED_TEXT } from './core-shared';
import { sideTypes } from './damage';
import type { CoreHost } from './core-host';
import type { BattleEvent, BattleSide, SideIndex } from './battle-types';

/** Duration of Taunt and Encore, in turns. */
const TAUNT_TURNS = 3;
const ENCORE_TURNS = 3;

export function useProtect(host: CoreHost, s: BattleSide, events: BattleEvent[]): void {
  const v = s.volatiles;
  const works = v.protectCount === 0 || host.rng.next() < 1 / 3 ** v.protectCount;
  if (!works) {
    v.protectCount = 0;
    events.push({ kind: 'status', text: FAILED_TEXT });
    return;
  }
  v.protect = true;
  v.protectCount += 1;
  events.push({ kind: 'status', text: `${s.battler.name} protected itself!` });
}

export function makeSubstitute(host: CoreHost, side: SideIndex, events: BattleEvent[]): boolean {
  const s = host.active(side);
  const cost = Math.max(1, Math.floor(s.maxHp / 4));
  if (s.volatiles.substitute > 0 || s.currentHp <= cost) {
    events.push({ kind: 'status', text: FAILED_TEXT });
    return false;
  }
  s.currentHp -= cost;
  s.volatiles.substitute = cost;
  events.push({
    kind: 'damage',
    side,
    amount: cost,
    effectiveness: 1,
    crit: false,
    remainingHp: s.currentHp,
    maxHp: s.maxHp,
  });
  events.push({
    kind: 'substitute',
    side,
    up: true,
    text: `${s.battler.name} put in a substitute!`,
  });
  return true;
}

/** Put a hit on the decoy; returns the damage it actually absorbed. */
export function hitSubstitute(
  host: CoreHost,
  defenderIndex: SideIndex,
  dealt: number,
  events: BattleEvent[],
): number {
  const s = host.active(defenderIndex);
  const absorbed = Math.min(dealt, s.volatiles.substitute);
  s.volatiles.substitute -= absorbed;
  if (s.volatiles.substitute <= 0) {
    events.push({
      kind: 'substitute',
      side: defenderIndex,
      up: false,
      text: `${s.battler.name}'s substitute faded!`,
    });
  } else {
    events.push({ kind: 'status', text: `The substitute took the hit for ${s.battler.name}!` });
  }
  return absorbed;
}

export function taunt(host: CoreHost, side: SideIndex, events: BattleEvent[]): boolean {
  const s = host.active(side);
  if (s.volatiles.taunt > 0) {
    events.push({ kind: 'status', text: FAILED_TEXT });
    return false;
  }
  s.volatiles.taunt = TAUNT_TURNS;
  events.push({ kind: 'status', text: `${s.battler.name} fell for the taunt!` });
  return true;
}

export function encore(host: CoreHost, side: SideIndex, events: BattleEvent[]): boolean {
  const s = host.active(side);
  const last = s.volatiles.lastMove;
  if (last === null || s.volatiles.encore) {
    events.push({ kind: 'status', text: FAILED_TEXT });
    return false;
  }
  s.volatiles.encore = { index: last, turns: ENCORE_TURNS };
  events.push({ kind: 'status', text: `${s.battler.name} must do an encore!` });
  return true;
}

export function seed(host: CoreHost, side: SideIndex, events: BattleEvent[]): boolean {
  const s = host.active(side);
  if (s.volatiles.leechSeed || sideTypes(s).includes('grass')) {
    events.push({ kind: 'status', text: FAILED_TEXT });
    return false;
  }
  s.volatiles.leechSeed = true;
  events.push({ kind: 'status', text: `${s.battler.name} was seeded!` });
  return true;
}
