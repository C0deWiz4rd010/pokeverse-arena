import { describe, expect, it } from 'vitest';
import { shippedTeamData } from '../../core/api/team-data.testing';
import { DE } from '../../core/i18n/de';
import { SeededRng } from '../../core/utils/rng';
import { writeShowdown } from './showdown-format';
import { encodeTeam } from './team-code';
import {
  IMPORT_TEXTS,
  MAX_TEXT,
  noteSentence,
  readTeamText,
  type ImportNote,
  type ImportResult,
} from './team-import';
import { MAX_NICKNAME, lookUp, type TeamSet } from './team-set';

const data = shippedTeamData();
const team: TeamSet[] = [
  {
    id: 6,
    nickname: 'Zard',
    ability: 'blaze',
    moves: ['flamethrower', 'air-slash'],
    level: 50,
    natureName: 'Modest',
  },
  { id: 10100, nickname: '', ability: '', moves: [], level: 100, natureName: '' },
];
const { code } = encodeTeam(team, data);
const read = (text: string) => readTeamText(text, data);
const kinds = (res: ImportResult) => (res.ok ? res.notes.map((n) => n.kind) : [res.error]);

/** Whatever goes in, only data the app ships may come out: slugs end up in PokéAPI paths. */
function expectSafe(res: ImportResult, text: string): void {
  if (!res.ok) return;
  expect(res.team.length, text).toBeGreaterThan(0);
  expect(res.team.length, text).toBeLessThanOrEqual(6);
  expect(res.notes.length, text).toBeLessThanOrEqual(41);
  for (const m of res.team) {
    expect(Object.keys(m).sort()).toEqual(
      ['ability', 'id', 'level', 'moves', 'natureName', 'nickname'].sort(),
    );
    expect(lookUp(data, m.id), text).not.toBeNull();
    expect(m.ability === '' || data.abilities.some(([, s]) => s === m.ability), text).toBe(true);
    expect(m.moves.length, text).toBeLessThanOrEqual(4);
    expect(m.moves.every((mv) => data.moves.some(([, s]) => s === mv))).toBe(true);
    expect(Number.isInteger(m.level) && m.level >= 1 && m.level <= 100, text).toBe(true);
    expect(m.nickname.length).toBeLessThanOrEqual(MAX_NICKNAME);
    expect(m.nickname).not.toMatch(/[\p{Cc}\u200b\u202a-\u202e\u2060-\u2069]/u);
  }
  for (const n of res.notes) expect(n.value.length).toBeLessThanOrEqual(40);
}

