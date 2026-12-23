import type { Battler } from '../../../game/engine';
import type { FighterState } from '../../../game/battle/highlight';

/** An engine side (or a switch snapshot of it) as the highlight recorder keeps it. */
export function toFighterState(side: {
  readonly battler: Battler;
  readonly currentHp: number;
  readonly maxHp: number;
}): FighterState {
  const b = side.battler;
  return {
    fighter: {
      id: b.id,
      name: b.name,
      level: b.level,
      types: b.types,
      sprite: b.sprite ?? '',
      hue: b.hue,
      moves: b.moves,
    },
    hp: side.currentHp,
    maxHp: side.maxHp,
  };
}
