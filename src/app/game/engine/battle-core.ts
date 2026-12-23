/**
 * The shared turn mechanics behind {@link Battle} (1-v-1) and {@link TeamBattle} (party
 * battles): move execution (status gates, accuracy, immunities, the damage pipeline,
 * secondary effects, drain/recoil, contact triggers), end-of-turn residuals and the small
 * state atoms (status, stat stages, weather, terrain, hazards, healing).
 *
 * The core owns no battle state. A host supplies the RNG, the rules, the field and the
 * currently active side per side, plus a few hooks for what differs between the two formats
 * (when a faint ends the match, how a KO is logged). Every random branch goes through the
 * host's seeded RNG, so a seed always replays the same event log.
 *
 * {@link BattleCore} is the facade the formats use; the mechanics live in the modules it imports.
 */
import { endOfTurn } from './end-of-turn';
import { layHazard, setTerrain, setWeather } from './field-changes';
import { heal } from './health';
import { checkReactiveItem } from './held-items';
import { indirectDamage } from './indirect-damage';
import {
  forcedMoveIndex,
  moveFor,
  moveLock,
  mustStruggle,
  type MoveLock,
  resolveMoveIndex,
  usableMoveIndices,
} from './move-choice';
import { executeMove } from './move-execution';
import { applyMoveBoosts, changeStage } from './stat-changes';
import { confuse, inflictStatus } from './status-changes';
import { enteredField, fireEntryAbility } from './switching';
import { bySpeed, effectiveSpeed, orderSides, priorityOf } from './turn-order';
import { beginTurn, terastallize } from './turn-start';
import type { CoreHost } from './core-host';
import type { HazardKind } from './hazards';
import type { BoostableStat } from './stat-stages';
import type { StatusCondition } from './status';
import type { Terrain } from './terrain';
import type { Weather } from './weather';
import type { BattleEvent, BattleMove, BattleSide, SideIndex } from './battle-types';

export type { CoreHost } from './core-host';
export { FAILED_TEXT, PERMANENT_TURNS, STRUGGLE, doesNotAffect, other } from './core-shared';
export { critChanceForStage } from './move-hits';
export { stageChangeText } from './stat-changes';

export class BattleCore {
  /** Sides whose foe-directed entry effect (Intimidate, Download) waits for a living foe. */
  private readonly deferredEntry = new Set<SideIndex>();

  constructor(private readonly host: CoreHost) {}

  /** For a fork: take over what the core remembers between turns. */
  copyTransientFrom(source: BattleCore): void {
    this.deferredEntry.clear();
    for (const side of source.deferredEntry) this.deferredEntry.add(side);
  }

  effectiveSpeed(side: SideIndex): number {
    return effectiveSpeed(this.host, side);
  }

  bySpeed(): SideIndex[] {
    return bySpeed(this.host);
  }

  priorityOf(side: SideIndex, move: BattleMove): number {
    return priorityOf(this.host, side, move);
  }

  orderSides(sides: SideIndex[], moveOf: (side: SideIndex) => BattleMove): SideIndex[] {
    return orderSides(this.host, sides, moveOf);
  }

  forcedMoveIndex(side: SideIndex): number | null {
    return forcedMoveIndex(this.host, side);
  }

  moveLock(side: SideIndex, index: number): MoveLock | null {
    return moveLock(this.host, side, index);
  }

  mustStruggle(side: SideIndex): boolean {
    return mustStruggle(this.host, side);
  }

  usableMoveIndices(side: SideIndex): number[] {
    return usableMoveIndices(this.host, side);
  }

  resolveMoveIndex(side: SideIndex, requested: number): number {
    return resolveMoveIndex(this.host, side, requested);
  }

  moveFor(side: SideIndex, index: number): BattleMove {
    return moveFor(this.host, side, index);
  }

  beginTurn(): void {
    beginTurn(this.host);
  }

  terastallize(side: SideIndex, events: BattleEvent[]): void {
    terastallize(this.host, side, events);
  }

  fireEntryAbility(side: SideIndex, events: BattleEvent[]): void {
    fireEntryAbility(this.host, this.deferredEntry, side, events);
  }

  enteredField(side: SideIndex, events: BattleEvent[]): void {
    enteredField(this.host, this.deferredEntry, side, events);
  }

  executeMove(side: SideIndex, moveIndex: number, events: BattleEvent[]): void {
    executeMove(this.host, side, moveIndex, events);
  }

  endOfTurn(events: BattleEvent[]): void {
    endOfTurn(this.host, events);
  }

  checkReactiveItem(side: SideIndex, events: BattleEvent[]): void {
    checkReactiveItem(this.host, side, events);
  }

  confuse(side: SideIndex, events: BattleEvent[]): boolean {
    return confuse(this.host, side, events);
  }

  inflictStatus(
    side: SideIndex,
    status: StatusCondition,
    events: BattleEvent[],
    announce = false,
    attacker?: BattleSide,
  ): boolean {
    return inflictStatus(this.host, side, status, events, announce, attacker);
  }

  applyMoveBoosts(
    side: SideIndex,
    boosts: Partial<Record<BoostableStat, number>>,
    events: BattleEvent[],
    fromFoe = false,
  ): boolean {
    return applyMoveBoosts(this.host, side, boosts, events, fromFoe);
  }

  changeStage(
    side: SideIndex,
    stat: BoostableStat,
    delta: number,
    events: BattleEvent[],
    fromFoe = false,
  ): void {
    changeStage(this.host, side, stat, delta, events, fromFoe);
  }

  setWeather(weather: Weather, setter: BattleSide, events: BattleEvent[]): boolean {
    return setWeather(this.host, weather, setter, events);
  }

  setTerrain(terrain: Terrain, events: BattleEvent[]): boolean {
    return setTerrain(this.host, terrain, events);
  }

  layHazard(targetSide: SideIndex, kind: HazardKind, events: BattleEvent[]): boolean {
    return layHazard(this.host, targetSide, kind, events);
  }

  heal(side: SideIndex, amount: number, events: BattleEvent[], text: string): void {
    heal(this.host, side, amount, events, text);
  }

  indirectDamage(
    side: SideIndex,
    amount: number,
    events: BattleEvent[],
    text: string,
    pastMagicGuard = false,
  ): void {
    indirectDamage(this.host, side, amount, events, text, pastMagicGuard);
  }
}
