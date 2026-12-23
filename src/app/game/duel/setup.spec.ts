import { describe, expect, it } from 'vitest';
import { SeededRng } from '../../core/utils/rng';
import type { TeamSet } from '../team/team-set';
import { cleanName, distinctNames, legalSet, replacementOrder } from './setup';

describe('cleanName', () => {
  it('keeps ordinary names and falls back for empty ones', () => {
    expect(cleanName('  Zoë   Müller ', 'Player 1')).toBe('Zoë Müller');
    expect(cleanName(' \u200b ', 'Player 1')).toBe('Player 1');
  });

  it('removes control and direction characters', () => {
    expect(cleanName('An\u202ena\u0007\nB', 'x')).toBe('Anna B');
  });

  it('cuts long names between characters', () => {
    const name = cleanName('🐉'.repeat(40), 'x');
    expect([...name]).toHaveLength(16);
    expect(name).toBe('🐉'.repeat(16));
  });
});

describe('distinctNames', () => {
  it('tells equal names apart', () => {
    expect(distinctNames('Anna', 'Ben')).toEqual(['Anna', 'Ben']);
    expect(distinctNames('Anna', 'anna')).toEqual(['Anna', 'anna 2']);
  });
});

describe('legalSet', () => {
  const set = (over: Partial<TeamSet>): TeamSet => ({
    id: 25,
    nickname: 'Sparky',
    ability: 'static',
    moves: [],
    level: 100,
    natureName: '',
    ...over,
  });

  it('drops what the species cannot have', () => {
    const legal = legalSet(
      set({ ability: 'wonder-guard', moves: ['surf', 'surf', 'spore', 'a', 'b', 'c', 'd'] }),
      new Set(['surf', 'a', 'b', 'c', 'd']),
      new Set(['static']),
    );
    expect(legal).toMatchObject({ ability: '', moves: ['surf', 'a', 'b', 'c'], id: 25 });
  });
});

describe('replacementOrder', () => {
  const coin = () => new SeededRng('coin');
  it('sends the faster newcomer in first', () => {
    expect(replacementOrder([1, 2], [50, 90], coin())).toEqual([
      { side: 1, to: 2 },
      { side: 0, to: 1 },
    ]);
    expect(replacementOrder([1, 2], [90, 50], coin())[0]).toEqual({ side: 0, to: 1 });
  });

  it('decides a tie by the coin alone', () => {
    const firsts = Array.from(
      { length: 40 },
      (_, i) => replacementOrder([1, 2], [70, 70], new SeededRng(i))[0].side,
    );
    expect(new Set(firsts)).toEqual(new Set([0, 1]));
    expect(replacementOrder([1, 2], [70, 70], coin())).toEqual(
      replacementOrder([1, 2], [70, 70], coin()),
    );
  });
});
