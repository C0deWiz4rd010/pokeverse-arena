/**
 * Pokémon Showdown team text ("paste" format) — pure parser and formatter, no network.
 *
 *   Sparky (Pikachu) (M) @ Light Ball
 *   Ability: Static
 *   Level: 50
 *   Tera Type: Electric
 *   EVs: 252 SpA / 4 SpD / 252 Spe
 *   Timid Nature
 *   - Thunderbolt
 *   - Volt Switch
 *
 * Names are turned into PokéAPI slugs ("Thunder Punch" → "thunder-punch", "Mr. Mime" →
 * "mr-mime"). EVs, IVs, items and Tera types are read but not used by the app; the parser
 * reports them as warnings so the trainer knows what was dropped.
 */
import { normalizePokemonQuery } from '../../core/utils/search';

/** One parsed set; every name is a PokéAPI slug, the nature is title case ("Jolly"). */
export interface ShowdownSet {
  readonly species: string;
  readonly nickname: string;
  readonly item: string;
  readonly ability: string;
  readonly level: number | null;
  readonly nature: string;
  readonly moves: readonly string[];
}

export interface ShowdownParseResult {
  readonly sets: readonly ShowdownSet[];
  /** English, translatable notes about ignored lines (one per kind). */
  readonly warnings: readonly string[];
}

/** What the formatter needs per member (slugs, like the Team Builder stores them). */
export interface ShowdownExportMember {
  readonly species: string;
  readonly nickname: string;
  readonly ability: string;
  readonly level: number;
  readonly natureName: string;
  readonly moves: readonly string[];
}

const MAX_SETS = 6;
const MAX_MOVES = 4;
const MAX_NICKNAME = 20;

/** Whether pasted text looks like the app's JSON export rather than Showdown text. */
export function looksLikeJson(text: string): boolean {
  return /^\s*[{[]/.test(text);
}

/** "thunder-punch" → "Thunder Punch" (abilities, moves); species keep their hyphens. */
function displayName(slug: string, joiner = ' '): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(joiner);
}

function titleWord(word: string): string {
  const w = word.trim().toLowerCase();
  return w ? w.charAt(0).toUpperCase() + w.slice(1) : '';
}

/** Parse the first line: `Nickname (Species) (M) @ Item`, `Species (F)`, `Species @ Item`. */
function parseHeader(line: string): { species: string; nickname: string; item: string } {
  const at = line.lastIndexOf(' @ ');
  const left = (at >= 0 ? line.slice(0, at) : line).trim();
  const item = at >= 0 ? line.slice(at + 3).trim() : '';
  const noGender = left.replace(/\s*\((?:M|F)\)\s*$/i, '').trim();
  const named = /^(.*\S)\s*\(([^()]+)\)$/.exec(noGender);
  if (named) {
    return { nickname: named[1]!.trim(), species: named[2]!.trim(), item };
  }
  return { nickname: '', species: noGender, item };
}

/** Parse a Showdown team paste. Blocks are separated by blank lines; at most six sets. */
export function parseShowdown(text: string): ShowdownParseResult {
  const warnings = new Set<string>();
  const sets: ShowdownSet[] = [];
  const blocks = text
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)
    .map((b) =>
      b
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('===')),
    )
    .filter((lines) => lines.length);

  for (const lines of blocks) {
    if (sets.length >= MAX_SETS) {
      warnings.add('Only the first six Pokémon were read.');
      break;
    }
    const header = parseHeader(lines[0]!);
    const species = normalizePokemonQuery(header.species);
    if (!species) continue;
    let ability = '';
    let level: number | null = null;
    let nature = '';
    const moves: string[] = [];
    for (const line of lines.slice(1)) {
      const lower = line.toLowerCase();
      if (line.startsWith('-') || line.startsWith('~')) {
        const raw = line
          .slice(1)
          .replace(/\[.*?\]/g, '')
          .trim();
        const slug = normalizePokemonQuery(raw.split('/')[0] ?? '');
        if (slug && !moves.includes(slug)) {
          if (moves.length < MAX_MOVES) moves.push(slug);
          else warnings.add('Only four moves per Pokémon were kept.');
        }
      } else if (lower.startsWith('ability:')) {
        ability = normalizePokemonQuery(line.slice(8));
      } else if (lower.startsWith('level:')) {
        const n = Number(line.slice(6).trim());
        if (Number.isInteger(n) && n >= 1 && n <= 100) level = n;
      } else if (/^\w+\s+nature$/i.test(line)) {
        nature = titleWord(line.split(/\s+/)[0] ?? '');
      } else if (lower.startsWith('evs:') || lower.startsWith('ivs:')) {
        warnings.add('EVs and IVs are not used and were skipped.');
      } else if (lower.startsWith('tera type:')) {
        warnings.add('Tera types are not used and were skipped.');
      }
      // Shiny, Happiness, Gigantamax … are cosmetic and ignored silently.
    }
    if (header.item) warnings.add('Held items are not used and were skipped.');
    sets.push({
      species,
      nickname: header.nickname.slice(0, MAX_NICKNAME),
      item: normalizePokemonQuery(header.item),
      ability,
      level,
      nature,
      moves,
    });
  }
  return { sets, warnings: [...warnings] };
}

/** Format members as Showdown text (one block per member, blank line between). */
export function formatShowdown(members: readonly ShowdownExportMember[]): string {
  return members
    .map((m) => {
      const species = displayName(m.species, '-');
      const nickname = m.nickname.trim();
      const lines = [nickname && nickname !== species ? `${nickname} (${species})` : species];
      if (m.ability) lines.push(`Ability: ${displayName(m.ability)}`);
      if (m.level !== 100) lines.push(`Level: ${m.level}`);
      if (m.natureName) lines.push(`${m.natureName} Nature`);
      for (const move of m.moves.slice(0, MAX_MOVES)) lines.push(`- ${displayName(move)}`);
      return lines.join('\n');
    })
    .join('\n\n');
}
