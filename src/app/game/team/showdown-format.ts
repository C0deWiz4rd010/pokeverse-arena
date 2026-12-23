/**
 * Pokémon Showdown team text ("paste" format) — pure reader and writer, no network.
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
 * Names are matched against the bundled data files, so only known ids and slugs come out. Whatever
 * is not taken over is named in a note. The text is untrusted: callers cap its length first.
 */
import type { ImportNote, NoteKind } from './team-import';
import { NATURE_ORDER } from './team-code';
import { MAX_MOVES, MAX_TEAM, cleanNickname, type TeamData, type TeamSet } from './team-set';

const MAX_LINE = 200;
const MAX_VALUE = 40;

/** Showdown's own id form: lower case, only letters and digits ("Farfetch’d" → "farfetchd"). */
export function toId(name: string): string {
  return name
    .replace(/♀/g, 'f')
    .replace(/♂/g, 'm')
    .normalize('NFD')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/** Showdown name → PokéAPI slug, both ways; every other name matches by its id form. */
const NAMES: readonly (readonly [showdown: string, slug: string])[] = [
  ['Tauros-Paldea-Combat', 'tauros-paldea-combat-breed'],
  ['Tauros-Paldea-Blaze', 'tauros-paldea-blaze-breed'],
  ['Tauros-Paldea-Aqua', 'tauros-paldea-aqua-breed'],
  ['Ogerpon-Wellspring', 'ogerpon-wellspring-mask'],
  ['Ogerpon-Hearthflame', 'ogerpon-hearthflame-mask'],
  ['Ogerpon-Cornerstone', 'ogerpon-cornerstone-mask'],
  ['Necrozma-Dusk-Mane', 'necrozma-dusk'],
  ['Necrozma-Dawn-Wings', 'necrozma-dawn'],
  ['Darmanitan-Galar', 'darmanitan-galar-standard'],
  ['Meowstic-F', 'meowstic-female'],
  ['Meowstic-F-Mega', 'meowstic-female-mega'],
  ['Meowstic-M-Mega', 'meowstic-male-mega'],
  ['Indeedee-F', 'indeedee-female'],
  ['Basculegion-F', 'basculegion-female'],
  ['Oinkologne-F', 'oinkologne-female'],
  ['Squawkabilly-Blue', 'squawkabilly-blue-plumage'],
  ['Squawkabilly-Yellow', 'squawkabilly-yellow-plumage'],
  ['Squawkabilly-White', 'squawkabilly-white-plumage'],
  ['Tatsugiri-Mega', 'tatsugiri-curly-mega'],
  ['Pikachu-Original', 'pikachu-original-cap'],
  ['Pikachu-Hoenn', 'pikachu-hoenn-cap'],
  ['Pikachu-Sinnoh', 'pikachu-sinnoh-cap'],
  ['Pikachu-Unova', 'pikachu-unova-cap'],
  ['Pikachu-Kalos', 'pikachu-kalos-cap'],
  ['Pikachu-Alola', 'pikachu-alola-cap'],
  ['Pikachu-Partner', 'pikachu-partner-cap'],
  ['Pikachu-World', 'pikachu-world-cap'],
  ['Greninja-Bond', 'greninja-battle-bond'],
  ['Rockruff-Dusk', 'rockruff-own-tempo'],
  ['Raticate-Alola-Totem', 'raticate-totem-alola'],
  ['Marowak-Alola-Totem', 'marowak-totem'],
  ['Mimikyu-Totem', 'mimikyu-totem-disguised'],
  ['Mimikyu-Busted-Totem', 'mimikyu-totem-busted'],
  ['Toxtricity-Gmax', 'toxtricity-amped-gmax'],
  ['Urshifu-Gmax', 'urshifu-single-strike-gmax'],
  // Two species whose default form differs: PokéAPI's is the one with the longer Showdown name.
  ['Minior', 'minior-red'],
  ['Minior-Meteor', 'minior-red-meteor'],
  ['Maushold', 'maushold-family-of-three'],
  ['Maushold-Four', 'maushold-family-of-four'],
];
const SHOWDOWN_BY_SLUG: ReadonlyMap<string, string> = new Map(NAMES.map(([a, b]) => [b, a]));

/** What {@link readShowdown} and {@link writeShowdown} look names up in. */
export interface ShowdownNames {
  readonly species: ReadonlyMap<string, number>;
  readonly moves: ReadonlyMap<string, string>;
  readonly abilities: ReadonlyMap<string, string>;
}

export function showdownNames(data: TeamData): ShowdownNames {
  const bySlug = new Map<string, number>(data.forms.map((f) => [f.slug, f.id]));
  data.pokemon.forEach((slug, i) => bySlug.set(slug, i + 1));
  const species = new Map<string, number>();
  for (const [slug, id] of bySlug) species.set(toId(slug), id);
  data.species.forEach((slug, i) => species.set(toId(slug), i + 1));
  for (const [name, slug] of NAMES) {
    const id = bySlug.get(slug);
    if (id) species.set(toId(name), id);
  }
  const moves = new Map(data.moves.map(([, slug]) => [toId(slug), slug]));
  if (moves.has('vicegrip')) moves.set('visegrip', 'vice-grip');
  return {
    species,
    moves,
    abilities: new Map(data.abilities.map(([, slug]) => [toId(slug), slug])),
  };
}

/** An unknown form ("Vivillon-Polar") falls back to the species in front of the last hyphens. */
function findSpecies(name: string, names: ShowdownNames): { id: number; exact: boolean } | null {
  const parts = name.split('-');
  for (let n = parts.length; n > 0; n--) {
    const id = names.species.get(toId(parts.slice(0, n).join('-')));
    if (id) return { id, exact: n === parts.length };
  }
  return null;
}

interface Header {
  readonly species: string;
  readonly nickname: string;
  readonly item: boolean;
  readonly gender: boolean;
}

/** `Nickname (Species) (M) @ Item`, `Species (F)`, `Species @ Item`. */
function readHeader(line: string): Header {
  const at = line.lastIndexOf(' @ ');
  // A ")" after the "@" means that it belongs to a nickname: "Me @ home (Pikachu)".
  const item = at >= 0 && !line.includes(')', at);
  let left = (item ? line.slice(0, at) : line).trim();
  const gender = /\([MF]\)$/.test(left);
  if (gender) left = left.slice(0, -3).trim();
  const open = left.endsWith(')') ? left.lastIndexOf('(') : -1;
  const inside = open > 0 ? left.slice(open + 1, -1).trim() : '';
  return inside
    ? { species: inside, nickname: left.slice(0, open).trim(), item, gender }
    : { species: left, nickname: '', item, gender };
}

const EXTRAS: ReadonlySet<string> = new Set([
  'happiness',
  'pokeball',
  'gigantamax',
  'dynamax level',
  'hidden power',
]);

/** Read a team; at most six members. A text without any known Pokémon gives an empty team. */
export function readShowdown(
  text: string,
  names: ShowdownNames,
): { team: TeamSet[]; notes: ImportNote[] } {
  const team: TeamSet[] = [];
  const notes: ImportNote[] = [];
  const blocks = text
    .replace(/\r\n?/g, '\n')
    .split(/\n[^\S\n]*\n/)
    .map((block) =>
      block
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line && !/^===.*===$/.test(line)),
    )
    .filter((lines) => lines.length > 0);

  for (const lines of blocks) {
    const header = readHeader(lines[0]!.slice(0, MAX_LINE));
    if (team.length >= MAX_TEAM) {
      notes.push({
        kind: 'too-many-members',
        member: -1,
        value: header.species.slice(0, MAX_VALUE),
      });
      continue;
    }
    const found = findSpecies(header.species, names);
    if (!found) {
      notes.push({
        kind: 'unknown-species',
        member: -1,
        value: header.species.slice(0, MAX_VALUE),
      });
      continue;
    }
    const member = team.length;
    const note = (kind: NoteKind, value: string): void => {
      notes.push({ kind, member, value: value.slice(0, MAX_VALUE) });
    };
    const set: TeamSet = {
      id: found.id,
      nickname: cleanNickname(header.nickname),
      ability: '',
      moves: [],
      // Showdown leaves out "Level: 100".
      level: 100,
      natureName: '',
    };
    team.push(set);
    if (!found.exact) note('form-replaced', header.species);
    if (header.item) note('not-used', 'item');
    if (header.gender) note('not-used', 'gender');
    for (const line of lines.slice(1)) {
      if (line.length > MAX_LINE) note('too-long', line);
      else readLine(line, set, names, note);
    }
  }
  return { team, notes };
}

