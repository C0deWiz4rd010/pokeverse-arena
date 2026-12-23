import { describe, expect, it } from 'vitest';
import { shippedTeamData } from '../../core/api/team-data.testing';
import { NATURES } from '../../core/utils/natures';
import { SeededRng } from '../../core/utils/rng';
import { MAX_CODE_LENGTH, NATURE_ORDER, decodeTeam, encodeTeam } from './team-code';
import { cleanNickname, type TeamSet } from './team-set';

const data = shippedTeamData();
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

const sparky: TeamSet = {
  id: 25,
  nickname: 'Sparky ⚡',
  ability: 'static',
  moves: ['thunderbolt', 'volt-switch'],
  level: 50,
  natureName: 'Timid',
};
const zard: TeamSet = {
  id: 10034,
  nickname: '',
  ability: 'tough-claws',
  moves: ['flare-blitz', 'dragon-claw', 'earthquake', 'dragon-dance'],
  level: 100,
  natureName: 'Adamant',
};
const bare: TeamSet = {
  id: 1025,
  nickname: '',
  ability: '',
  moves: [],
  level: 1,
  natureName: '',
};

/** Links that are out in the world: this text must decode to the same team in every version. */
const GOLDEN = 'AWAyyUBKCqgkpTcGFya3kg4pqhgiyDLWGKKiFkroCAIH4AAA3kY';

const pick = <T>(rng: SeededRng, list: readonly T[]): T => list[rng.int(0, list.length - 1)]!;
const NAMES = ['', 'Bob', 'ÄÖÜß', '龍の子', '🔥🔥🔥', 'a (b) @ c', 'x'.repeat(20), '龍'.repeat(20)];

function randomSet(rng: SeededRng): TeamSet {
  const moves = Array.from({ length: rng.int(0, 4) }, () => pick(rng, data.moves)[1]);
  return {
    id: rng.next() < 0.3 ? pick(rng, data.forms).id : rng.int(1, data.species.length),
    nickname: cleanNickname(pick(rng, NAMES)),
    ability: rng.next() < 0.2 ? '' : pick(rng, data.abilities)[1],
    moves: [...new Set(moves)],
    level: rng.int(1, 100),
    natureName: rng.next() < 0.2 ? '' : pick(rng, NATURE_ORDER),
  };
}
const randomTeam = (rng: SeededRng) =>
  Array.from({ length: rng.int(1, 6) }, () => randomSet(rng));

describe('team code', () => {
  it('keeps version 1 readable and unchanged', () => {
    expect(encodeTeam([sparky, zard, bare], data)).toEqual({ code: GOLDEN, missing: [] });
    expect(decodeTeam(GOLDEN, data)).toEqual({
      ok: true,
      team: [sparky, zard, bare],
      unknown: [],
    });
  });

  it('knows every nature of the app', () => {
    expect([...NATURE_ORDER].sort()).toEqual(NATURES.map((n) => n.name).sort());
  });

  it('brings 2,000 random teams back unchanged, within the length limit', () => {
    const rng = new SeededRng('team-code');
    for (let i = 0; i < 2000; i++) {
      const team = randomTeam(rng);
      const { code, missing } = encodeTeam(team, data);
      expect(missing).toEqual([]);
      expect(code.length).toBeLessThanOrEqual(MAX_CODE_LENGTH);
      expect(decodeTeam(code, data)).toEqual({ ok: true, team, unknown: [] });
    }
  });

  it('reports what cannot be encoded instead of dropping it silently', () => {
    const odd = { ...sparky, ability: 'nope', moves: ['thunderbolt', 'made-up'] };
    const { code, missing } = encodeTeam([{ ...sparky, id: 9999 }, odd], data);
    expect(missing).toEqual([
      { member: 0, what: 'species', slug: '#9999' },
      { member: 1, what: 'ability', slug: 'nope' },
      { member: 1, what: 'move', slug: 'made-up' },
    ]);
    const back = decodeTeam(code, data);
    expect(back.ok && back.team).toEqual([{ ...sparky, ability: '', moves: ['thunderbolt'] }]);
    expect(encodeTeam([], data).code).toBe('');
    expect(encodeTeam([{ ...sparky, id: 9999 }], data).code).toBe('');
  });

  it('repairs a level from a broken save', () => {
    const levels = [0, 101.4, NaN].map((level) => {
      const back = decodeTeam(encodeTeam([{ ...sparky, level }], data).code, data);
      return back.ok ? back.team[0]!.level : null;
    });
    expect(levels).toEqual([1, 100, 1]);
  });

  it('says why a code cannot be read', () => {
    const error = (code: string) => {
      const res = decodeTeam(code, data);
      return res.ok ? null : res.error;
    };
    expect(error('')).toBe('empty');
    expect(error('A'.repeat(MAX_CODE_LENGTH + 1))).toBe('too-long');
    expect(error('AQ%20')).toBe('characters');
    expect(error('ü' + GOLDEN)).toBe('characters');
    expect(error('AQ')).toBe('damaged');
    expect(error(GOLDEN.slice(0, -4))).toBe('checksum');
    expect(error(GOLDEN.replace('y', 'z'))).toBe('checksum');
  });

  it('tells a newer version and newer Pokémon from a damaged code', () => {
    const more = { ...data, moves: [...data.moves, [2000, 'new-move'] as const] };
    const withMove = encodeTeam([{ ...sparky, moves: ['new-move', 'thunderbolt'] }], more).code;
    expect(decodeTeam(withMove, data)).toMatchObject({
      ok: true,
      team: [{ id: 25, moves: ['thunderbolt'] }],
      unknown: [{ member: 0, what: 'move', id: 2000 }],
    });

    const form = { id: 11000, slug: 'new-form', speciesId: 1, types: data.types[0]! };
    const later = { ...data, forms: [...data.forms, form] };
    const mixed = encodeTeam([{ ...bare, id: 11000 }, sparky], later).code;
    expect(decodeTeam(mixed, data)).toEqual({
      ok: true,
      team: [sparky],
      unknown: [{ member: -1, what: 'species', id: 11000 }],
    });
    const onlyNew = encodeTeam([{ ...bare, id: 11000 }], later).code;
    expect(decodeTeam(onlyNew, data)).toEqual({ ok: false, error: 'newer' });
    // Version byte 2 with a correct checksum over [2, 0].
    expect(decodeTeam('AgB7bQ', data)).toEqual({ ok: false, error: 'newer' });
  });

  it('survives 5,000 damaged and random codes', () => {
    const rng = new SeededRng('hostile codes');
    const letter = () => ALPHABET[rng.int(0, 63)]!;
    let accepted = 0;
    for (let i = 0; i < 5000; i++) {
      const good = encodeTeam(randomTeam(rng), data).code;
      const at = rng.int(0, good.length - 1);
      const random = Array.from({ length: rng.int(1, 300) }, letter).join('');
      const bad = [
        good.slice(0, at),
        good.slice(0, at) + letter() + good.slice(at + 1),
        good + letter(),
        good.slice(at) + good.slice(0, at),
        random,
        'AQ' + random,
      ][i % 6]!;
      const res = decodeTeam(bad, data);
      if (res.ok && bad !== good) accepted++;
    }
    expect(accepted).toBe(0);
  });
});
