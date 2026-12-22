import { describe, expect, it } from 'vitest';
import type { PokemonDto } from '../../core/dto/pokeapi.dto';
import type { BattleMove } from '../engine';
import {
  canReplace,
  forgottenMoves,
  learnedBetween,
  learnedOnEvolution,
  levelUpTable,
  swapMoves,
  teach,
} from './learning';
import { makePartyMon } from './party';

const at = (name: string, ...levels: number[]) => ({
  move: { name, url: '' },
  version_group_details: levels.map((level_learned_at) => ({
    level_learned_at,
    move_learn_method: { name: 'level-up', url: '' },
    version_group: { name: 'x', url: '' },
  })),
});
const dto = { moves: [at('tackle', 1), at('ember', 9, 7), at('slash', 0), at('flare', 30)] } as unknown as Pick<PokemonDto, 'moves'>;
const hit = { name: 'hit', damageClass: 'physical', power: 40 } as BattleMove;
const growl = { name: 'growl', damageClass: 'status', power: 0 } as BattleMove;

describe('learning', () => {
  const table = levelUpTable(dto);

  it('takes the earliest level a move is learned at', () => {
    expect(table.get('ember')).toBe(7);
    expect(learnedBetween(table, 5, 30)).toEqual(['ember', 'flare']);
    expect(learnedBetween(table, 7, 29)).toEqual([]);
    expect(learnedOnEvolution(table, 30)).toEqual(['slash', 'flare']);
    expect(forgottenMoves(table, 10, ['tackle'])).toEqual(['slash', 'ember']);
  });

  it('never gives up the last damaging move for one that does no damage', () => {
    expect(canReplace([hit, growl], 0, growl)).toBe(false);
    expect(canReplace([hit, growl], 1, growl)).toBe(true);
    expect(canReplace([hit, growl], 0, hit)).toBe(true);
    expect(canReplace([growl], 0, growl)).toBe(true);
  });

  it('teaches into a free or a chosen slot, keeping PP aligned', () => {
    const mon = { ...makePartyMon('charmander', 4, 10, 30), moves: ['tackle', 'growl'], pp: [3, 40] };
    expect(teach(mon, 'ember', 25)).toMatchObject({ moves: ['tackle', 'growl', 'ember'], pp: [3, 40, 25] });
    expect(teach(mon, 'ember', 25, 0)).toMatchObject({ moves: ['ember', 'growl'], pp: [25, 40] });
    expect(teach(mon, 'tackle', 35)).toBeNull();
    expect(swapMoves(mon, 0, 1)).toMatchObject({ moves: ['growl', 'tackle'], pp: [40, 3] });
  });
});