function readLine(
  line: string,
  set: TeamSet,
  names: ShowdownNames,
  note: (kind: NoteKind, value: string) => void,
): void {
  if (/^[-~]/.test(line)) {
    readMove(line.slice(1).trim(), set, names, note);
    return;
  }
  const nature = /^([a-z]+)\s+nature\b/i.exec(line)?.[1];
  if (nature) {
    const known = NATURE_ORDER.find((n) => n.toLowerCase() === nature.toLowerCase());
    if (known) set.natureName = known;
    else note('unknown-nature', nature);
    return;
  }
  const colon = line.indexOf(':');
  const key = line.slice(0, Math.max(0, colon)).trim().toLowerCase();
  const value = line.slice(colon + 1).trim();
  switch (key) {
    case 'ability':
    case 'trait': {
      const ability = names.abilities.get(toId(value));
      if (ability) set.ability = ability;
      else if (value && toId(value) !== 'noability') note('unknown-ability', value);
      return;
    }
    case 'level': {
      const level = /^\d{1,3}$/.test(value) ? Number(value) : 0;
      if (level >= 1 && level <= 100) set.level = level;
      else note('bad-value', line);
      return;
    }
    case 'evs':
    case 'ivs':
      note('not-used', 'evs');
      return;
    case 'tera type':
      note('not-used', 'tera');
      return;
    case 'shiny':
      if (/^yes$/i.test(value)) note('not-used', 'shiny');
      return;
    default:
      note(EXTRAS.has(key) ? 'cosmetic' : 'unknown-line', line);
  }
}

