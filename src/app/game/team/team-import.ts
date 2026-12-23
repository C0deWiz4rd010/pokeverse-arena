import { decodeTeam, NATURE_ORDER, type CodeError } from './team-code';
import { readShowdown, showdownNames, toId, type ShowdownNames } from './showdown-format';
import {
  MAX_MOVES,
  MAX_TEAM,
  cleanNickname,
  lookUp,
  type TeamData,
  type TeamSet,
} from './team-set';

/*
 * The one way pasted text becomes a team (link, code, Showdown text or the app's JSON), used by
 * the import preview and the duel. Only ids and slugs of the bundled data files come out.
 */

/** Six complete Showdown sets are about 2,500 characters, six members as JSON about 1,500. */
export const MAX_TEXT = 20_000;
/** A hostile paste could otherwise fill the page with thousands of notes. */
const MAX_NOTES = 40;
const MAX_VALUE = 40;
/** The shortest code of one member; anything shorter is a name. */
const MIN_CODE_LENGTH = 12;

export type ImportError = CodeError | 'no-team';

export type NoteKind =
  | 'unknown-species'
  | 'form-replaced'
  | 'unknown-ability'
  | 'unknown-move'
  | 'unknown-nature'
  | 'unknown-line'
  | 'bad-value'
  | 'too-many-moves'
  | 'too-many-members'
  /** A line that is too long to read. */
  | 'too-long'
  | 'move-choice'
  /** Happiness, Poké Ball and other lines without a meaning here. */
  | 'cosmetic'
  /** Named, not kept; `value` is one of `item, evs, tera, gender, shiny`. */
  | 'not-used'
  /** Found when the set is compared with the Pokémon itself (`TeamBuilderService.checkSets`). */
  | 'cannot-learn'
  | 'cannot-have'
  | 'no-moves'
  | 'no-move-data'
  /** `value` is how many notes were left out. */
  | 'more';

export interface ImportNote {
  readonly kind: NoteKind;
  /** Index in the returned team, -1 = not attached to a member. */
  readonly member: number;
  /** Text from the paste, at most 40 characters; only ever interpolated. An English name in `cannot-*`. */
  readonly value: string;
}

export type ImportResult =
  | { readonly ok: true; readonly team: TeamSet[]; readonly notes: ImportNote[] }
  | { readonly ok: false; readonly error: ImportError };

/** An English UI string with `{0}` slots, and what goes into them. */
export interface Sentence {
  readonly key: string;
  readonly params: readonly string[];
  /** Slots that hold an English game name to translate (third argument of `t`); never pasted text. */
  readonly translate?: readonly number[];
}

/** Never throws; `text` is untrusted. */
export function readTeamText(text: string, data: TeamData): ImportResult {
  if (text.length > MAX_TEXT) return { ok: false, error: 'too-long' };
  const trimmed = text.trim();
  if (!trimmed) return { ok: false, error: 'empty' };
  const json = parseJson(trimmed);
  if (json !== undefined) return finish(readJson(json, data));

  // The address of a pasted link does not matter, only what follows "#/team/".
  const linked = /#\/team\/([\w-]+)/.exec(trimmed)?.[1];
  if (linked) return readTeamCode(linked, data);
  const names = showdownNames(data);
  if (isBareCode(trimmed, names)) return readTeamCode(trimmed, data);
  return finish(readShowdown(trimmed, names));
}

/** "Charizard-Mega-X" has only code characters too, so known names win. */
function isBareCode(text: string, names: ShowdownNames): boolean {
  return text.length >= MIN_CODE_LENGTH && /^[\w-]+$/.test(text) && !names.species.has(toId(text));
}

/** The team in the address of a shared link. Never throws. */
export function readTeamCode(code: string, data: TeamData): ImportResult {
  const decoded = decodeTeam(code, data);
  if (!decoded.ok) return decoded;
  const notes = decoded.unknown.map(
    ({ member, what, id }): ImportNote => ({ kind: `unknown-${what}`, member, value: `#${id}` }),
  );
  return finish({ team: decoded.team, notes });
}

