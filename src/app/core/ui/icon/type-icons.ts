import type { PokemonType } from '../../utils/type-chart';
import type { IconName } from './icons.data';

/** The sign of each type, for places that must not tell types apart by colour alone. */
export const TYPE_ICONS: Readonly<Record<PokemonType, IconName>> = {
  normal: 'star',
  fire: 'flame',
  water: 'droplet',
  electric: 'zap',
  grass: 'leaf',
  ice: 'snowflake',
  fighting: 'dumbbell',
  poison: 'flask-conical',
  ground: 'mountain',
  flying: 'feather',
  psychic: 'brain',
  bug: 'bug',
  rock: 'gem',
  ghost: 'ghost',
  dragon: 'crown',
  dark: 'moon',
  steel: 'cog',
  fairy: 'wand-sparkles',
};
