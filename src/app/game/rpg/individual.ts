/**
 * What makes a Pokémon an individual: its nature and ability. Both are derived from the save's seed
 * and a key, never drawn from a stream, so no other roll shifts and a reload gives the same result.
 */
import { NATURES } from '../../core/utils/natures';
import { SeededRng } from '../../core/utils/rng';
import type { PokemonAbilitySlot } from '../../core/dto/pokeapi.dto';
import { isAbilityId } from '../engine';
import type { RpgRngState } from './random';

/** How often a Pokémon comes with its hidden ability. */
export const HIDDEN_ABILITY_CHANCE = 0.1;

const roll = (seed: number, what: string, key: string): number => new SeededRng(`${seed}:${what}:${key}`).next();

export function rollNature(seed: number, key: string): string {
  return NATURES[Math.floor(roll(seed, 'nature', key) * NATURES.length)]!.name;
}

/** The abilities of a species the engine models, split by hidden or not, in slot order. */
function modelled(slots: readonly PokemonAbilitySlot[], hidden: boolean): string[] {
  return [...slots]
    .filter((s) => s.is_hidden === hidden && isAbilityId(s.ability.name))
    .sort((a, b) => a.slot - b.slot)
    .map((s) => s.ability.name);
}

/** A normal ability, rarely the hidden one; undefined when neither applies. */
export function rollAbility(slots: readonly PokemonAbilitySlot[], seed: number, key: string): string | undefined {
  const hidden = modelled(slots, true);
  if (hidden.length && roll(seed, 'hidden', key) < HIDDEN_ABILITY_CHANCE) return hidden[0];
  const normal = modelled(slots, false);
  return normal.length ? normal[Math.floor(roll(seed, 'ability', key) * normal.length)] : undefined;
}

/** Evolving keeps the kind of ability: hidden stays hidden, a normal one keeps its slot. */
export function evolvedAbility(
  before: readonly PokemonAbilitySlot[],
  after: readonly PokemonAbilitySlot[],
  ability: string | undefined,
): string | undefined {
  const old = before.find((s) => s.ability.name === ability);
  if (old?.is_hidden) return modelled(after, true)[0] ?? modelled(after, false)[0];
  const normal = modelled(after, false);
  if (ability && normal.includes(ability)) return ability;
  const slot = after.find((s) => !s.is_hidden && s.slot === old?.slot && isAbilityId(s.ability.name));
  return slot?.ability.name ?? normal[0];
}

/** Key of a Pokémon being caught: the throw that caught it, so reloading can't roll another one. */
export function catchKey(rng: RpgRngState, dexId: number, level: number): string {
  return `catch:${rng.draws.encounter ?? 0}:${rng.draws.fish ?? 0}:${rng.draws.catch ?? 0}:${dexId}:${level}`;
}
