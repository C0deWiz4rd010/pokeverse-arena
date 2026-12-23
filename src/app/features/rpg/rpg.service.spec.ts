import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SfxService } from '../../core/audio/sfx.service';
import { PokeApiClient } from '../../core/api/pokeapi.client';
import { BattleService } from '../battle/battle.service';
import { CollectionService } from '../../core/collection/collection.service';
import { ToastService } from '../../core/ui/toast/toast.service';
import { defaultSave, sanitizeSave } from '../../game/rpg/save';
import { makePartyMon } from '../../game/rpg/party';
import { questLog } from '../../game/rpg/quests';
import { catchChance } from '../../game/rpg/catch';
import { SaveService } from '../../core/storage/save.service';
import { RpgService } from './rpg.service';

const KEY = 'pv:rpg:save';

describe('RpgService flush on page hide', () => {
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

  const hide = () => window.dispatchEvent(new Event('pagehide'));

  it('does not rewrite a save that did not change since the last persist', () => {
    const svc = TestBed.inject(RpgService);
    svc.newGame('Red', 1);
    // e.g. restored or reset behind the service's back
    localStorage.removeItem(KEY);
    hide();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('does not rewrite a freshly loaded save', () => {
    TestBed.inject(RpgService).newGame('Red', 1);
    const svc = TestBed.inject(RpgService);
    svc.exitToTitle();
    svc.continue(1);
    localStorage.removeItem(KEY);
    hide();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('still saves unpersisted changes', () => {
    const svc = TestBed.inject(RpgService);
    svc.newGame('Red', 1);
    const facing = svc.game()!.facing === 'left' ? 'right' : 'left';
    svc.face(facing);
    hide();
    expect(localStorage.getItem(KEY)).toContain(`"facing":"${facing}"`);
  });
});

describe('RpgService adventure fixes', () => {
  let buildBattler: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    localStorage.clear();
    buildBattler = vi.fn(() => Promise.resolve({ id: 4, name: 'charmander', stats: { hp: 20 } }));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: SfxService, useValue: { play: vi.fn() } },
        { provide: PokeApiClient, useValue: {} },
        { provide: BattleService, useValue: { buildBattler } },
      ],
    });
  });

  const game = (patch = {}) => {
    const svc = TestBed.inject(RpgService);
    svc.newGame('Red', 1);
    svc.game.set({ ...svc.game()!, ...patch });
    svc.phase.set('overworld');
    return svc;
  };
  const mon = () => makePartyMon('charmander', 4, 16, 20);

  it('wakes up outside the Center that healed last', () => {
    const svc = game({ map: 'center', doorReturn: { map: 'sunreach', x: 3, y: 4, facing: 'down' } });
    svc.healAtCenter();
    expect(svc.game()!.respawn).toEqual({ map: 'sunreach', x: 3, y: 4 });
  });

  it('registers starters, catches and evolutions in the collection', async () => {
    const svc = game();
    const register = vi.spyOn(TestBed.inject(CollectionService), 'register');
    await svc.chooseStarter('charmander');
    expect(register).toHaveBeenCalledWith(4, { shiny: false, source: 'adventure' });
    svc.addCaught({ ...makePartyMon('pidgey', 16, 3, 10), shiny: true });
    expect(register).toHaveBeenCalledWith(16, { shiny: true, source: 'adventure' });
    await svc.applyEvolution(svc.game()!.party[0]!.uid, 'charmeleon', 5);
    expect(register).toHaveBeenCalledWith(5, { shiny: false, source: 'adventure' });
  });

  it('gives only one starter on a double click', async () => {
    const svc = game();
    await Promise.all([svc.chooseStarter('charmander'), svc.chooseStarter('squirtle')]);
    expect(svc.game()!.party).toHaveLength(1);
  });

  it('keeps changes made while an evolution was loading', async () => {
    const m = mon();
    const svc = game({ party: [m] });
    const running = svc.applyEvolution(m.uid, 'charmeleon', 5);
    svc.addItem('potion', 5);
    await running;
    expect(svc.game()!.bag.potion).toBe(8);
    expect(svc.game()!.party[0]!.species).toBe('charmeleon');
  });

  it('shows messages as app toasts where the overworld bubble is hidden', () => {
    const svc = game();
    const show = vi.spyOn(TestBed.inject(ToastService), 'show');
    svc.showToast('hello');
    expect(svc.toast()).toBe('hello');
    expect(show).not.toHaveBeenCalled();
    for (const phase of ['battle', 'menu', 'shop'] as const) {
      svc.phase.set(phase);
      svc.showToast(phase);
      expect(show).toHaveBeenLastCalledWith(expect.objectContaining({ title: phase }), 2600);
    }
  });

  it('cures bad poisoning with an Antidote and counts it for catching', () => {
    const svc = game({ party: [{ ...mon(), status: 'toxic' }], bag: { antidote: 1 } });
    svc.useFieldItem('antidote', 0);
    expect(svc.game()!.party[0]!.status).toBe('none');
    expect(catchChance(100, 1, 'toxic', 'poke-ball')).toBe(catchChance(100, 1, 'poison', 'poke-ball'));
  });

  it('keeps the champion banner for a champion who skipped the bug catcher', () => {
    const svc = game({ party: [mon()], badges: ['Hive Badge'], flags: { starter: true, 'beat-champion': true, 'beat-rival-5': true } });
    expect(svc.objective()).toContain('CHAMPION');
  });

  it('wants a night-time catch for the nocturnal quest', () => {
    const done = () => questLog(svc.game()!).find((q) => q.quest.id === 'nightowl')!.done;
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 1, 12));
    const svc = game();
    svc.addCaught(makePartyMon('lapras', 131, 20, 50));
    expect(done()).toBe(false);
    vi.setSystemTime(new Date(2026, 0, 1, 23));
    svc.addCaught(makePartyMon('zubat', 41, 20, 30));
    expect(done()).toBe(true);
    vi.useRealTimers();
  });

  it('repairs an old save left with an empty party', () => {
    const save = { ...defaultSave('Red', true), flags: { starter: true }, box: [mon()] };
    TestBed.inject(SaveService).write('rpg:save', save);
    const svc = TestBed.inject(RpgService);
    svc.continue(1);
    expect(svc.game()!.party).toHaveLength(1);
    expect(svc.game()!.box).toHaveLength(0);
  });

  it('offers a new partner when an old empty save has nothing in the box', () => {
    TestBed.inject(SaveService).write('rpg:save', { ...defaultSave('Red', true), flags: { starter: true } });
    const svc = TestBed.inject(RpgService);
    svc.continue(1);
    expect(svc.phase()).toBe('starter');
    expect(svc.hasFlag('starter')).toBe(false);
  });

  it('sanitises the optional parts of a save', () => {
    const out = sanitizeSave({
      ...defaultSave(),
      bag: { potion: 1, 'master-ball': 9, toString: 3 },
      nuzlocke: { fallen: [], usedEncounters: 'x' },
      doorReturn: { map: 'nowhere', x: 1, y: 1 },
      forage: { day: 4 },
      battle: { setup: { kind: 'wild' } },
    })!;
    expect(out.bag).toEqual({ potion: 1 });
    expect(out.nuzlocke!.usedEncounters).toEqual([]);
    expect(out.doorReturn).toBeUndefined();
    expect(out.forage).toBeUndefined();
    expect(out.battle).toBeUndefined();
  });
});