function readMove(
  line: string,
  set: TeamSet,
  names: ShowdownNames,
  note: (kind: NoteKind, value: string) => void,
): void {
  let name = line;
  if (/^hidden power\b/i.test(line) && toId(line) !== 'hiddenpower') {
    note('cosmetic', line);
    name = 'Hidden Power';
  } else if (line.includes('/')) {
    note('move-choice', line);
    name = line.slice(0, line.indexOf('/')).trim();
  }
  if (!name) return;
  const move = names.moves.get(toId(name));
  if (!move) note('unknown-move', name);
  else if (set.moves.includes(move)) return;
  else if (set.moves.length >= MAX_MOVES) note('too-many-moves', name);
  else set.moves.push(move);
}

/** "thunder-punch" → "Thunder Punch" (abilities, moves); species keep their hyphens. */
function displayName(slug: string, joiner = ' '): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(joiner);
}

function speciesName(id: number, data: TeamData): string | null {
  const base = data.pokemon[id - 1];
  const slug = base ?? data.forms.find((f) => f.id === id)?.slug;
  if (!slug) return null;
  // The default form carries the species name ("Landorus", not "Landorus-Incarnate").
  return SHOWDOWN_BY_SLUG.get(slug) ?? displayName((base && data.species[id - 1]) || slug, '-');
}

/** Write members as Showdown text (one block per member, blank line between). */
export function writeShowdown(team: readonly TeamSet[], data: TeamData): string {
  return team
    .flatMap((m) => {
      const species = speciesName(m.id, data);
      if (!species) return [];
      const nickname = cleanNickname(m.nickname);
      const lines = [nickname && nickname !== species ? `${nickname} (${species})` : species];
      if (m.ability) lines.push(`Ability: ${displayName(m.ability)}`);
      if (m.level !== 100) lines.push(`Level: ${m.level}`);
      if (m.natureName) lines.push(`${m.natureName} Nature`);
      for (const move of m.moves.slice(0, MAX_MOVES)) lines.push(`- ${displayName(move)}`);
      return [lines.join('\n')];
    })
    .join('\n\n');
}
