import { describe, expect, it } from 'vitest';
import {
  matchesPokemonName,
  nameMatchRank,
  normalizePokemonQuery,
  parseDexNumber,
  searchDexEntries,
} from './search';

const MONS = [
  { id: 25, name: 'pikachu' },
  { id: 83, name: 'farfetchd' },
  { id: 122, name: 'mr-mime' },
  { id: 250, name: 'ho-oh' },
  { id: 669, name: 'flabebe' },
  { id: 29, name: 'nidoran-f' },
  { id: 785, name: 'tapu-koko' },
  { id: 172, name: 'pichu' },
];

describe('normalizePokemonQuery', () => {
  it('turns displayed names into slugs', () => {
    expect(normalizePokemonQuery('  Mr. Mime ')).toBe('mr-mime');
    expect(normalizePokemonQuery('Tapu   Koko')).toBe('tapu-koko');
    expect(normalizePokemonQuery('Farfetch’d')).toBe('farfetchd');
    expect(normalizePokemonQuery("farfetch'd")).toBe('farfetchd');
    expect(normalizePokemonQuery('Flabébé')).toBe('flabebe');
    expect(normalizePokemonQuery('Nidoran♀')).toBe('nidoran-f');
    expect(normalizePokemonQuery('ho_oh')).toBe('ho-oh');
    expect(normalizePokemonQuery('')).toBe('');
  });
});

describe('name matching', () => {
  it('ranks prefix before contains and accepts hyphen-free spellings', () => {
    expect(nameMatchRank('mr-mime', 'mr-mime')).toBe(0);
    expect(nameMatchRank('mr-mime', 'mime')).toBe(1);
    expect(nameMatchRank('ho-oh', 'hooh')).toBe(0);
    expect(nameMatchRank('pikachu', 'zzz')).toBe(-1);
    expect(matchesPokemonName('mr-mime', 'Mr Mime')).toBe(true);
    expect(matchesPokemonName('tapu-koko', 'tapu koko')).toBe(true);
    expect(matchesPokemonName('ho-oh', 'ho oh')).toBe(true);
  });

  it('parses dex numbers', () => {
    expect(parseDexNumber('#25')).toBe(25);
    expect(parseDexNumber('25')).toBe(25);
    expect(parseDexNumber('pika')).toBeNull();
  });
});

describe('searchDexEntries', () => {
  it('finds what the UI displays', () => {
    expect(searchDexEntries(MONS, 'mr mime').map((m) => m.id)).toEqual([122]);
    expect(searchDexEntries(MONS, 'Ho Oh').map((m) => m.id)).toEqual([250]);
    expect(searchDexEntries(MONS, "farfetch'd").map((m) => m.id)).toEqual([83]);
  });

  it('puts the exact number first, then prefixes, then other hits', () => {
    expect(searchDexEntries(MONS, 'pi').map((m) => m.name)).toEqual(['pikachu', 'pichu']);
    expect(searchDexEntries(MONS, 'chu').map((m) => m.name)).toEqual(['pikachu', 'pichu']);
    expect(searchDexEntries(MONS, '#25')[0]!.name).toBe('pikachu');
  });

  it('respects the limit and ignores blank queries', () => {
    expect(searchDexEntries(MONS, 'p', 1)).toHaveLength(1);
    expect(searchDexEntries(MONS, '   ')).toEqual([]);
  });
});
