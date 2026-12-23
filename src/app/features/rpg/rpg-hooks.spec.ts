import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PokeApiClient } from '../../core/api/pokeapi.client';
import { SfxService } from '../../core/audio/sfx.service';
import { makePartyMon } from '../../game/rpg/party';
import type { TrainerDef } from '../../game/rpg/rpg-types';
import { BattleService } from '../battle/battle.service';
import { RpgService } from './rpg.service';
import { DepthsService } from './state/depths.service';

describe('facade hooks for scripts and Wardens', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: SfxService, useValue: { play: vi.fn() } },
        { provide: PokeApiClient, useValue: {} },
        { provide: BattleService, useValue: {} },
      ],
    });
  });

  const game = () => {
    const svc = TestBed.inject(RpgService);
    svc.newGame('Red', 1);
    svc.dialogue.set(null);
    svc.phase.set('overworld');
    svc.game.set({ ...svc.game()!, party: [makePartyMon('pikachu', 25, 10, 20)] });
    return svc;
  };

  it('hands depths nodes to the Depths service', () => {
    const svc = game();
    const handle = vi.spyOn(TestBed.inject(DepthsService), 'handle');
    svc.runScript([{ depths: { do: 'records' } }]);
    expect(handle).toHaveBeenCalledWith({ do: 'records' }, expect.any(Function));
  });

  it('pays for a Warden without setting a flag or booking a rematch', () => {
    const svc = game();
    const money = svc.game()!.money;
    svc.battleSetup.set({ kind: 'trainer', foeSpecies: 'sableye', foeLevel: 42, foeCatchRate: 0, elite: { ai: 'elite' } });
    svc.finishTrainer(0, 'depths-guard:5');
    expect(svc.game()!.flags).not.toHaveProperty('depths-guard:5');
    expect(Object.keys(svc.game()!.flags).filter((f) => f.startsWith('rematch'))).toEqual([]);
    expect(svc.game()!.money).toBe(money);
  });

  it('starts the fight a talking NPC offered', () => {
    const svc = game();
    const trainer: TrainerDef = { name: 'Blue', team: [{ species: 'eevee', level: 5 }], reward: 1, intro: 'i', defeat: 'd', flag: 'f' };
    const npc = { id: 'x', x: 4, y: 3, facing: 'down' as const, sprite: 'boy', kind: 'talk' as const, script: [{ startTrainer: true as const }], trainer };
    const map = svc.map()!;
    vi.spyOn(svc, 'map').mockReturnValue({ ...map, npcs: [npc] });
    svc.game.set({ ...svc.game()!, x: 4, y: 4, facing: 'up' });
    svc.interact();
    expect(svc.battleSetup()).toMatchObject({ kind: 'trainer', trainerName: 'Blue' });
  });
});
