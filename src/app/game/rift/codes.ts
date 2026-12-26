/** What the numbers in the pools of shots and areas mean. */
import { POKEMON_TYPES, type PokemonType } from '../../core/utils/type-chart';
import { KIND } from './layout';
import type { EliteId } from './types';

/** Column `owner` of shots and areas. */
export const OWNER = { hero: 0, foe: 1 } as const;

/** Column `shape` of areas; 0 = free. Lengths are in units, angles in 1/256 turn. */
export const AREA_SHAPE = {
  /** `a` = radius. */
  circle: 1,
  /** `a` = outer radius, `b` = inner radius. */
  ring: 2,
  /** `a` = radius, `b` = half the opening angle; `heading` is its middle. */
  cone: 3,
  /** `a` = length from (x, y) along `heading`, `b` = half the width. */
  lane: 4,
} as const;

/**
 * One more value of the column `shape`: a rift out of which a foe will come. It hurts nobody and is
 * no attack, so it stands apart from {@link AREA_SHAPE}. `a` = radius, `windup` runs down to the
 * moment somebody steps out, `source` = the foe that called, or -1 for a wave. See `rifts.ts`.
 */
export const RIFT_SHAPE = 5;

/** Column `state` of foes. */
export const FOE_STATE = {
  standing: 0,
  walking: 1,
  /** Its attack is announced; it stands still until `t` is 0. */
  warning: 2,
  /** A runner after its attack: it rushes along the lane it has announced. */
  charging: 3,
  /** A boss in the air, on its way to the middle of the circle it has announced. */
  leaping: 4,
} as const;

/** Column `elite` of foes; 0 = a usual one. */
export const ELITE: Readonly<Record<EliteId, number>> = { swift: 1, shield: 2, split: 3 };

/**
 * Column `kind` of shots; 0 = free. What happens once per attack and not once per hit hangs on the
 * lead: of three shots in a fan only the middle one is it.
 */
export const SHOT_KIND = { lead: 1, side: 2 } as const;

/**
 * Column `type` of shots and areas: the place in this list, from 1. An entry with type 0 belongs to
 * nobody: the simulation neither moves it nor lets it hurt. The demo page of D-2a draws such.
 */
const TYPE_CODES = Object.fromEntries(POKEMON_TYPES.map((type, i) => [type, i + 1])) as Readonly<
  Record<PokemonType, number>
>;

export function typeCode(type: PokemonType): number {
  return TYPE_CODES[type];
}

export function typeOfCode(code: number): PokemonType {
  return POKEMON_TYPES[code - 1]!;
}

export function isBoss(kind: number): boolean {
  return kind >= KIND.snorlax;
}