function finish(read: { team: TeamSet[]; notes: ImportNote[] }): ImportResult {
  if (!read.team.length) return { ok: false, error: 'no-team' };
  const seen = new Set<string>();
  const notes = read.notes.filter((note) => {
    // The same field is unused for every member: one line says it for the whole team.
    const member = note.kind === 'not-used' || note.kind === 'cosmetic' ? '' : note.member;
    const value = note.kind === 'cosmetic' ? '' : note.value;
    const key = `${note.kind}|${member}|${value}`;
    return !seen.has(key) && seen.add(key);
  });
  if (notes.length > MAX_NOTES) {
    const left = notes.length - MAX_NOTES;
    notes.splice(MAX_NOTES, left, { kind: 'more', member: -1, value: String(left) });
  }
  return { ok: true, team: read.team, notes };
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Undefined when it is no JSON list or object: a nickname may start with a bracket, too. */
function parseJson(text: string): unknown {
  if (!/^[{[]/.test(text)) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/** The "Export JSON" file of the Team Builder: `{ version: 1, team: [...] }`. */
function readJson(parsed: unknown, data: TeamData): { team: TeamSet[]; notes: ImportNote[] } {
  const team: TeamSet[] = [];
  const notes: ImportNote[] = [];
  const list: unknown = isObject(parsed) ? parsed['team'] : null;
  if (!Array.isArray(list)) return { team, notes };
  const moveSlugs = new Set(data.moves.map(([, slug]) => slug));
  const abilitySlugs = new Set(data.abilities.map(([, slug]) => slug));
  for (const entry of list as unknown[]) {
    if (!isObject(entry)) continue;
    const id = entry['id'];
    const known = typeof id === 'number' ? lookUp(data, id) : null;
    if (typeof id !== 'number' || !known) {
      notes.push({ kind: 'unknown-species', member: -1, value: `#${show(id)}` });
      continue;
    }
    if (team.length >= MAX_TEAM) {
      notes.push({ kind: 'too-many-members', member: -1, value: `#${id}` });
      continue;
    }
    team.push(
      jsonMember(entry, id, moveSlugs, abilitySlugs, (kind, value) =>
        notes.push({ kind, member: team.length, value: show(value) }),
      ),
    );
  }
  return { team, notes };
}

/** A JSON value as short text; never the content of an object. */
const show = (v: unknown): string =>
  typeof v === 'string' || typeof v === 'number' ? String(v).slice(0, MAX_VALUE) : '?';

function jsonMember(
  entry: Record<string, unknown>,
  id: number,
  moveSlugs: ReadonlySet<string>,
  abilitySlugs: ReadonlySet<string>,
  note: (kind: NoteKind, value: unknown) => void,
): TeamSet {
  const set: TeamSet = { id, nickname: '', ability: '', moves: [], level: 50, natureName: '' };
  const { nickname, ability, moves, level, natureName } = entry;
  if (typeof nickname === 'string') set.nickname = cleanNickname(nickname);
  if (typeof ability === 'string' && abilitySlugs.has(ability)) set.ability = ability;
  else if (ability) note('unknown-ability', ability);
  if (typeof natureName === 'string' && NATURE_ORDER.includes(natureName)) {
    set.natureName = natureName;
  } else if (natureName) note('unknown-nature', natureName);
  if (typeof level === 'number' && level >= 1 && level <= 100) set.level = Math.round(level);
  else if (level !== undefined) {
    if (typeof level === 'number') set.level = level > 100 ? 100 : 1;
    note('bad-value', `Level: ${show(level)}`);
  }
  for (const move of Array.isArray(moves) ? (moves as unknown[]) : []) {
    if (typeof move !== 'string' || !moveSlugs.has(move)) note('unknown-move', move);
    else if (set.moves.includes(move)) continue;
    else if (set.moves.length >= MAX_MOVES) note('too-many-moves', move);
    else set.moves.push(move);
  }
  return set;
}

const NOT_USED: Readonly<Record<string, string>> = {
  item: 'Held items are not used and were skipped.',
  evs: 'EVs and IVs are not used and were skipped.',
  tera: 'Tera types are not used and were skipped.',
  gender: 'Genders are not used and were skipped.',
  shiny: 'Shiny colours are not used and were skipped.',
};

const SENTENCES: Readonly<Record<Exclude<NoteKind, 'not-used'>, string>> = {
  'unknown-species': 'Unknown Pokémon “{0}”',
  'form-replaced': '{0}: the form “{1}” does not exist here, so the normal form was taken',
  'unknown-ability': '{0}: unknown ability “{1}”',
  'unknown-move': '{0}: unknown move “{1}”',
  'unknown-nature': '{0}: unknown nature “{1}”',
  'unknown-line': '{0}: line not understood: “{1}”',
  'bad-value': '{0}: not a valid value: “{1}”',
  'too-many-moves': '{0}: only four moves fit, “{1}” was left out',
  'too-many-members': 'Only six Pokémon fit, “{0}” was left out',
  'too-long': '{0}: line too long: “{1}”',
  'move-choice': '{0}: the first move of “{1}” was taken',
  cosmetic: 'Extras such as Happiness or the Poké Ball are not used and were skipped.',
  'cannot-learn': '{0} cannot learn “{1}”',
  'cannot-have': '{0} cannot have the ability “{1}”',
  'no-moves': '{0} has no moves, so it gets a standard set',
  'no-move-data': '{0}: the moves of this form are not known yet',
  more: 'and {0} more notes',
};

/** Every English text of {@link noteSentence} and {@link importErrorKey}. */
export const IMPORT_TEXTS: readonly string[] = [
  ...Object.values(NOT_USED),
  ...Object.values(SENTENCES),
  ...(['empty', 'too-long', 'damaged', 'newer', 'no-team'] as const).map(importErrorKey),
];

/** `who` is the member's name (unused by notes that belong to no member). */
export function noteSentence(note: ImportNote, who: string): Sentence {
  if (note.kind === 'not-used')
    return { key: NOT_USED[note.value] ?? NOT_USED['item']!, params: [] };
  const key = SENTENCES[note.kind];
  if (!key.includes('{0}')) return { key, params: [] };
  if (key.includes('{1}')) {
    const ours = note.kind === 'cannot-learn' || note.kind === 'cannot-have';
    return { key, params: [who, note.value], ...(ours && { translate: [1] }) };
  }
  return { key, params: [note.member < 0 ? note.value : who] };
}

export function importErrorKey(error: ImportError): string {
  switch (error) {
    case 'empty':
      return 'Paste a team first.';
    case 'too-long':
      return 'That is too long to be a team.';
    case 'newer':
      return 'This team was made with a newer version. Update the app.';
    case 'no-team':
      return 'No team found in that text.';
    case 'characters':
    case 'checksum':
    case 'damaged':
      return 'This team link is damaged or incomplete.';
  }
}
