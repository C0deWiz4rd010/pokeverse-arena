import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PokeApiClient } from '../../../core/api/pokeapi.client';
import { SfxService } from '../../../core/audio/sfx.service';
import { floorPlan } from '../../../game/rpg/depths/layout';
import { chooseRelic } from '../../../game/rpg/depths/run';
import { makePartyMon } from '../../../game/rpg/party';
import type { RpgSave, ScriptNode } from '../../../game/rpg/rpg-types';
import { defaultSave } from '../../../game/rpg/save';
import { BattleService } from '../../battle/battle.service';
import { DepthsService } from './depths.service';
import { EncounterService } from './encounter.service';
import { RpgStore } from './rpg-store';
import { RpgService } from '../rpg.service';
import { WorldService } from './world.service';

describe('DepthsService', () => {
  let store: RpgStore;
  let depths: DepthsService;
  const start = vi.fn();
  const scripts: (readonly ScriptNode[])[] = [];
  const run = (nodes: readonly ScriptNode[]): void => void scripts.push(nodes);

  beforeEach(() => {
    localStorage.clear();
    scripts.length = 0;
    start.mockReset();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: SfxService, useValue: { play: vi.fn() } },
        { provide: EncounterService, useValue: { start } },
      ],
    });
    store = TestBed.inject(RpgStore);
    depths = TestBed.inject(DepthsService);
    store.game.set({
      ...defaultSave('Red'),
      map: 'cave',
      x: 5,
      y: 2,
      party: [makePartyMon('pikachu', 25, 40, 100)],
      flags: { 'beat-champion': true },
    });
    store.phase.set('overworld');
  });

  const game = (): RpgSave => store.game()!;
  const choices = (): string[] => {
    const node = scripts.at(-1)!.find((n) => 'choice' in n) as unknown as { options: { label: string }[] };
    return node.options.map((o) => o.label);
  };

  it('turns a challenger away', () => {
    store.game.set({ ...game(), flags: {} });
    depths.handle({ do: 'petra' }, run);
    expect(scripts.at(-1)).toHaveLength(1);
    depths.handle({ do: 'enter', floor: 1 }, run);
    expect(game().map).toBe('cave');
  });

  it('enters once, however often it is asked, and offers a relic after a line', () => {
    depths.handle({ do: 'enter', floor: 1 }, run);
    const first = game();
    expect(first.depths!.run!.floor).toBe(1);
    expect(store.toast()).toContain('Floor 1. Stairs to the');
    expect(scripts.at(-1)![0]).toHaveProperty('say');
    depths.handle({ do: 'enter', floor: 1 }, run);
    expect(game()).toBe(first);
    expect(scripts).toHaveLength(1);
  });

  it('takes the stairs only with the relic chosen and only while walking', () => {
    depths.handle({ do: 'enter', floor: 1 }, run);
    depths.deeper(run);
    expect(game().depths!.run!.floor).toBe(1);
    expect(choices()).toHaveLength(3);
    const id = game().depths!.run!.offer![0]!;
    depths.handle({ do: 'relic', id }, run);
    store.phase.set('dialogue');
    depths.deeper(run);
    expect(game().depths!.run!.floor).toBe(1);
    store.phase.set('overworld');
    depths.deeper(run);
    expect(game().depths!.run!.floor).toBe(2);
  });

  it('starts the Warden fight from the stairs and from talking', () => {
    depths.handle({ do: 'enter', floor: 1 }, run);
    const save = chooseRelic(game(), game().depths!.run!.offer![0]!);
    store.game.set({ ...save, map: 'depths:1:5', depths: { ...save.depths!, run: { ...save.depths!.run!, seed: 1, floor: 5 } } });
    depths.deeper(run);
    depths.handle({ do: 'warden' }, run);
    expect(start).toHaveBeenCalledTimes(2);
    expect(start.mock.calls[0]![0]).toMatchObject({ kind: 'trainer', winFlag: 'depths-guard:5', reward: 0, elite: { ai: 'elite', teraAce: 1 } });
    expect(game().depths!.run!.floor).toBe(5);
  });

  it('uses up a vein, redraws, and banks on leaving', () => {
    depths.handle({ do: 'enter', floor: 1 }, run);
    const vein = floorPlan(game().map)!.map.signs.find((s) => s.text === 'depths:vein')!;
    const dirty = TestBed.inject(WorldService).mapDirty();
    depths.touch('vein', vein.x, vein.y, run);
    const carried = game().depths!.run!.shards;
    expect(carried).toBeGreaterThan(0);
    expect(TestBed.inject(WorldService).mapDirty()).toBe(dirty + 1);
    depths.touch('vein', vein.x, vein.y, run);
    expect(store.toast()).toBe('The vein is dull now.');
    depths.touch('exit', 0, 0, run);
    expect(choices()).toEqual(['Keep going', 'Leave']);
    depths.handle({ do: 'leave' }, run);
    depths.handle({ do: 'leave' }, run);
    expect(game()).toMatchObject({ map: 'cave', depths: { shards: carried } });
  });
});

describe('Depths stairs through the facade', () => {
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

  it('goes down once on one step onto them', () => {
    const svc = TestBed.inject(RpgService);
    const depths = TestBed.inject(DepthsService);
    const run = (): void => undefined;
    svc.newGame('Red', 1);
    svc.dialogue.set(null);
    svc.phase.set('overworld');
    const game = (): RpgSave => svc.game()!;
    svc.game.set({ ...game(), map: 'cave', x: 5, y: 2, party: [makePartyMon('pikachu', 25, 40, 100)], flags: { 'beat-champion': true } });
    depths.handle({ do: 'enter', floor: 1 }, run);
    depths.handle({ do: 'relic', id: game().depths!.run!.offer![0]! }, run);
    const { map, stairs } = floorPlan(game().map)!;
    // the free neighbour of the stairs, and the key that walks from there onto them
    const [from, dir] = (
      [
        [{ x: stairs.x - 1, y: stairs.y }, 'right'],
        [{ x: stairs.x + 1, y: stairs.y }, 'left'],
        [{ x: stairs.x, y: stairs.y - 1 }, 'down'],
        [{ x: stairs.x, y: stairs.y + 1 }, 'up'],
      ] as const
    ).find(([p]) => map.tiles[p.y]![p.x] === 'floor')!;
    svc.game.set({ ...game(), ...from });
    expect(svc.commitStep(dir)).toMatchObject({ moved: false, warped: false, deeper: true });
    expect(game().depths!.run!.floor).toBe(2);
    expect({ x: game().x, y: game().y }).toEqual(floorPlan(game().map)!.spawn);
  });
});
