import {
  MAX_MOVES,
  MAX_TEAM,
  cleanNickname,
  lookUp,
  type Ref,
  type TeamData,
  type TeamSet,
} from './team-set';

/*
 * The team link payload, `#/team/<code>`: bits packed into base64url without padding.
 *
 *   version = 1 (8 bits) · member count 1..6 (3) · per member:
 *     isForm (1) · dex number, or form id - 10000 (11) · level (7) · nature (5, 31 = none) ·
 *     ability id (10, 0 = none) · move count (3) · move ids (11 each) ·
 *     nickname length in bytes (6) · nickname as UTF-8
 *   zero bits up to a whole byte · CRC-16/CCITT over everything before it (16)
 *
 * Links live on in chats, so version 1 must stay readable forever: never change a width or the
 * order of NATURE_ORDER. A new layout gets a new version byte and its own reader.
 */

export const MAX_CODE_LENGTH = 1200;
const VERSION = 1;
const FORM_BASE = 10000;
const NO_NATURE = 31;

export const NATURE_ORDER: readonly string[] = [
  'Hardy',
  'Lonely',
  'Brave',
  'Adamant',
  'Naughty',
  'Bold',
  'Docile',
  'Relaxed',
  'Impish',
  'Lax',
  'Timid',
  'Hasty',
  'Serious',
  'Jolly',
  'Naive',
  'Modest',
  'Mild',
  'Quiet',
  'Bashful',
  'Rash',
  'Calm',
  'Gentle',
  'Sassy',
  'Careful',
  'Quirky',
];

export type CodeError = 'empty' | 'too-long' | 'characters' | 'checksum' | 'newer' | 'damaged';

/** Something an intact code holds that the data files do not know yet. */
export interface UnknownPart {
  /** Index in the returned team; -1 for an unknown species, which is not in it. */
  readonly member: number;
  readonly what: 'species' | 'ability' | 'move';
  readonly id: number;
}

export interface MissingPart {
  /** Index in the given team. */
  readonly member: number;
  readonly what: 'species' | 'ability' | 'move';
  readonly slug: string;
}

export interface EncodeResult {
  /** '' when no member could be encoded. */
  readonly code: string;
  /** What could not be put into the code. */
  readonly missing: MissingPart[];
}

export type DecodeResult =
  | { readonly ok: true; readonly team: TeamSet[]; readonly unknown: UnknownPart[] }
  | { readonly ok: false; readonly error: CodeError };

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function crc16(bytes: Uint8Array): number {
  let crc = 0xffff;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = ((crc << 1) ^ (crc & 0x8000 ? 0x1021 : 0)) & 0xffff;
  }
  return crc;
}

function toBase64Url(bytes: Uint8Array): string {
  let out = '';
  let held = 0;
  let bits = 0;
  for (const byte of bytes) {
    held = ((held << 8) | byte) & 0xffff;
    bits += 8;
    while (bits >= 6) {
      bits -= 6;
      out += ALPHABET[(held >> bits) & 63];
    }
  }
  if (bits) out += ALPHABET[(held << (6 - bits)) & 63];
  return out;
}

/** Null for foreign characters and for spellings {@link toBase64Url} would not produce. */
function fromBase64Url(text: string): Uint8Array | null {
  const out: number[] = [];
  let held = 0;
  let bits = 0;
  for (const ch of text) {
    const value = ALPHABET.indexOf(ch);
    if (value < 0) return null;
    held = ((held << 6) | value) & 0xffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((held >> bits) & 255);
    }
  }
  if (bits >= 6 || (held & ((1 << bits) - 1)) !== 0) return null;
  return Uint8Array.from(out);
}

const idOf = (list: readonly Ref[], slug: string): number =>
  list.find((ref) => ref[1] === slug)?.[0] ?? 0;

