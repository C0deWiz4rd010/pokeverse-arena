import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SfxService } from '../../core/audio/sfx.service';
import { PokeApiClient } from '../../core/api/pokeapi.client';
import { BattleService } from '../battle/battle.service';
import { SeededRng } from '../../core/utils/rng';
import { ledgeLanding } from '../../game/rpg/movement';
import { getMap } from '../../game/rpg/maps';
import { appStore } from '../../core/storage/envelope-store';
import { EVOLVED } from '../../game/progress/species';
import { readJournal, readSpecies } from '../../game/progress/store';
import { forageDay } from '../../game/rpg/forage';
import { makePartyMon } from '../../game/rpg/party';
import type { Direction, PartyMon, RpgSave, ScriptNode, TrainerDef } from '../../game/rpg/rpg-types';
import { RpgService } from './rpg.service';
import { EncounterService } from './state/encounter.service';
import { RpgStore } from './state/rpg-store';

/** Behaviour of the Adventure's facade: what has to stay the same however it is built inside. */
describe('RpgService behaviour', () => {
  let buildBattler: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    localStorage.clear();
    buildBattler = vi.fn(() => Promise.resolve({ id: 4, name: 'charmander', stats: { hp: 40 } }));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: SfxService, useValue: { play: vi.fn(), impact: vi.fn() } },
        { provide: PokeApiClient, useValue: {} },
        { provide: BattleService, useValue: { buildBattler } },
      ],
    });
  });

  /** Every die comes up the same: 0 always triggers (and is shiny), 0.99 never does. */
  const dice = (value: number) => {
    vi.spyOn(SeededRng.prototype, 'next').mockReturnValue(value);
    vi.spyOn(Math, 'random').mockReturnValue(value);
  };
  const mon = (patch: Partial<PartyMon> = {}): PartyMon => ({ ...makePartyMon('charmander', 4, 16, 40), ...patch });
  const game = (patch: Partial<RpgSave> = {}) => {
    const svc = TestBed.inject(RpgService);
    svc.newGame('Red', 1, !!patch.nuzlocke);
    svc.game.set({ ...svc.game()!, party: [mon()], flags: { starter: true }, ...patch });
    svc.dialogue.set(null);
    svc.phase.set('overworld');
    return svc;
  };
  const at = (map: string, x: number, y: number, facing: Direction = 'down') => ({ map, x, y, facing });
  const stored = () => JSON.parse(localStorage.getItem('pv:rpg:save')!).data as RpgSave;
  const run = (svc: RpgService, nodes: ScriptNode[]) => {
    svc.runScript(nodes);
    for (let i = 0; i < 20 && svc.dialogue() && !svc.dialogue()!.choices; i++) svc.advance();
  };

  describe('warps and gates', () => {
    it('enters a building and leaves by the same door', () => {
      const svc = game(at('home-town', 3, 9));
      expect(svc.commitStep('up')).toEqual({ moved: true, warped: true, grass: false, hopped: false });
      expect(svc.game()).toMatchObject({ map: 'center', x: 4, y: 4, facing: 'up' });
      expect(svc.game()!.doorReturn).toEqual({ map: 'home-town', x: 3, y: 9, facing: 'down' });
      expect(stored().map).toBe('center');
      svc.commitStep('down');
      expect(svc.game()).toMatchObject({ map: 'home-town', x: 3, y: 9, facing: 'down' });
    });

    it('keeps the player behind a badge gate', () => {
      const svc = game(at('mistfall', 11, 7, 'down'));
      expect(svc.commitStep('right')).toEqual({ moved: false, warped: false, grass: false });
      expect(svc.game()).toMatchObject({ map: 'mistfall', x: 11, y: 7, facing: 'right' });
      expect(svc.toast()).toContain('Tide Badge');
      svc.game.set({ ...svc.game()!, badges: ['Tide Badge'] });
      expect(svc.commitStep('right').warped).toBe(true);
      expect(svc.game()!.map).toBe('route-5');
    });
  });

  describe('stepping', () => {
    it('turns but does not move into a wall', () => {
      const svc = game(at('home-town', 1, 9));
      expect(svc.canStep('left')).toBe(false);
      expect(svc.commitStep('left')).toEqual({ moved: false, warped: false, grass: false });
      expect(svc.game()).toMatchObject({ x: 1, y: 9, facing: 'left' });
    });

    it('hops down a ledge', () => {
      const map = getMap('route-4')!;
      const y = map.tiles.findIndex((row) => row.includes('ledge'));
      const x = map.tiles[y]!.indexOf('ledge');
      expect(ledgeLanding(map, x, y, 'down')).not.toBeNull();
      dice(0.99);
      const svc = game(at('route-4', x, y - 1));
      expect(svc.commitStep('down')).toMatchObject({ moved: true, hopped: true });
      expect(svc.game()).toMatchObject({ x, y: y + 1 });
    });

    it('picks up a ground item once', () => {
      dice(0.99);
      const svc = game({ ...at('route-1', 8, 10), bag: {} });
      svc.commitStep('up');
      expect(svc.game()!.bag.potion).toBe(1);
      expect(svc.hasFlag('route1-potion')).toBe(true);
      expect(svc.toast()).toBe('Found Potion!');
      expect(stored().bag.potion).toBe(1);
      svc.commitStep('down');
      svc.commitStep('up');
      expect(svc.game()!.bag.potion).toBe(1);
    });

    it('burns a Repel charge per step, holds wilds off and says when it wears off', () => {
      dice(0);
      const svc = game({ ...at('route-1', 2, 8), repelSteps: 2 });
      expect(svc.commitStep('up')).toMatchObject({ grass: true });
      expect(svc.phase()).toBe('overworld');
      expect(svc.game()!.repelSteps).toBe(1);
      svc.commitStep('down');
      expect(svc.game()!.repelSteps).toBe(0);
      expect(svc.toast()).toBe('The Repel wore off.');
      svc.commitStep('up');
      expect(svc.phase()).toBe('battle');
    });

    it('counts a step onto an item like any other: Repel, poison, but no wild Pokémon', () => {
      dice(0);
      const svc = game({ ...at('route-1', 8, 10), repelSteps: 5 });
      expect(svc.commitStep('up').moved).toBe(true);
      expect(svc.hasFlag('route1-potion')).toBe(true);
      expect(svc.game()!.repelSteps).toBe(4);
      expect(svc.battleSetup()?.kind).not.toBe('wild');
    });

    it('starts the poison count afresh for another adventure', () => {
      dice(0.99);
      const svc = game({ ...at('route-1', 5, 1), party: [mon({ status: 'poison', currentHp: 20 })] });
      svc.commitStep('down');
      svc.commitStep('up');
      svc.commitStep('down');
      const other = game({ ...at('route-1', 5, 1), party: [mon({ status: 'poison', currentHp: 20 })] });
      other.commitStep('down');
      expect(other.party()[0]!.currentHp).toBe(20);
    });

    it('drains a poisoned partner every fourth step, never below 1 HP', () => {
      dice(0.99);
      const svc = game({ ...at('route-1', 5, 1), party: [mon({ status: 'poison', currentHp: 2 })] });
      for (const d of ['down', 'down', 'down'] as const) svc.commitStep(d);
      expect(svc.party()[0]!.currentHp).toBe(2);
      svc.commitStep('down');
      expect(svc.party()[0]!.currentHp).toBe(1);
      expect(svc.toast()).toBe('Charmander is hurt by poison!');
      expect(stored().party[0]!.currentHp).toBe(1);
      for (const d of ['down', 'down', 'down', 'down'] as const) svc.commitStep(d);
      expect(svc.party()[0]!.currentHp).toBe(1);
    });

    it('starts a wild battle in the grass with a checkpoint', () => {
      dice(0);
      const svc = game(at('route-1', 2, 8));
      svc.commitStep('up');
      expect(svc.phase()).toBe('battle');
      expect(svc.battleSetup()).toMatchObject({ kind: 'wild', foeSpecies: 'pidgey', foeLevel: 3, foeCatchRate: 255, shiny: true });
      expect(svc.hasFlag('first-battle')).toBe(true);
      expect(stored().battle!.setup.foeSpecies).toBe('pidgey');
      expect(svc.nuzCatchAllowed()).toBe(true);
    });

    it('rolls on every step in a cave', () => {
      dice(0);
      const svc = game(at('cave', 2, 1));
      expect(svc.commitStep('right').grass).toBe(false);
      expect(svc.battleSetup()!.foeSpecies).toBe('geodude');
    });

    it('meets nobody without a party or when the die says no', () => {
      dice(0);
      const svc = game({ ...at('route-1', 2, 8), party: [] });
      svc.commitStep('up');
      expect(svc.phase()).toBe('overworld');
      vi.restoreAllMocks();
      dice(0.99);
      svc.game.set({ ...svc.game()!, ...at('route-1', 2, 8), party: [mon()] });
      svc.commitStep('up');
      expect(svc.phase()).toBe('overworld');
    });
  });

  describe('trainers', () => {
    const sam = () => getMap('home-town')!.npcs.find((n) => n.id === 'Bug Catcher Sam')!;

    it('is spotted along a trainer line of sight, and the battle starts once they have come over', () => {
      vi.useFakeTimers();
      dice(0.99);
      const svc = game(at('route-1', 6, 6));
      svc.commitStep('up');
      expect(svc.approach()?.npcId).toBe('Lass Mia');
      expect(svc.phase()).toBe('overworld');
      expect(svc.commitStep('up').moved).toBe(false);
      vi.advanceTimersByTime(3000);
      vi.useRealTimers();
      expect(svc.approach()).toBeNull();
      expect(svc.phase()).toBe('battle');
      expect(svc.battleSetup()).toMatchObject({ kind: 'trainer', trainerName: 'Lass Mia', winFlag: 'beat-lass', reward: 360, portrait: 'lass' });
    });

    it('is seen again after leaving while the trainer was on the way, and only once', () => {
      vi.useFakeTimers();
      dice(0.99);
      const svc = game(at('route-1', 6, 6));
      svc.commitStep('up');
      svc.exitToTitle();
      vi.advanceTimersByTime(3000);
      expect(svc.battleSetup()).toBeNull();
      svc.continue(1);
      expect(svc.approach()?.npcId).toBe('Lass Mia');
      vi.advanceTimersByTime(3000);
      vi.useRealTimers();
      expect(svc.battleSetup()).toMatchObject({ trainerName: 'Lass Mia' });
    });

    it('walks past a beaten trainer', () => {
      dice(0.99);
      const svc = game({ ...at('route-1', 6, 6), flags: { starter: true, 'beat-lass': true } });
      svc.commitStep('up');
      expect(svc.phase()).toBe('overworld');
    });

    it('challenges on talking and pays reward, flag and badge', () => {
      const s = sam();
      const svc = game(at('home-town', s.x, s.y - 1));
      svc.interact();
      expect(svc.phase()).toBe('battle');
      expect(svc.battleSetup()).toMatchObject({ trainerName: 'Bug Catcher Sam' });
      const money = svc.money();
      svc.finishTrainer(240, 'beat-bugcatcher', 'Hive Badge');
      expect(svc.money()).toBe(money + 240);
      expect(svc.hasFlag('beat-bugcatcher')).toBe(true);
      expect(svc.badges()).toEqual(['Hive Badge']);
      svc.awardBadge('Hive Badge');
      expect(svc.badges()).toEqual(['Hive Badge']);
      expect(stored().money).toBe(money + 240);
    });

    it('offers a rematch at half reward without the epilogue', () => {
      const s = sam();
      const svc = game({ ...at('home-town', s.x, s.y - 1), flags: { starter: true, 'beat-bugcatcher': true } });
      svc.interact();
      expect(svc.dialogue()!.speaker).toBe('Bug Catcher Sam');
      svc.advance();
      expect(svc.dialogue()!.choices).toEqual(['Bring it on', 'Not now']);
      svc.advance();
      expect(svc.dialogue()!.choices).toBeDefined();
      svc.choose(0);
      expect(svc.phase()).toBe('battle');
      expect(svc.dialogue()).toBeNull();
      expect(svc.battleSetup()).toMatchObject({ reward: 120, winFlag: 'beat-bugcatcher', badge: undefined, ending: undefined, portrait: 'frog' });
    });

    it('can turn a rematch down', () => {
      const s = sam();
      const svc = game({ ...at('home-town', s.x, s.y - 1), flags: { starter: true, 'beat-bugcatcher': true } });
      svc.interact();
      svc.advance();
      svc.choose(1);
      expect(svc.dialogue()!.text).toContain("when you're ready");
      svc.advance();
      expect(svc.phase()).toBe('overworld');
    });

    it('ignores a trainer without a team', () => {
      const svc = game();
      svc.startTrainer({ name: 'x', team: [], reward: 1, intro: 'i', defeat: 'd', flag: 'f' } as TrainerDef);
      expect(svc.phase()).toBe('overworld');
    });
  });

  describe('interactions', () => {
    it('heals at the nurse and respawns outside that door', () => {
      const svc = game({ ...at('center', 4, 3, 'up'), party: [mon({ currentHp: 0, status: 'burn' })], doorReturn: { map: 'home-town', x: 3, y: 9, facing: 'down' } });
      svc.interact();
      expect(svc.party()[0]).toMatchObject({ currentHp: 40, status: 'none' });
      expect(svc.game()!.respawn).toEqual({ map: 'home-town', x: 3, y: 9 });
      expect(svc.toast()).toBe('Your Pokémon are bursting with energy!');
    });

    it('reads a sign and runs an NPC script once through a flag', () => {
      const svc = game(at('home-town', 6, 3));
      svc.interact();
      expect(svc.toast()).toBe('VERDANT TOWN — where every journey begins.');
      svc.game.set({ ...svc.game()!, ...at('home-town', 10, 7, 'up') });
      svc.interact();
      expect(svc.dialogue()!.portrait).toBe('oldman');
      for (let i = 0; i < 6 && svc.dialogue(); i++) svc.advance();
      expect(svc.itemCount('old-rod')).toBe(1);
      expect(svc.hasFlag('got-rod')).toBe(true);
      expect(svc.phase()).toBe('overworld');
    });

    it('forages a bush once a day', () => {
      const svc = game({ ...at('home-town', 2, 9), bag: {} });
      const dirty = svc.mapDirty();
      expect(svc.canForageAt(2, 9)).toBe(true);
      svc.interact();
      // the usual find, and two camp berries
      expect(Object.values(svc.bag()).sort()).toEqual([1, 2]);
      expect(svc.game()!.forage).toEqual({ day: forageDay(), taken: ['home-town:2,9'] });
      expect(svc.mapDirty()).toBe(dirty + 1);
      expect(svc.canForageAt(2, 9)).toBe(false);
      svc.interact();
      expect(svc.toast()).toBe('The bush is picked bare — try again tomorrow.');
    });

    it('fishes: needs the rod, then hooks a wild after the cast', () => {
      dice(0);
      vi.useFakeTimers();
      const svc = game(at('home-town', 7, 4));
      svc.interact();
      expect(svc.toast()).toBe('The water is calm. A fishing rod might change that…');
      svc.addItem('old-rod');
      svc.interact();
      expect(svc.hasFlag('cast-rod')).toBe(true);
      vi.advanceTimersByTime(900);
      expect(svc.hasFlag('hooked')).toBe(true);
      expect(svc.battleSetup()).toMatchObject({ foeSpecies: 'magikarp', foeLevel: 3, fishing: true, shiny: true });
    });

    it('gets no bite on a bad roll, and none after leaving the water', () => {
      dice(0.99);
      vi.useFakeTimers();
      const svc = game({ ...at('home-town', 7, 4), bag: { 'old-rod': 1 } });
      svc.interact();
      vi.advanceTimersByTime(900);
      expect(svc.toast()).toBe('Not even a nibble.');
      svc.interact();
      svc.openMenu();
      vi.advanceTimersByTime(900);
      expect(svc.phase()).toBe('menu');
    });

    it('forgets a cast when a trainer steps in before the bite', () => {
      vi.useFakeTimers();
      dice(0);
      const svc = game({ ...at('home-town', 7, 4), bag: { 'old-rod': 1 } });
      const npc = getMap('home-town')!.npcs.find((n) => n.trainer?.team.length)!;
      svc.interact();
      TestBed.inject(EncounterService).spotted({ npcId: npc.id, trainer: npc.trainer!, portrait: npc.sprite });
      vi.advanceTimersByTime(900);
      expect(svc.hasFlag('hooked')).toBe(false);
      expect(svc.battleSetup()?.fishing).toBeFalsy();
    });

    it('forgets a cast when the adventure is left before the bite', () => {
      vi.useFakeTimers();
      dice(0);
      const svc = game({ ...at('home-town', 7, 4), bag: { 'old-rod': 1 } });
      svc.interact();
      svc.exitToTitle();
      svc.continue(1);
      vi.advanceTimersByTime(2000);
      expect(svc.battleSetup()).toBeNull();
      expect(svc.phase()).toBe('overworld');
    });
  });

  describe('camp, garden, boards and outbreak', () => {
    it('pitches a camp on a route only, and closes it again', () => {
      const town = game(at('home-town', 8, 9));
      town.openCamp();
      expect(town.phase()).toBe('overworld');
      const svc = game(at('route-1', 5, 5));
      svc.openMenu();
      svc.openCamp();
      expect(svc.phase()).toBe('panel');
      expect(svc.panel()).toEqual({ kind: 'camp' });
      svc.closeMenu();
      expect(svc.phase()).toBe('overworld');
      expect(svc.panel()).toBeNull();
    });

    it('forgets an open panel when the adventure is left', () => {
      const svc = game(at('route-1', 5, 5));
      svc.openCamp();
      svc.exitToTitle();
      expect(svc.panel()).toBeNull();
      svc.continue(1);
      expect(svc.phase()).toBe('overworld');
    });

    it('cooks in one write', () => {
      const svc = game({ ...at('route-1', 5, 5), bag: { 'cheri-berry': 2 } });
      expect(svc.cook('skewer')!.dish.name).toBe('Spicy Skewer');
      expect(stored()).toMatchObject({ bag: {}, camp: { meal: 'skewer', fed: forageDay() }, party: [{ happiness: 78 }] });
    });

    it('opens the garden from a plot and redraws when something is planted or picked', () => {
      const svc = game({ ...at('home-town', 5, 9), bag: { 'cheri-berry': 1 } });
      svc.interact();
      expect(svc.panel()).toEqual({ kind: 'garden' });
      const dirty = svc.mapDirty();
      expect(svc.plantBerry(0, 'cheri-berry')).toBe(true);
      expect(svc.mapDirty()).toBe(dirty + 1);
      expect(svc.harvestPlot(0)).toBeNull();
      svc.game.set({ ...svc.game()!, garden: [{ berry: 'cheri-berry', readyAt: 0 }, null, null, null] });
      expect(svc.harvestPlot(0)).toMatchObject({ qty: 3 });
      expect(svc.mapDirty()).toBe(dirty + 2);
    });

    it('opens the notice board that is faced', () => {
      const svc = game(at('home-town', 10, 4, 'left'));
      svc.interact();
      expect(svc.panel()).toEqual({ kind: 'board', town: 'home-town' });
      expect(Object.keys(stored().board!.towns)).toEqual(['home-town']);
    });

    it('announces an outbreak on arrival and lets it swarm the tall grass', () => {
      dice(0);
      const outbreak = { day: forageDay(), map: 'route-1', species: 'eevee' };
      const svc = game({ ...at('route-1', 2, 8), outbreak });
      svc.commitStep('up');
      expect(svc.battleSetup()).toMatchObject({ foeSpecies: 'eevee', foeCatchRate: 45 });
    });
  });

  describe('outbreak news and Oak calls', () => {
    const due = () =>
      game({
        ...at('home-town', 8, 11),
        outbreak: { day: forageDay(), map: 'route-1', species: 'eevee' },
        flags: { starter: true, 'first-battle': true },
      });

    it('holds the news back until the call on the same arrival has ended, and says it once', () => {
      dice(0.99);
      const svc = due();
      svc.commitStep('down');
      TestBed.tick();
      expect(svc.phase()).toBe('dialogue');
      expect(svc.toast()).toBeNull();
      for (let i = 0; i < 20 && svc.dialogue(); i++) svc.advance();
      TestBed.tick();
      expect(svc.toast()).toContain('mass outbreak');
      TestBed.inject(RpgStore).toast.set(null);
      svc.phase.set('menu');
      TestBed.tick();
      svc.phase.set('overworld');
      TestBed.tick();
      expect(svc.toast()).toBeNull();
    });

    it('drops the news when the dialogue ends on another map', () => {
      dice(0.99);
      const svc = due();
      svc.commitStep('down');
      svc.game.set({ ...svc.game()!, map: 'home-town' });
      for (let i = 0; i < 20 && svc.dialogue(); i++) svc.advance();
      TestBed.tick();
      expect(svc.toast()).toBeNull();
    });
  });

  describe('wipe and respawn', () => {
    it('whites out to the last Center, healed', () => {
      const svc = game({ ...at('route-1', 5, 5), respawn: { map: 'home-town', x: 3, y: 9 }, party: [mon({ currentHp: 0 })] });
      svc.startEncounter({ kind: 'wild', foeSpecies: 'pidgey', foeLevel: 3, foeCatchRate: 255 });
      svc.whiteout();
      expect(svc.game()).toMatchObject({ map: 'home-town', x: 3, y: 9, facing: 'down' });
      expect(svc.party()[0]!.currentHp).toBe(40);
      expect(svc.game()!.battle).toBeUndefined();
      expect(svc.battleSetup()).toBeNull();
      expect(svc.phase()).toBe('overworld');
    });

    it('settles a fainted team on load', () => {
      game({ party: [mon({ currentHp: 0 })] }).persist();
      const svc = TestBed.inject(RpgService);
      svc.continue(1);
      expect(svc.party()[0]!.currentHp).toBe(40);
    });

    it('returns to a saved battle', () => {
      const svc = game();
      svc.startEncounter({ kind: 'wild', foeSpecies: 'pidgey', foeLevel: 3, foeCatchRate: 255 });
      svc.suspendBattle();
      expect(svc.phase()).toBe('title');
      svc.continue(1);
      expect(svc.phase()).toBe('battle');
      expect(svc.battleSetup()!.foeSpecies).toBe('pidgey');
      svc.endBattle();
      expect(stored().battle).toBeUndefined();
    });

    it('buries the fainted and allows one catch per route in a Nuzlocke', () => {
      const dead = mon({ uid: 'dead', currentHp: 0 });
      const alive = mon({ uid: 'alive' });
      const svc = game({ ...at('route-1', 5, 5), nuzlocke: { usedEncounters: [], fallen: [] }, party: [dead, alive] });
      svc.startEncounter({ kind: 'wild', foeSpecies: 'pidgey', foeLevel: 3, foeCatchRate: 255 });
      expect(svc.nuzCatchAllowed()).toBe(true);
      const r = svc.applyPartyWithBurial([dead, alive]);
      expect(r.survivors.map((m) => m.uid)).toEqual(['alive']);
      expect(svc.fallenCount()).toBe(1);
      expect(stored().battle).toBeUndefined();
      svc.startEncounter({ kind: 'wild', foeSpecies: 'pidgey', foeLevel: 3, foeCatchRate: 255 });
      expect(svc.nuzCatchAllowed()).toBe(false);
    });

    it('erases a Nuzlocke save whose last partner fell, even after a reload', () => {
      const svc = game({ nuzlocke: { usedEncounters: [], fallen: [] } });
      svc.applyPartyWithBurial([mon({ currentHp: 0 })]);
      expect(svc.hasFlag('run-over')).toBe(true);
      svc.continue(1);
      expect(svc.phase()).toBe('title');
      expect(svc.game()).toBeNull();
      expect(localStorage.getItem('pv:rpg:save')).toBeNull();
      expect(svc.hasSave()).toBe(false);
    });
  });

  describe('items and box', () => {
    it('heals, revives and cures from the field menu, only when it has an effect', () => {
      const svc = game({ party: [mon({ currentHp: 10 }), mon({ currentHp: 0 })], bag: { potion: 2, revive: 1, awakening: 1, 'poke-ball': 1 } });
      expect(svc.useFieldItem('potion', 0)).toBe('Charmander recovered HP!');
      expect(svc.party()[0]!.currentHp).toBe(30);
      expect(svc.useFieldItem('potion', 1)).toBe('Charmander has fainted — use a Revive.');
      expect(svc.useFieldItem('revive', 0)).toBe('It would have no effect.');
      expect(svc.useFieldItem('revive', 1)).toBe('Charmander was revived!');
      expect(svc.party()[1]!.currentHp).toBe(20);
      expect(svc.useFieldItem('revive', 1)).toBe('You have none of those.');
      expect(svc.useFieldItem('awakening', 0)).toBe('It would have no effect.');
      expect(svc.useFieldItem('poke-ball', 0)).toBe('You cannot use that here.');
      expect(svc.useFieldItem('potion', 5)).toBe('No Pokémon there.');
      expect(svc.bag()).toEqual({ potion: 1, awakening: 1, 'poke-ball': 1 });
      expect(stored().bag.potion).toBe(1);
    });

    it('sprays a Repel once', () => {
      const svc = game({ bag: { repel: 2 } });
      expect(svc.useFieldItem('repel', 0)).toBe('Wild Pokémon will keep away for 100 steps.');
      expect(svc.useFieldItem('repel', 0)).toBe('A Repel is already working.');
      expect(svc.game()!.repelSteps).toBe(100);
      expect(svc.itemCount('repel')).toBe(1);
    });

    it('gives, swaps and takes held items', () => {
      const svc = game({ bag: { leftovers: 1, 'lum-berry': 1 } });
      expect(svc.useFieldItem('leftovers', 0)).toBe('Charmander is now holding the Leftovers.');
      expect(svc.useFieldItem('lum-berry', 0)).toBe('Charmander now holds the Lum Berry — the Leftovers went back in the Bag.');
      expect(svc.bag()).toEqual({ leftovers: 1 });
      svc.takeHeld(0);
      expect(svc.party()[0]!.heldItem).toBeUndefined();
      expect(svc.bag()).toEqual({ leftovers: 1, 'lum-berry': 1 });
      expect(svc.toast()).toBe('Took the Lum Berry from Charmander.');
    });

    it('buys and consumes', () => {
      const svc = game({ money: 500, bag: {} });
      expect(svc.spend(600)).toBe(false);
      expect(svc.spend(500)).toBe(true);
      expect(svc.money()).toBe(0);
      svc.addItem('potion', 2);
      expect(svc.consumeItem('potion')).toBe(true);
      expect(svc.consumeItem('potion')).toBe(true);
      expect(svc.consumeItem('potion')).toBe(false);
      expect(svc.bag()).toEqual({});
    });

    it('moves partners between team and box, keeping one', () => {
      const svc = game({ party: [mon({ uid: 'a' }), mon({ uid: 'b' })] });
      svc.setLead(1);
      expect(svc.party().map((m) => m.uid)).toEqual(['b', 'a']);
      svc.deposit(1);
      expect(svc.box().map((m) => m.uid)).toEqual(['a']);
      svc.deposit(0);
      expect(svc.toast()).toBe('You need at least one Pokémon with you.');
      svc.rename('a', 'Flame');
      expect(svc.box()[0]!.nickname).toBe('Flame');
      svc.withdraw(0);
      expect(svc.party()).toHaveLength(2);
      svc.game.set({ ...svc.game()!, party: Array.from({ length: 6 }, () => mon()), box: [mon()] });
      svc.withdraw(0);
      expect(svc.toast()).toBe('Your team is full (6).');
    });

    it('sends the seventh catch to the box and records it', () => {
      const svc = game({ party: Array.from({ length: 5 }, () => mon()) });
      expect(svc.addCaught(makePartyMon('pidgey', 16, 3, 10))).toBe('party');
      expect(svc.addCaught(makePartyMon('pidgey', 16, 3, 10))).toBe('box');
      expect(svc.game()!.caught).toEqual([16]);
      expect(svc.game()!.seen).toEqual([16]);
      expect(readJournal(appStore).days).toMatchObject([{ c: 2 }]);
      svc.markSeen(19);
      expect(svc.game()!.seen).toEqual([16, 19]);
    });

    it('grows and breaks the catch combo', () => {
      const svc = game();
      svc.bumpCatchCombo('pidgey');
      expect(svc.comboHud()).toBeNull();
      svc.bumpCatchCombo('pidgey');
      svc.bumpCatchCombo('pidgey');
      expect(svc.comboHud()).toBe('3× pidgey');
      expect(svc.toast()).toBe('🔗 Catch combo 3×! Shiny odds rising…');
      svc.breakCatchCombo();
      expect(svc.game()!.combo).toBeUndefined();
      expect(svc.toast()).toBe('The Pidgey combo broke…');
    });
  });

  describe('evolution', () => {
    it('plays the queue and keeps the HP ratio', async () => {
      const m = mon({ currentHp: 20 });
      const svc = game({ party: [m] });
      svc.startEvolutions([{ uid: m.uid, from: 'charmander', fromId: 4, to: 'charmeleon', toId: 5, level: 16 }]);
      expect(svc.phase()).toBe('evolve');
      buildBattler.mockResolvedValueOnce({ id: 5, name: 'charmeleon', stats: { hp: 60 } });
      await svc.applyEvolution(m.uid, 'charmeleon', 5);
      expect(svc.party()[0]).toMatchObject({ species: 'charmeleon', dexId: 5, maxHp: 60, currentHp: 30 });
      expect(svc.game()!.caught).toContain(5);
      expect(readSpecies(appStore)).toEqual({ 5: [EVOLVED, 0, 0] });
      svc.finishEvolutions();
      expect(svc.evolutions()).toEqual([]);
      expect(svc.phase()).toBe('overworld');
    });

    it('evolves without a network with the old HP, and finds no evolution offline', async () => {
      const m = mon();
      const svc = game({ party: [m] });
      buildBattler.mockRejectedValueOnce(new Error('offline'));
      await svc.applyEvolution(m.uid, 'charmeleon', 5);
      expect(svc.party()[0]).toMatchObject({ species: 'charmeleon', maxHp: 40 });
      expect(await svc.evolutionFor('charmander', 16)).toBeNull();
    });
  });

  describe('script nodes', () => {
    it('pauses on lines and choices and translates them', () => {
      const svc = game();
      svc.runScript([{ say: 'one', speaker: 'Mom' }, { choice: 'pick', options: [{ label: 'a', then: [{ say: 'chose a' }] }] }, { say: 'end' }]);
      expect(svc.phase()).toBe('dialogue');
      expect(svc.dialogue()).toEqual({ speaker: 'Mom', text: 'one', portrait: 'girl' });
      svc.advance();
      expect(svc.dialogue()).toEqual({ text: 'pick', choices: ['a'] });
      svc.choose(0);
      expect(svc.dialogue()!.text).toBe('chose a');
      svc.advance();
      expect(svc.dialogue()!.text).toBe('end');
      svc.advance();
      expect(svc.dialogue()).toBeNull();
      expect(svc.phase()).toBe('overworld');
    });

    it('runs items, flags, badges, conditions and healing', () => {
      const svc = game({ ...at('home-town', 5, 9), bag: {}, party: [mon({ currentHp: 1 })] });
      run(svc, [
        { giveItem: 'potion' },
        { giveItem: 'revive', qty: 3 },
        { setFlag: 'x' },
        { ifFlag: 'x', then: [{ badge: 'Hive Badge' }], else: [{ giveItem: 'repel' }] },
        { ifFlag: 'y', then: [{ giveItem: 'repel' }] },
        { ifFlag: 'y', then: [], else: [{ heal: true }] },
        { rematch: true },
        { giveStarter: true },
        { startTrainer: true },
      ]);
      expect(svc.bag()).toEqual({ potion: 1, revive: 3 });
      expect(svc.badges()).toEqual(['Hive Badge']);
      expect(svc.party()[0]!.currentHp).toBe(40);
      expect(svc.game()!.respawn).toEqual({ map: 'home-town', x: 5, y: 9 });
      expect(svc.phase()).toBe('overworld');
    });

    it('ends the script when it opens the shop or the starter choice', () => {
      const svc = game();
      run(svc, [{ openShop: true }, { giveItem: 'revive' }]);
      expect(svc.phase()).toBe('shop');
      expect(svc.itemCount('revive')).toBe(0);
      svc.closeMenu();
      run(svc, [{ starter: true }, { giveItem: 'revive' }]);
      expect(svc.phase()).toBe('starter');
      expect(svc.itemCount('revive')).toBe(0);
    });

    it('runs the new-game intro into the starter choice and grants one', async () => {
      const svc = TestBed.inject(RpgService);
      svc.newGame('Red', 1, true);
      for (let i = 0; i < 10 && svc.dialogue(); i++) svc.advance();
      expect(svc.phase()).toBe('starter');
      await svc.chooseStarter('charmander');
      expect(svc.party()[0]).toMatchObject({ species: 'charmander', level: 5, maxHp: 40 });
      expect(svc.hasFlag('starter')).toBe(true);
      expect(svc.dialogue()!.text).toContain('excellent choice');
    });
  });

  describe('slots and menus', () => {
    it('keeps the three slots apart', () => {
      const svc = game();
      svc.newGame('Blue', 2);
      svc.exitToTitle();
      expect(svc.slots().map((s) => (s.empty ? null : s.name))).toEqual(['Red', 'Blue', null]);
      svc.deleteSlot(1);
      expect(svc.slots()[0]!.empty).toBe(true);
      expect(svc.hasSave()).toBe(true);
    });

    it('opens the menu only from the overworld', () => {
      const svc = game();
      svc.phase.set('battle');
      svc.openMenu();
      expect(svc.phase()).toBe('battle');
      svc.closeMenu();
      expect(svc.phase()).toBe('battle');
    });
  });
});
