import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PokeApiClient } from '../../core/api/pokeapi.client';
import { SfxService } from '../../core/audio/sfx.service';
import { makePartyMon } from '../../game/rpg/party';
import { BattleService } from '../battle/battle.service';
import { RpgService } from './rpg.service';
import { RPG_SEED } from './state/rpg-store';

/** Game randomness belongs to the save: reloading must not roll anything again. */
describe('RpgService randomness', () => {
  let seed = 0;
  let buildBattler: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    localStorage.clear();
    seed = 1000;
    buildBattler = vi.fn(() => Promise.resolve({ id: 4, name: 'charmander', stats: { hp: 40 } }));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: RPG_SEED, useValue: () => seed++ },
        { provide: SfxService, useValue: { play: vi.fn(), impact: vi.fn() } },
        { provide: PokeApiClient, useValue: {} },
        { provide: BattleService, useValue: { buildBattler } },
      ],
    });
  });

  const cave = (slot: 1 | 2 = 1) => {
    const svc = TestBed.inject(RpgService);
    svc.newGame('Red', slot);
    svc.game.set({ ...svc.game()!, map: 'cave', x: 1, y: 1, party: [makePartyMon('charmander', 4, 30, 90)], flags: { starter: true, 'first-battle': true } });
    svc.phase.set('overworld');
    svc.persist();
    return svc;
  };

  /** Pace the cave until a wild shows up: how many steps it took and what it was. */
  const nextWild = (svc: RpgService) => {
    for (let step = 1; step < 200; step++) {
      svc.commitStep(step % 2 ? 'right' : 'left');
      if (svc.phase() === 'battle') return { step, ...svc.battleSetup()! };
    }
    throw new Error('no encounter');
  };

  it('meets the same wild after a reload', () => {
    const svc = cave();
    const before = localStorage.getItem('pv:rpg:save')!;
    const first = nextWild(svc);
    localStorage.setItem('pv:rpg:save', before);
    svc.continue(1);
    expect(nextWild(svc)).toEqual(first);
  });

  it('moves on to a new roll once a wild was met', () => {
    const svc = cave();
    nextWild(svc);
    const count = svc.game()!.rng.draws.encounter!;
    svc.endBattle();
    svc.continue(1);
    expect(svc.game()!.rng.draws.encounter).toBe(count);
  });

  it('gives every slot its own stream', () => {
    const svc = cave(1);
    const first = svc.game()!.rng.seed;
    cave(2);
    expect(svc.game()!.rng.seed).not.toBe(first);
  });

  it('counts a thrown ball before showing its result', () => {
    const svc = cave();
    const a = svc.catchRng()!.next();
    svc.continue(1);
    expect(svc.catchRng()!.next()).not.toBe(a);
    expect(svc.game()!.rng.draws.catch).toBe(2);
  });

  it('keeps changes made while a granted partner was loading', async () => {
    const svc = cave();
    const running = svc.grantPokemon('charmander', 5);
    svc.addItem('revive', 2);
    await running;
    expect(svc.itemCount('revive')).toBe(2);
    expect(svc.party()).toHaveLength(2);
  });
});
