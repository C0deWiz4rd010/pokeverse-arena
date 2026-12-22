import { describe, expect, it } from 'vitest';
import { SeededRng } from '../../core/utils/rng';
import { getMap } from './maps';
import { initNpcPositions } from './npc-walk';
import { makePartyMon } from './party';
import { defaultSave } from './save';
import { canStep, encounterZone, fishingZone, resolveStep, rollWild, trainerInSight, walkEffects } from './step';

const town = getMap('home-town')!;
const route = getMap('route-1')!;
const at = (map: string, x: number, y: number) => ({ ...defaultSave(), map, x, y, party: [makePartyMon('pikachu', 25, 10, 20)] });

describe('rpg step', () => {
  it('tells walls, warps, pickups and plain steps apart', () => {
    const npcs = initNpcPositions(town);
    expect(canStep(town, npcs, 1, 9, 'left')).toBe(false);
    expect(resolveStep(at('home-town', 1, 9), town, npcs, 'left').kind).toBe('blocked');
    expect(resolveStep(at('home-town', 3, 9), town, npcs, 'up')).toMatchObject({ kind: 'warp', save: { map: 'center' } });
    expect(resolveStep(at('route-1', 8, 10), route, {}, 'up')).toMatchObject({ kind: 'pickup', item: 'potion', qty: 1 });
    expect(resolveStep(at('route-1', 2, 8), route, {}, 'up')).toMatchObject({ kind: 'walk', grass: true });
    const mist = getMap('mistfall')!;
    expect(resolveStep(at('mistfall', 11, 7), mist, {}, 'right')).toEqual({ kind: 'gate', badge: 'Tide Badge' });
  });

  it('counts Repel charges and the poison tick', () => {
    const s = { ...at('route-1', 5, 5), repelSteps: 1 };
    s.party[0]!.status = 'poison';
    const fx = walkEffects(s, 3);
    expect(fx).toMatchObject({ repelled: true, repelWoreOff: true, fieldSteps: 0, poisoned: 'Pikachu' });
    expect(fx.save.party[0]!.currentHp).toBe(19);
    expect(walkEffects(fx.save, 0)).toMatchObject({ repelled: false, fieldSteps: 1, poisoned: null });
  });

  it('rolls only where wilds live', () => {
    expect(encounterZone(route, at('route-1', 5, 5), false)).toBeNull();
    expect(encounterZone(route, at('route-1', 2, 7), true)).toBe(route.encounter);
    expect(encounterZone(getMap('cave')!, at('cave', 2, 1), false)).not.toBeNull();
    expect(encounterZone(route, { ...at('route-1', 2, 7), party: [] }, true)).toBeNull();
  });

  it('rolls the same battle from the same seed', () => {
    const zone = { ...route.encounter!, rate: 1 };
    const roll = () => rollWild(zone, undefined, new SeededRng('x'), 'day');
    expect(roll()).toEqual(roll());
    expect(roll()!.kind).toBe('wild');
    expect(rollWild({ ...zone, rate: 0 }, undefined, new SeededRng('x'))).toBeNull();
  });

  it('caps the fishing bite rate', () => {
    expect(fishingZone({ rate: 0.9, table: [] }, ['Tide Badge']).rate).toBe(0.95);
    expect(fishingZone({ rate: 0.5, table: [] }, []).rate).toBe(0.5);
  });

  it('lets only an unbeaten trainer see along its line', () => {
    const npcs = initNpcPositions(route);
    expect(trainerInSight(at('route-1', 5, 5), route, npcs)?.trainer.name).toBe('Lass Mia');
    expect(trainerInSight(at('route-1', 5, 6), route, npcs)).toBeNull();
    expect(trainerInSight({ ...at('route-1', 5, 5), flags: { 'beat-lass': true } }, route, npcs)).toBeNull();
  });
});
