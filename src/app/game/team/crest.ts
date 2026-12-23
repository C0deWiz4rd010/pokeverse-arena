import { POKEMON_TYPES, type PokemonType } from '../../core/utils/type-chart';

/*
 * A coat of arms for a team, made only from its Pokémon: the same six always get the same crest,
 * whatever their order. Pure; the picture holds no text a player typed.
 */

export interface CrestSpec {
  readonly shape: number;
  readonly division: number;
  /** The two most frequent types of the team. */
  readonly colours: readonly [PokemonType, PokemonType];
  /** The type whose symbol is in the middle. */
  readonly charge: PokemonType;
}

/** Mirrors `--type-*` in styles/theme.scss, since an SVG file cannot read the page's variables. */
export const TYPE_COLOURS: Readonly<Record<PokemonType, string>> = {
  normal: '#9099a1',
  fire: '#ff9d55',
  water: '#4d90d5',
  electric: '#f4d23c',
  grass: '#63bc5a',
  ice: '#73cec0',
  fighting: '#ce4069',
  poison: '#ab6ac8',
  ground: '#d97746',
  flying: '#8fa8dd',
  psychic: '#fa7179',
  bug: '#90c12c',
  rock: '#c7b78b',
  ghost: '#5269ac',
  dragon: '#0b6dc3',
  dark: '#5a5366',
  steel: '#5a8ea1',
  fairy: '#ec8fe6',
};

/** Outlines in a 100 × 116 box. */
const SHAPES: readonly string[] = [
  'M8 8H92V56C92 84 72 100 50 110C28 100 8 84 8 56Z',
  'M50 6C76 6 94 26 94 56C94 86 76 110 50 110C24 110 6 86 6 56C6 26 24 6 50 6Z',
  'M10 6H90V108L50 88L10 108Z',
  'M50 4L94 30V84L50 110L6 84V30Z',
];

/** The part of the field in the second colour. */
const DIVISIONS: readonly string[] = [
  '',
  'M50 0H100V116H50Z',
  'M0 58H100V116H0Z',
  'M0 0L100 116H0Z',
  'M0 116V96L50 44L100 96V116Z',
  'M50 0H100V58H50ZM0 58H50V116H0Z',
];

/** FNV-1a over the sorted ids. */
function hash(ids: readonly number[]): number {
  let h = 0x811c9dc5;
  for (const char of [...ids].sort((a, b) => a - b).join(',')) {
    h = Math.imul(h ^ char.charCodeAt(0), 0x01000193);
  }
  return h >>> 0;
}

export function crestOf(
  members: readonly { readonly id: number; readonly types: readonly PokemonType[] }[],
): CrestSpec {
  const seed = hash(members.map((m) => m.id));
  const count = (type: PokemonType) => members.filter((m) => m.types.includes(type)).length;
  const ranked = POKEMON_TYPES.filter((t) => count(t) > 0).sort((a, b) => count(b) - count(a));
  const first = ranked[0] ?? 'normal';
  const others = POKEMON_TYPES.filter((t) => t !== first);
  return {
    shape: seed % SHAPES.length,
    division: (seed >>> 8) % DIVISIONS.length,
    colours: [first, ranked[1] ?? others[(seed >>> 16) % others.length]!],
    charge: first,
  };
}

/** A complete SVG file. `icon` is the inner markup of a 24 × 24 stroke icon (from our own set). */
export function crestSvg(spec: CrestSpec, icon: string, size = 116): string {
  const shape = SHAPES[spec.shape]!;
  const [first, second] = spec.colours.map((type) => TYPE_COLOURS[type]);
  const symbol = (colour: string, width: number) =>
    `<g transform="translate(26 30) scale(2)" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">${icon}</g>`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 116" width="${Math.round((size * 100) / 116)}" height="${size}">` +
    `<clipPath id="field"><path d="${shape}"/></clipPath>` +
    `<g clip-path="url(#field)"><path d="M0 0H100V116H0Z" fill="${first}"/>` +
    (DIVISIONS[spec.division] ? `<path d="${DIVISIONS[spec.division]}" fill="${second}"/>` : '') +
    `</g><path d="${shape}" fill="none" stroke="#0b0a1f" stroke-width="8"/>` +
    `<path d="${shape}" fill="none" stroke="#fff" stroke-width="3.5"/>` +
    symbol('#0b0a1f', 5) +
    symbol('#fff', 2.2) +
    `</svg>`
  );
}