describe('readTeamText', () => {
  it('reads the same team from a link, a code, JSON and Showdown text', () => {
    const want = { ok: true, team, notes: [] };
    expect(read(code)).toEqual(want);
    expect(read(`  ${code}\n`)).toEqual(want);
    expect(read(`https://example.org/app/#/team/${code}`)).toEqual(want);
    expect(read(`Look at this: https://example.org/#/team/${code}. Cool?`)).toEqual(want);
    expect(read(JSON.stringify({ version: 1, team }, null, 2))).toEqual(want);
    expect(read(writeShowdown(team, data))).toEqual(want);
  });

  it('reads its own text back when a nickname starts like JSON', () => {
    for (const nickname of ['[FR] Max', '{Max}', '[]']) {
      const named = [{ ...team[0]!, nickname }, team[1]!];
      expect(read(writeShowdown(named, data))).toEqual({ ok: true, team: named, notes: [] });
    }
  });

  it('reads a single name as a Pokémon, not as a code', () => {
    for (const [name, id] of [
      ['Pikachu', 25],
      ['Charizard-Mega-X', 10034],
      ['Fletchinder', 662],
      ['Crabominable', 740],
    ] as const) {
      expect(read(name)).toMatchObject({ ok: true, team: [{ id, level: 100 }] });
    }
  });

  it('says what is wrong', () => {
    expect(kinds(read(''))).toEqual(['empty']);
    expect(kinds(read(' \n '))).toEqual(['empty']);
    expect(kinds(read('x'.repeat(MAX_TEXT + 1)))).toEqual(['too-long']);
    expect(kinds(read(`#/team/${'A'.repeat(1300)}`))).toEqual(['too-long']);
    expect(kinds(read(`https://example.org/#/team/${code.slice(0, 20)}`))).toEqual(['checksum']);
    expect(kinds(read('Hello, how are you?'))).toEqual(['no-team']);
    for (const json of ['{nope', '{}', '[]', '[1]', '{"team":{}}', '{"team":[1,null,[]]}']) {
      expect(kinds(read(json)), json).toEqual(['no-team']);
    }
    expect(kinds(read('['.repeat(MAX_TEXT)))).toEqual(['no-team']);
  });

  it('checks every field of a JSON file and names what it drops', () => {
    const res = read(
      JSON.stringify({
        team: [
          { id: '6' },
          { id: 10999 },
          {
            id: 25,
            nickname: 'Bob\u202e' + 'x'.repeat(99),
            ability: '../../ability/1',
            moves: ['thunderbolt', 'thunderbolt', '../type/1', 7, 'surf', 'growl', 'tackle', 'cut'],
            level: 999,
            natureName: 'Sleepy',
            __proto__: { evil: true },
          },
          { id: 1, level: 0 },
          { id: 4 },
        ],
      }),
    );
    expect(res).toEqual({
      ok: true,
      team: [
        {
          id: 25,
          nickname: 'Bob' + 'x'.repeat(17),
          ability: '',
          moves: ['thunderbolt', 'surf', 'growl', 'tackle'],
          level: 100,
          natureName: '',
        },
        { id: 1, nickname: '', ability: '', moves: [], level: 1, natureName: '' },
        { id: 4, nickname: '', ability: '', moves: [], level: 50, natureName: '' },
      ],
      notes: [
        { kind: 'unknown-species', member: -1, value: '#6' },
        { kind: 'unknown-species', member: -1, value: '#10999' },
        { kind: 'unknown-ability', member: 0, value: '../../ability/1' },
        { kind: 'unknown-nature', member: 0, value: 'Sleepy' },
        { kind: 'bad-value', member: 0, value: 'Level: 999' },
        { kind: 'unknown-move', member: 0, value: '../type/1' },
        { kind: 'unknown-move', member: 0, value: '7' },
        { kind: 'too-many-moves', member: 0, value: 'cut' },
        { kind: 'bad-value', member: 1, value: 'Level: 0' },
      ],
    });
  });

  it('says once for the whole team that a field is not used', () => {
    const res = read(
      'Pikachu (M) @ Leek\nEVs: 4 HP\nHappiness: 0\n\nMew @ Leftovers\nIVs: 0 Atk\nPokeball: X',
    );
    expect(kinds(res)).toEqual(['not-used', 'not-used', 'not-used', 'cosmetic']);
  });

  it('stops listing notes at some point', () => {
    const res = read('Pikachu\n' + Array.from({ length: 500 }, (_, i) => `line ${i}`).join('\n'));
    expect(res.ok && res.notes).toHaveLength(41);
    expect(res.ok && res.notes.at(-1)).toEqual({ kind: 'more', member: -1, value: '460' });
  });

  it.each([1, 2, 3])(
    'survives 1,000 hostile texts and lets nothing foreign through, part %i',
    (part) => {
      const rng = new SeededRng(`hostile texts ${part}`);
      const pick = <T>(list: readonly T[]): T => list[rng.int(0, list.length - 1)]!;
      const seeds = [code, `https://x.y/#/team/${code}`, writeShowdown(team, data)];
      seeds.push(JSON.stringify({ team }), 'Sparky (Pikachu) (M) @ Leek\nLevel: 50\n- Surf\n\nMew');
      const bits = [
        '\u0000',
        '\u202e',
        '\n\n',
        '(',
        ')',
        ' @ ',
        '- ',
        ':',
        '"',
        '{',
        ']',
        '\\u0000',
      ];
      bits.push(
        '../',
        '<img src=x onerror=alert(1)>',
        '__proto__',
        '1e999',
        '🔥',
        '#/team/',
        '%2e',
      );
      for (let i = 0; i < 1000; i++) {
        let text = pick(seeds);
        for (let n = rng.int(1, 8); n > 0; n--) {
          const at = rng.int(0, text.length);
          const cut = rng.next() < 0.3 ? rng.int(0, 12) : 0;
          text = text.slice(0, at) + (rng.next() < 0.8 ? pick(bits) : '') + text.slice(at + cut);
        }
        expectSafe(read(text), text);
      }
    },
  );
});

describe('noteSentence', () => {
  it('has German for every sentence', () => {
    for (const text of IMPORT_TEXTS) expect(Object.keys(DE), text).toContain(text);
  });

  it('fills the slots with the member and the value', () => {
    const note = (kind: ImportNote['kind'], value: string, member = 0): ImportNote => ({
      kind,
      member,
      value,
    });
    expect(noteSentence(note('unknown-move', 'Foo'), 'Zard').params).toEqual(['Zard', 'Foo']);
    expect(noteSentence(note('unknown-species', 'Foo', -1), '').params).toEqual(['Foo']);
    expect(noteSentence(note('no-moves', ''), 'Zard').params).toEqual(['Zard']);
    expect(noteSentence(note('more', '12', -1), '').params).toEqual(['12']);
    expect(noteSentence(note('not-used', 'evs'), 'Zard')).toEqual({
      key: 'EVs and IVs are not used and were skipped.',
      params: [],
    });
    // Only names of our own may be translated, never pasted text.
    expect(noteSentence(note('cannot-learn', 'Surf'), 'Zard').translate).toEqual([1]);
    expect(noteSentence(note('unknown-move', 'Surf'), 'Zard').translate).toBeUndefined();
  });
});
