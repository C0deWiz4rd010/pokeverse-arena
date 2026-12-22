/** Builders for battle test data. Every call returns fresh objects. */
import type { BattleMove, Battler } from '../app/game/engine/battle-types';

export function makeMove(over: Partial<BattleMove> = {}): BattleMove {
  return {
    name: 'Tackle',
    type: 'normal',
    power: 40,
    accuracy: 100,
    damageClass: 'physical',
    ...over,
  };
}

export const makeEmber = (): BattleMove =>
  makeMove({ name: 'Ember', type: 'fire', damageClass: 'special' });

/** `hp` for HP, `rest` for the other five stats. */
export function flatStats(hp: number, rest: number): Battler['stats'] {
  return {
    hp,
    attack: rest,
    defense: rest,
    'special-attack': rest,
    'special-defense': rest,
    speed: rest,
  };
}

/** A level 50 Normal-type with Tackle. */
export function makeBattler(over: Partial<Battler> = {}): Battler {
  return {
    id: 1,
    name: 'mon-1',
    level: 50,
    types: ['normal'],
    stats: flatStats(100, 60),
    moves: [makeMove()],
    ...over,
  };
}
