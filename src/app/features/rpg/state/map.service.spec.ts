import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SfxService } from '../../../core/audio/sfx.service';
import { PokeApiClient } from '../../../core/api/pokeapi.client';
import { BattleService } from '../../battle/battle.service';
import { defaultSave } from '../../../game/rpg/save';
import { centerFlag, visitedFlag } from '../../../game/rpg/travel';
import { RpgService } from '../rpg.service';
import { EncounterService } from './encounter.service';

describe('world map and fast travel through the facade', () => {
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
    return svc;
  };

  it('opens from the overworld and the menu only', () => {
    const svc = game();
    svc.phase.set('dialogue');
    svc.openMap();
    expect(svc.mapOpen()).toBe(false);
    svc.phase.set('menu');
    svc.openMap();
    expect(svc.mapOpen()).toBe(true);
    expect(svc.phase()).toBe('overworld');
  });

  it('reels the line in before the map opens', () => {
    vi.useFakeTimers();
    try {
      const svc = game();
      const start = vi.spyOn(TestBed.inject(EncounterService), 'start');
      svc.game.set({ ...svc.game()!, map: 'route-1', bag: { 'old-rod': 1 } });
      TestBed.inject(EncounterService).fish(svc.map()!);
      svc.openMap();
      vi.advanceTimersByTime(5000);
      expect(svc.mapOpen()).toBe(true);
      expect(start).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('records a visit on every warp and the Center on healing', () => {
    const svc = game();
    svc.game.set({ ...svc.game()!, map: 'gym-town', x: 3, y: 5, facing: 'up' });
    svc.commitStep('up');
    expect(svc.game()!.map).toBe('center');
    svc.healAtCenter();
    expect(svc.hasFlag(centerFlag('gym-town'))).toBe(true);
    expect(svc.hasFlag(visitedFlag('gym-town'))).toBe(true);
  });

  it('flies to a used Center and says why it cannot', () => {
    const svc = game();
    expect(svc.travel('gym-town')).toBe(false);
    expect(svc.toast()).toBeTruthy();
    svc.game.set({ ...svc.game()!, flags: { [visitedFlag('gym-town')]: true, [centerFlag('gym-town')]: true } });
    svc.openMap();
    expect(svc.travel('gym-town')).toBe(true);
    expect(svc.mapOpen()).toBe(false);
    expect(svc.game()).toMatchObject({ map: 'gym-town', x: 3, y: 5, facing: 'down' });
  });

  it('derives the visits of an older save when it is loaded', () => {
    const old = { ...defaultSave('Old', false, 1), map: 'stonehollow', x: 6, y: 4, badges: ['Hive Badge', 'Boulder Badge'], flags: { starter: true } };
    localStorage.setItem('pv:rpg:save', JSON.stringify({ v: 1, data: old }));
    const svc = TestBed.inject(RpgService);
    svc.continue(1);
    expect(svc.hasFlag(centerFlag('gym-town'))).toBe(true);
    expect(svc.hasFlag(visitedFlag('sunreach'))).toBe(false);
  });
});
