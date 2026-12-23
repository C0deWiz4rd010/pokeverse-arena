/** The effect of a status move that got through Protect, accuracy and immunities. */
import { FAILED_TEXT, isAimedAtFoe } from './core-shared';
import { abilityById } from './abilities';
import { battlerGrounded } from './damage';
import {
  layHazard,
  raiseScreen,
  raiseTailwind,
  setTerrain,
  setWeather,
  toggleTrickRoom,
} from './field-changes';
import { heal } from './health';
import { hasOmen } from './omens';
import { applyMoveBoosts } from './stat-changes';
import { REST_SLEEP_TURNS } from './status';
import { confuse, inflictStatus } from './status-changes';
import { terrainBlocksStatus } from './terrain';
import { encore, makeSubstitute, seed, taunt } from './volatile-moves';
import type { CoreHost } from './core-host';
import type { BattleEvent, BattleMove, SideIndex } from './battle-types';

/** Rest: the user falls asleep for exactly two turns and restores all of its HP. */
function rest(host: CoreHost, side: SideIndex, events: BattleEvent[]): boolean {
  const s = host.active(side);
  if (s.currentHp >= s.maxHp || s.status === 'sleep') return false;
  if (hasOmen(host.rules, 'no-healing')) return false;
  if (terrainBlocksStatus(host.field.terrain, 'sleep', battlerGrounded(s))) return false;
  const ability = abilityById(s.battler.ability);
  if (ability?.statusImmunity === 'all' || ability?.statusImmunity === 'sleep') return false;
  s.status = 'sleep';
  s.sleepTurns = REST_SLEEP_TURNS;
  s.toxicCounter = 0;
  events.push({
    kind: 'status-set',
    side,
    status: 'sleep',
    text: `${s.battler.name} slept and became healthy!`,
  });
  heal(host, side, s.maxHp - s.currentHp, events, '');
  return true;
}

export function applyStatusMove(
  host: CoreHost,
  side: SideIndex,
  defenderIndex: SideIndex,
  move: BattleMove,
  events: BattleEvent[],
): void {
  const attackerSide = host.active(side);
  const defenderSide = host.active(defenderIndex);
  const start = events.length;
  let didSomething = false;

  // A Substitute shields the foe from every status effect aimed at it.
  if (isAimedAtFoe(move) && defenderSide.volatiles.substitute > 0 && !move.flags?.sound) {
    events.push({ kind: 'status', text: FAILED_TEXT });
    return;
  }

  // Rest: sleep two turns, full heal (fails at full HP or when sleep is impossible).
  if (move.selfStatus === 'sleep') {
    if (!rest(host, side, events)) events.push({ kind: 'status', text: FAILED_TEXT });
    return;
  }

  if (move.boosts) {
    const target = move.target === 'opponent' ? defenderIndex : side;
    didSomething =
      applyMoveBoosts(host, target, move.boosts, events, target !== side) || didSomething;
  }
  if (move.inflictStatus) {
    didSomething =
      inflictStatus(host, defenderIndex, move.inflictStatus, events, true, attackerSide) ||
      didSomething;
  }
  if (move.inflictConfusion) {
    didSomething = confuse(host, defenderIndex, events) || didSomething;
  }
  if (move.setsWeather) {
    didSomething = setWeather(host, move.setsWeather, attackerSide, events) || didSomething;
  }
  if (move.setsTerrain) {
    didSomething = setTerrain(host, move.setsTerrain, events) || didSomething;
  }
  if (move.setsHazard) {
    didSomething = layHazard(host, defenderIndex, move.setsHazard, events) || didSomething;
  }
  if (move.healing) {
    const before = attackerSide.currentHp;
    heal(
      host,
      side,
      Math.floor(attackerSide.maxHp * move.healing),
      events,
      `${attackerSide.battler.name} regained health!`,
    );
    didSomething = attackerSide.currentHp !== before || didSomething;
  }
  if (move.setsScreen) {
    didSomething = raiseScreen(host, side, move.setsScreen, events) || didSomething;
  }
  if (move.setsTailwind) didSomething = raiseTailwind(host, side, events) || didSomething;
  if (move.setsTrickRoom) {
    toggleTrickRoom(host, events);
    didSomething = true;
  }
  if (move.substitute) didSomething = makeSubstitute(host, side, events) || didSomething;
  if (move.taunt) didSomething = taunt(host, defenderIndex, events) || didSomething;
  if (move.encore) didSomething = encore(host, defenderIndex, events) || didSomething;
  if (move.leechSeed) didSomething = seed(host, defenderIndex, events) || didSomething;

  // Nothing happened: one "But it failed!" (unless a step already explained the failure).
  const explained = events
    .slice(start)
    .some((e) => e.kind === 'status' && (e.text === FAILED_TEXT || e.text.startsWith('It doesn')));
  if (!didSomething && !explained) events.push({ kind: 'status', text: FAILED_TEXT });
}
