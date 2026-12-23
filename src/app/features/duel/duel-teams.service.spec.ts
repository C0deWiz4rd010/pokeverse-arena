import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeBattler, makeMove } from '../../../testing/battle';
import { makePokemonDto } from '../../../testing/pokemon-dto';
import { PokeApiClient } from '../../core/api/pokeapi.client';
import { TEAM_DATA_LOADER } from '../../core/api/team-data';
import { BattlerFactory } from '../../core/battle/battler-factory';
import type { TeamSet } from '../../game/team/team-set';
import { DuelTeamsService } from './duel-teams.service';

const entry = (name: string) => ({ move: { name, url: '' }, version_group_details: [] });
const set = (moves: string[]): TeamSet => ({
  id: 25,
  nickname: 'Sparky',
  ability: 'wonder-guard',
  moves,
  level: 100,
  natureName: '',
});

describe('DuelTeamsService', () => {
  const move = vi.fn<(name: string) => Promise<unknown>>();
  const fromLoadout = vi.fn<(loadout: object, level?: number) => Promise<unknown>>();

  beforeEach(() => {
    move.mockReset().mockResolvedValue({});
    fromLoadout
      .mockReset()
      .mockResolvedValue(makeBattler({ moves: [makeMove({ name: 'thunderbolt' })] }));
    TestBed.configureTestingModule({
      providers: [
        {
          provide: PokeApiClient,
          useValue: {
            pokemon: (id: number) =>
              Promise.resolve({
                ...makePokemonDto({ id }),
                moves: [entry('thunderbolt'), entry('surf')],
              }),
            move,
          },
        },
        { provide: BattlerFactory, useValue: { fromLoadout } },
        { provide: TEAM_DATA_LOADER, useValue: () => Promise.reject(new Error('offline')) },
      ],
    });
  });

  it('fields only what the species can have, at the level of the duel', async () => {
    const { team, failed } = await TestBed.inject(DuelTeamsService).build([
      set(['spore', 'thunderbolt']),
    ]);
    expect(team).toHaveLength(1);
    expect(failed).toEqual([]);
    expect(fromLoadout).toHaveBeenCalledWith(
      expect.objectContaining({ id: 25, ability: '', moves: ['thunderbolt'] }),
      50,
    );
  });

  it('reports a Pokémon whose moves cannot be loaded instead of weakening it', async () => {
    const service = TestBed.inject(DuelTeamsService);
    move.mockRejectedValue(new Error('offline'));
    const chosen = set(['surf']);
    expect(await service.build([chosen])).toEqual({ team: [], failed: [chosen] });
    fromLoadout.mockResolvedValue(makeBattler({ moves: [makeMove({ name: 'struggle' })] }));
    const usual = set([]);
    expect((await service.build([usual])).failed).toEqual([usual]);
  });

  it('says so when the lists for reading a team are missing', async () => {
    const result = await TestBed.inject(DuelTeamsService).read('x');
    expect(result).toEqual({ ok: false, error: 'offline' });
  });
});
