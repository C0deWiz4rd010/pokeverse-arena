/**
 * From the data of the games to the Pokémon you control (`docs/rift-contract.md`, section 4):
 * stats, cooldowns and wind-ups. What a move does when it hits is not decided here.
 */
import { quickStats, type StatKey } from '../../core/utils/stat-calculator';
import { KITS } from './data/kits';
import { rawMove, speciesBase, type SpeciesBase } from './data/rift-data';
import { idiv } from './fixed';
import type { HeroSpec, Kit, Mods, MoveShape, RawMove, RiftMove } from './types';

/** Every species is scaled to this total, so that Clefairy can stand beside Mewtwo. */
const STAT_TOTAL = 480;
const STAT_MIN = 50;
const STAT_MAX = 120;
const LEVEL = 50;

/** One hit heals at most this percentage of the maximum HP, however much {@link RiftMove.drain} says. */
export const DRAIN_CAP_PCT = 4;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

/** Stats in a room: base stats scaled to 480 in total, each 50–120, at level 50. */
export function riftStats(base: SpeciesBase['base']): Kit['stats'] {
  const total = Object.values(base).reduce((sum, value) => sum + value, 0);
  const scaled = (key: StatKey): number =>
    clamp(idiv(2 * base[key] * STAT_TOTAL + total, 2 * total), STAT_MIN, STAT_MAX);
  return quickStats(
    {
      hp: scaled('hp'),
      attack: scaled('attack'),
      defense: scaled('defense'),
      'special-attack': scaled('special-attack'),
      'special-defense': scaled('special-defense'),
      speed: scaled('speed'),
    },
    LEVEL,
  );
}

/** Ticks until the move is ready again. Attack 1 is the quick one, slot 0. */
function cooldownOf(raw: RawMove, power: number, slot: number): number {
  if (slot === 0) return clamp(14 + idiv(power * 2, 5), 24, 48);
  const ticks = clamp(90 + (power - 40) * 3, 120, 420);
  // After the limits, otherwise weak priority moves would gain nothing.
  return raw.priority > 0 ? idiv(ticks * 4, 5) : ticks;
}

/**
 * A move as the simulation uses it. All hits of a multi-hit move count as one, and accuracy turns
 * into a wind-up because nothing misses by chance. A move that never misses in the games follows
 * its target and has the shortest wind-up.
 */
export function toRiftMove(raw: RawMove, shape: MoveShape, slot: 0 | 1 | 2 | 3): RiftMove {
  const power = idiv(raw.power * raw.hits100, 100);
  const homing = raw.accuracy === 0;
  return {
    slug: raw.slug,
    type: raw.type,
    special: raw.special,
    power,
    shape,
    cooldown: cooldownOf(raw, power, slot),
    windup: homing ? 4 : 4 + idiv(100 - raw.accuracy, 4),
    homing,
    ...(raw.ailment && { ailment: { id: raw.ailment, chance: raw.chance } }),
    drain: Math.max(0, raw.drain),
    recoil: Math.max(0, 0 - raw.drain),
  };
}

/** The Pokémon you play; null when the species is not one of the 18. */
export function kitOf(species: number): Kit | null {
  const def = KITS.find((kit) => kit.species === species);
  const data = speciesBase(species);
  if (!def || !data) return null;
  const [first, second, third, fourth] = def.moves;
  return {
    species,
    types: data.types,
    stats: riftStats(data.base),
    moves: [
      toRiftMove(rawMove(first[0]), first[1], 0),
      toRiftMove(rawMove(second[0]), second[1], 1),
      toRiftMove(rawMove(third[0]), third[1], 2),
      toRiftMove(rawMove(fourth[0]), fourth[1], 3),
    ],
  };
}

/** A kit on its way into a room. `createWorld` applies the HP bonus and the upper limit of `hp`. */
export function heroFromKit(kit: Kit, mods: Mods, hp: number, revived: boolean): HeroSpec {
  return { ...kit, mods, hp, revived };
}
