import type { SeededRng } from '../../core/utils/rng';
import type { BattleRules } from './rules';
import type { BattleEvent, BattleMove, BattleSide, Field, SideIndex } from './battle-types';

/** What differs between the duel and the party format. */
export interface CoreHost {
  readonly rng: SeededRng;
  readonly rules?: BattleRules;
  readonly field: Field;
  /** The side's currently fighting Pokémon. */
  active(side: SideIndex): BattleSide;
  /** True once the match is decided (residuals stop mid-turn). */
  finished(): boolean;
  /**
   * The side's active Pokémon is going down right now (an Explosion user as soon as the move is
   * used). Called in the order the knockouts happen, which decides a double wipe.
   */
  noteFaint(side: SideIndex): void;
  /** Boss strike: the move as it hits this turn. */
  moveOverride?(side: SideIndex, move: BattleMove): BattleMove;
  /** Boss barrier: how much of `amount` damage the side's active Pokémon really takes. */
  capDamage?(side: SideIndex, amount: number): number;
  /** Right after a damaging move's hit loop (the party format logs a KO immediately). */
  onHits?(defender: SideIndex, events: BattleEvent[]): void;
  /** After a move fully resolved (the duel ends on a faint here). */
  onMoveDone?(attacker: SideIndex, defender: SideIndex, events: BattleEvent[]): void;
  /** After indirect damage landed on a side (the party format logs the faint). */
  onIndirect?(side: SideIndex, events: BattleEvent[]): void;
  /** After residual damage: handle a faint; return true when the side's residuals stop. */
  afterResidual(side: SideIndex, events: BattleEvent[]): boolean;
  /** A pivot move (U-turn, Volt Switch) hit: the party format switches the user out right away. */
  onPivot?(side: SideIndex, events: BattleEvent[]): void;
}
