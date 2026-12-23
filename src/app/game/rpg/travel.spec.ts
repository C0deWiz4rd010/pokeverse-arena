import { describe, expect, it } from 'vitest';
import { MAPS } from './maps';
import { npcAtRuntime } from './npc-walk';
import { defaultSave } from './save';
import { trainerInSight } from './step';
import { TILE } from './tiles';
import { tileAt } from './movement';
import {
  PLACES,
  ROADS,
  centerFlag,
  interiorsOf,
  isDiscovered,
  landingSpot,
  markCenter,
  markVisited,
  nightOnlySpecies,
  placeOf,
  placeSpecies,
  seedVisits,
  travelBlock,
  travelTo,
  visitedFlag,
} from './travel';
import type { RpgSave } from './rpg-types';

const save = (patch: Partial<RpgSave> = {}): RpgSave => ({ ...defaultSave('Red', false, 1), ...patch });
const towns = PLACES.filter((p) => p.kind === 'town');

describe('world places', () => {
  it('covers every map as a place or a building of one', () => {
    const covered = new Set(PLACES.flatMap((p) => [p.id, ...interiorsOf(p.id).map((m) => m.id)]));
    expect([...covered].sort()).toEqual(Object.keys(MAPS).sort());
    expect(PLACES).toHaveLength(14);
  });

  it('draws a road exactly where a warp connects two places', () => {
    const ids = new Set(PLACES.map((p) => p.id));
    const warps = new Set(
      PLACES.flatMap((p) => MAPS[p.id]!.warps.filter((w) => ids.has(w.to)).map((w) => [p.id, w.to].sort().join('|'))),
    );
    expect(ROADS.map((r) => [...r].sort().join('|')).sort()).toEqual([...warps].sort());
  });

  it('gives every place its own cell', () => {
    expect(new Set(PLACES.map((p) => `${p.col},${p.row}`)).size).toBe(PLACES.length);
  });

  it('knows the town a shared Center or Mart belongs to', () => {
    expect(placeOf({ map: 'center', doorReturn: { map: 'sunreach', x: 3, y: 4, facing: 'down' } })).toBe('sunreach');
    expect(placeOf({ map: 'lab' })).toBe('home-town');
    expect(placeOf({ map: 'gym2' })).toBe('stonehollow');
    expect(placeOf({ map: 'cave' })).toBe('cave');
  });
});

describe('fast travel', () => {
  it('lands on a free tile in front of each Center, out of every trainer’s sight', () => {
    for (const town of towns) {
      const spot = landingSpot(town.id)!;
      const map = MAPS[town.id]!;
      expect(TILE[tileAt(map, spot.x, spot.y)!].walkable, town.id).toBe(true);
      expect(npcAtRuntime(map, {}, spot.x, spot.y), town.id).toBeFalsy();
      expect(trainerInSight(save({ map: town.id, ...spot }), map, {}), town.id).toBeNull();
    }
  });

  it('needs a used Center, and is off inside caves, gyms and the Elite Hall', () => {
    const flags = { [visitedFlag('gym-town')]: true };
    expect(travelBlock(save(), 'gym-town')).toBe('unknown');
    expect(travelBlock(save({ flags }), 'gym-town')).toBe('unused');
    const used = { ...flags, [centerFlag('gym-town')]: true };
    expect(travelBlock(save({ flags: used }), 'gym-town')).toBeNull();
    expect(travelBlock(save({ flags: used }), 'gym-town', true)).toBe('approach');
    for (const map of ['cave', 'gym', 'elite-hall']) expect(travelBlock(save({ map, flags: used }), 'gym-town')).toBe('indoors');
    expect(travelBlock(save({ map: 'gym-town', flags: used }), 'gym-town')).toBe('here');
    expect(travelBlock(save({ flags: used }), 'route-1')).not.toBeNull();
    expect(travelTo(save({ flags }), 'gym-town')).toBeNull();
    expect(travelTo(save({ flags: used }), 'gym-town')).toMatchObject({ map: 'gym-town', x: 3, y: 5, facing: 'down' });
  });

  it('records visits and Center use', () => {
    const inCenter = save({ map: 'center', doorReturn: { map: 'gym-town', x: 3, y: 5, facing: 'down' } });
    expect(markCenter(inCenter).flags[centerFlag('gym-town')]).toBe(true);
    expect(markCenter(save()).flags).toEqual({});
    const marked = markVisited(inCenter);
    expect(isDiscovered(marked, 'gym-town')).toBe(true);
    expect(markVisited(marked)).toBe(marked);
  });
});

describe('visits of an older save', () => {
  it('gives a new adventure only its home', () => {
    const s = seedVisits(save());
    expect(PLACES.filter((p) => isDiscovered(s, p.id)).map((p) => p.id)).toEqual(['home-town']);
    expect(Object.keys(s.flags).some((f) => f.startsWith('center:'))).toBe(false);
  });

  it('opens the road up to the last badge, and nothing beyond its gate', () => {
    const s = seedVisits(save({ map: 'stonehollow', badges: ['Hive Badge', 'Boulder Badge'] }));
    expect(PLACES.filter((p) => isDiscovered(s, p.id)).map((p) => p.id)).toEqual([
      'home-town', 'route-1', 'gym-town', 'route-2', 'stonehollow',
    ]);
    expect(s.flags[centerFlag('stonehollow')]).toBe(true);
    expect(s.flags[centerFlag('sunreach')]).toBeUndefined();
  });

  it('reads progress from trainers beaten and where one stands', () => {
    expect(isDiscovered(seedVisits(save({ flags: { 'beat-ace-silas': true } })), 'mistfall')).toBe(true);
    expect(isDiscovered(seedVisits(save({ map: 'cave' })), 'cave')).toBe(true);
    expect(isDiscovered(seedVisits(save({ map: 'route-3' })), 'sunreach')).toBe(false);
  });

  it('derives only once', () => {
    const first = seedVisits(save());
    const later = seedVisits({ ...first, badges: ['Tide Badge'] });
    expect(isDiscovered(later, 'mistfall')).toBe(false);
  });
});

describe('wild species of a place', () => {
  it('tells caught from seen from unknown', () => {
    const list = placeSpecies(save({ seen: [16, 19], caught: [16] }), 'route-1');
    const state = (s: string) => list.find((e) => e.species === s)!.state;
    expect([state('pidgey'), state('rattata'), state('pikachu')]).toEqual(['caught', 'seen', 'unknown']);
    expect(list.find((e) => e.species === 'hoothoot')!.time).toBe('night');
  });

  it('names dawn and dusk instead of folding them into day and night', () => {
    const time = (place: string, species: string) =>
      placeSpecies(defaultSave(), place).find((s) => s.species === species)?.time;
    expect(time('route-2', 'doduo')).toBe('dawn');
    expect(time('route-2', 'zubat')).toBe('dusk');
    expect(time('route-3', 'gligar')).toBe('dusk-night');
    expect(time('route-4', 'natu')).toBe('day-dusk');
    expect(time('route-5', 'delibird')).toBe('dawn-day');
  });

  it('lists what only the night brings', () => {
    expect(nightOnlySpecies()).toEqual([
      'chinchou', 'gastly', 'hoothoot', 'houndour', 'jynx', 'lunatone', 'misdreavus', 'murkrow', 'spinarak',
    ]);
  });
});
