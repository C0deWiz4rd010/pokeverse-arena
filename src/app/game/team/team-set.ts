import type { PokemonType } from '../../core/utils/type-chart';

export const MAX_TEAM = 6;
export const MAX_MOVES = 4;
/** In UTF-16 units, like the `maxlength` of the nickname field. */
export const MAX_NICKNAME = 20;

/** One member as it is saved, linked and pasted. */
export interface TeamSet {
  /** National Dex number, or a form id (10001+). */
  id: number;
  nickname: string;
  /** PokéAPI slug, '' = none. */
  ability: string;
  moves: string[];
  level: number;
  /** '' = none. */
  natureName: string;
}

export type Ref = readonly [id: number, slug: string];

export interface TeamForm {
  readonly id: number;
  readonly slug: string;
  readonly speciesId: number;
  readonly types: readonly PokemonType[];
}

/** What the codec and the text import look names up in (loaded by `TEAM_DATA_LOADER`). */
export interface TeamData {
  /** Species slug, index = dex number - 1. */
  readonly species: readonly string[];
  /** Default Pokémon slug and its types, index = dex number - 1 (from the dex index). */
  readonly pokemon: readonly string[];
  readonly types: readonly (readonly PokemonType[])[];
  readonly forms: readonly TeamForm[];
  readonly moves: readonly Ref[];
  readonly abilities: readonly Ref[];
}

/** The slug and types of a Pokémon or form id; null when the data does not know it. */
export function lookUp(
  data: TeamData,
  id: number,
): { readonly slug: string; readonly types: readonly PokemonType[] } | null {
  const slug = data.pokemon[id - 1];
  if (slug) return { slug, types: data.types[id - 1] ?? [] };
  return data.forms.find((f) => f.id === id) ?? null;
}

/**
 * A nickname from a link, a paste or a save: at most {@link MAX_NICKNAME} units, without control,
 * zero-width and text-direction characters (they could hide or reorder the text around the name)
 * and never cut through an emoji. The joiner U+200D stays, since emoji are built with it.
 */
export function cleanNickname(raw: string): string {
  const visible = raw
    .slice(0, 400)
    .replace(/(?!\ufeff)\s/gu, ' ')
    // The last ones are letters that look like nothing (Hangul fillers, the empty Braille cell).
    .replace(/(?!\u200d)[\p{Cc}\p{Cf}\p{Co}\p{Cs}\u115f\u1160\u2800\u3164\uffa0]/gu, '')
    .trim();
  let out = '';
  for (const ch of visible) {
    if (out.length + ch.length > MAX_NICKNAME) break;
    out += ch;
  }
  return /(?!\u200d|\ufe0f|\s)./su.test(out) ? out.trim() : '';
}
