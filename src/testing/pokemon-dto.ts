/** Builder for PokéAPI `pokemon` responses used in specs. */
import type { PokemonDto } from '../app/core/dto/pokeapi.dto';

const STAT_NAMES = [
  'hp',
  'attack',
  'defense',
  'special-attack',
  'special-defense',
  'speed',
] as const;

export interface PokemonDtoOptions {
  id: number;
  name?: string;
  /** Type slugs in slot order. */
  types?: string[];
  /** Base value of all six stats. */
  base?: number;
}

export function makePokemonDto(o: PokemonDtoOptions): PokemonDto {
  const { id, name = `mon-${id}`, types = ['normal'], base = 50 } = o;
  return {
    id,
    name,
    height: 10,
    weight: 100,
    base_experience: 100,
    order: id,
    is_default: true,
    sprites: { front_default: null, front_shiny: null, back_default: null, back_shiny: null },
    types: types.map((t, i) => ({ slot: i + 1, type: { name: t, url: '' } })),
    abilities: [{ slot: 1, is_hidden: false, ability: { name: 'static', url: '' } }],
    stats: STAT_NAMES.map((s) => ({ base_stat: base, effort: 0, stat: { name: s, url: '' } })),
    moves: [],
    species: { name, url: `https://pokeapi.co/api/v2/pokemon-species/${id}/` },
  };
}
