/** What the special balls are good at: a multiplier on the species' catch rate. Pure. */
import type { ItemId } from './rpg-types';

export interface BallContext {
  /** 1 on the battle's first turn. */
  readonly turn: number;
  readonly night: boolean;
  readonly cave: boolean;
  /** The wild Pokémon's types (PokéAPI slugs). */
  readonly types: readonly string[];
}

export const QUICK_BONUS = 4;
export const DUSK_BONUS = 3;
export const NET_BONUS = 3.5;

/** 1 for plain balls and whenever a special ball's condition is not met. */
export function ballBonus(ball: ItemId, ctx: BallContext): number {
  switch (ball) {
    case 'quick-ball':
      return ctx.turn <= 1 ? QUICK_BONUS : 1;
    case 'dusk-ball':
      return ctx.night || ctx.cave ? DUSK_BONUS : 1;
    case 'net-ball':
      return ctx.types.some((t) => t === 'bug' || t === 'water') ? NET_BONUS : 1;
    default:
      return 1;
  }
}
