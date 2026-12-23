import { describe, expect, it } from 'vitest';
import { shippedTeamData } from '../../core/api/team-data.testing';
import { MAX_NICKNAME, cleanNickname, lookUp } from './team-set';

describe('cleanNickname', () => {
  it('leaves ordinary names alone', () => {
    for (const name of ['Sparky', 'Bob (M)', 'Zoë', '龍の子', 'a"b<c>&d', '🔥Glut🔥']) {
      expect(cleanNickname(name)).toBe(name);
    }
  });

  it('removes what could hide or reorder the text around the name', () => {
    expect(cleanNickname('Bob\u202eevil\u202c')).toBe('Bobevil');
    expect(cleanNickname('\u2066A\u2069\u200b\ufeff\u00adB\u0000\u0007')).toBe('AB');
    // The separator the translation layer uses around typed names.
    expect(cleanNickname('\u2063Red\u2063')).toBe('Red');
    expect(cleanNickname('one\ntwo\tthree')).toBe('one two three');
  });

  it('gives no name that looks empty', () => {
    for (const raw of ['', '   ', '\u200d\u200d', '\u202e', '\ufe0f', '\u3164\u2800']) {
      expect(cleanNickname(raw)).toBe('');
    }
  });

  it('cuts at the limit, but never through an emoji', () => {
    expect(cleanNickname('x'.repeat(5000))).toHaveLength(MAX_NICKNAME);
    expect(cleanNickname('x'.repeat(19) + '🔥')).toBe('x'.repeat(19));
    expect(cleanNickname('A\ud83d')).toBe('A');
  });
});

describe('lookUp', () => {
  it('knows Pokémon and forms, and nothing else', () => {
    const data = shippedTeamData();
    expect(lookUp(data, 25)).toEqual({ slug: 'pikachu', types: ['electric'] });
    expect(lookUp(data, 10034)?.slug).toBe('charizard-mega-x');
    for (const id of [0, -1, 1.5, 1026, 10000, 99999, NaN]) expect(lookUp(data, id)).toBeNull();
  });
});
