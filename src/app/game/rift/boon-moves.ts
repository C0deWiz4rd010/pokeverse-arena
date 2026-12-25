/**
 * The attacks of the boons, written down like moves, so that their damage, the effect of their type
 * and their events go the usual way. Shots and areas name them by their number, as they name your
 * attacks: 0–3 are yours, everything from {@link SLOTS} on belongs to a boon.
 */
import type { PokemonType } from '../../core/utils/type-chart';
import { SET_VALUES, boonValue } from './boons';
import type { BoonId, HeroSpec, MoveShape, RiftMove } from './types';

/** Your own attacks. */
export const SLOTS = 4;

export const SOURCE = {
  /** Fire, attacks 2–4. */
  firePatch: 4,
  /** Fire, dodge. */
  fireTrail: 5,
  /** Fire, set 4. */
  burst: 6,
  /** Electric, set 4. */
  bolt: 7,
  /** Ice, dodge. */
  iceRing: 8,
  /** Ice, set 4. */
  shatter: 9,
  /** Water, dodge. */
  backWave: 10,
  /** Water, set 4. */
  wave: 11,
  /** Grass, dodge. */
  seedPatch: 12,
} as const;

/** HP a foe loses without an attack behind it: a burn, a poison, a wall. */
export const NO_SOURCE = -1;

type PowerfulSet = 'fire4' | 'electric4' | 'ice4' | 'water4';
type Line = readonly [
  source: number,
  type: PokemonType,
  shape: MoveShape,
  from: BoonId | PowerfulSet,
];

/** `from`: the boon or set whose number is its power. */
const LINES: readonly Line[] = [
  [SOURCE.firePatch, 'fire', 'patch', 'fire-others'],
  [SOURCE.fireTrail, 'fire', 'lane', 'fire-dodge'],
  [SOURCE.burst, 'fire', 'blast', 'fire4'],
  [SOURCE.bolt, 'electric', 'blast', 'electric4'],
  [SOURCE.iceRing, 'ice', 'ring', 'ice-dodge'],
  [SOURCE.shatter, 'ice', 'blast', 'ice4'],
  [SOURCE.backWave, 'water', 'lane', 'water-dodge'],
  [SOURCE.wave, 'water', 'lane', 'water4'],
  [SOURCE.seedPatch, 'grass', 'patch', 'grass-dodge'],
];

/** Your attacks and behind them those of the boons, by their number. */
export function attacksOf({ moves, stats, mods }: HeroSpec): readonly RiftMove[] {
  const list: RiftMove[] = [...moves];
  // With your better side, whatever your own attacks use.
  const special = stats['special-attack'] > stats.attack;
  for (const [source, type, shape, from] of LINES) {
    // The rank of a boon you do not have does not matter: its attack never starts.
    const power = isBoon(from) ? boonValue(from, mods.boons[from] ?? 1) : SET_VALUES[from];
    list[source] = {
      slug: from,
      type,
      special,
      power,
      shape,
      cooldown: 0,
      windup: 0,
      homing: false,
      drain: 0,
      recoil: 0,
    };
  }
  return list;
}

function isBoon(id: BoonId | PowerfulSet): id is BoonId {
  return id.includes('-');
}

/** Whether attack `source` is one of your own four. */
export function isYours(source: number): boolean {
  return source >= 0 && source < SLOTS;
}