export function encodeTeam(team: readonly TeamSet[], data: TeamData): EncodeResult {
  const missing: MissingPart[] = [];
  const bits: number[] = [];
  const put = (value: number, width: number): void => {
    for (let i = width - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  const members = team.slice(0, MAX_TEAM).flatMap((set, member) => {
    if (lookUp(data, set.id)) return [{ set, member }];
    missing.push({ member, what: 'species', slug: `#${set.id}` });
    return [];
  });
  if (!members.length) return { code: '', missing };

  put(members.length, 3);
  for (const { set, member } of members) {
    const known = (what: 'ability' | 'move', list: readonly Ref[], slug: string): number => {
      const id = slug ? idOf(list, slug) : 0;
      if (slug && !id) missing.push({ member, what, slug });
      return id;
    };
    const isForm = set.id > FORM_BASE;
    put(isForm ? 1 : 0, 1);
    put(isForm ? set.id - FORM_BASE : set.id, 11);
    put(Math.min(100, Math.max(1, Math.round(set.level) || 1)), 7);
    const nature = NATURE_ORDER.indexOf(set.natureName);
    put(nature < 0 ? NO_NATURE : nature, 5);
    put(known('ability', data.abilities, set.ability), 10);
    const moves = set.moves
      .slice(0, MAX_MOVES)
      .map((slug) => known('move', data.moves, slug))
      .filter((id) => id > 0);
    put(moves.length, 3);
    for (const id of moves) put(id, 11);
    const nickname = new TextEncoder().encode(cleanNickname(set.nickname));
    put(nickname.length, 6);
    for (const byte of nickname) put(byte, 8);
  }

  const bytes = new Uint8Array(1 + Math.ceil(bits.length / 8) + 2);
  bytes[0] = VERSION;
  bits.forEach((bit, i) => {
    if (bit) bytes[1 + (i >> 3)]! |= 0x80 >> (i & 7);
  });
  const sum = crc16(bytes.subarray(0, -2));
  bytes[bytes.length - 2] = sum >> 8;
  bytes[bytes.length - 1] = sum & 255;
  return { code: toBase64Url(bytes), missing };
}

/** Never throws. A part the data does not know is reported and left out, the rest is kept. */
export function decodeTeam(code: string, data: TeamData): DecodeResult {
  const fail = (error: CodeError): DecodeResult => ({ ok: false, error });
  if (!code) return fail('empty');
  if (code.length > MAX_CODE_LENGTH) return fail('too-long');
  const bytes = fromBase64Url(code);
  if (!bytes) return fail('characters');
  if (bytes.length < 4) return fail('damaged');
  // The checksum comes first: "made with a newer version" is only said about an intact code.
  const sum = (bytes[bytes.length - 2]! << 8) | bytes[bytes.length - 1]!;
  if (crc16(bytes.subarray(0, -2)) !== sum) return fail('checksum');
  if (bytes[0]! > VERSION) return fail('newer');
  if (bytes[0] !== VERSION) return fail('damaged');

  const body = bytes.subarray(1, -2);
  const end = body.length * 8;
  let at = 0;
  /** Reads past the end count as 0; `at > end` tells afterwards. */
  const take = (width: number): number => {
    let value = 0;
    for (let i = 0; i < width; i++, at++) {
      value = (value << 1) | (((body[at >> 3] ?? 0) >> (7 - (at & 7))) & 1);
    }
    return value;
  };

  const team: TeamSet[] = [];
  const unknown: UnknownPart[] = [];
  const count = take(3);
  if (count < 1 || count > MAX_TEAM) return fail('damaged');
  for (let n = 0; n < count; n++) {
    const isForm = take(1) === 1;
    const id = take(11) + (isForm ? FORM_BASE : 0);
    const level = take(7);
    const nature = take(5);
    const abilityId = take(10);
    const moveCount = take(3);
    if (moveCount > MAX_MOVES) return fail('damaged');
    const moveIds = Array.from({ length: moveCount }, () => take(11));
    const nickname = Uint8Array.from({ length: take(6) }, () => take(8));
    if (at > end || level < 1 || level > 100) return fail('damaged');
    if (nature !== NO_NATURE && nature >= NATURE_ORDER.length) return fail('damaged');

    // Unknown parts of a member point at its place in the returned team.
    const member = team.length;
    if (!lookUp(data, id)) {
      unknown.push({ member: -1, what: 'species', id });
      continue;
    }
    const slugOf = (what: 'ability' | 'move', list: readonly Ref[], key: number): string => {
      const slug = list.find((ref) => ref[0] === key)?.[1] ?? '';
      if (!slug) unknown.push({ member, what, id: key });
      return slug;
    };
    const moves = moveIds.map((key) => slugOf('move', data.moves, key)).filter(Boolean);
    team.push({
      id,
      nickname: cleanNickname(new TextDecoder().decode(nickname)),
      ability: abilityId ? slugOf('ability', data.abilities, abilityId) : '',
      moves: [...new Set(moves)],
      level,
      natureName: NATURE_ORDER[nature] ?? '',
    });
  }
  // Only the zero bits that fill up the last byte may follow.
  if (end - at >= 8 || take(end - at) !== 0) return fail('damaged');
  // An intact code full of unknown Pokémon comes from an app with newer data.
  return team.length ? { ok: true, team, unknown } : fail('newer');
}
