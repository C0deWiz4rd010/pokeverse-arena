import { describe, expect, it, vi } from 'vitest';
import { SeededRng } from '../../core/utils/rng';
import { rollEncounter } from './encounters';
import { getMap } from './maps';
import { initNpcPositions } from './npc-walk';
import { makePartyMon } from './party';
import { defaultSave } from './save';
import { SHINY_ODDS, canStep, encounterZone, fishingZone, resolveStep, rollWild, trainerInSight, walkEffects } from './step';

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

  it('holds a warp until its flag is set, and stays put on the Depths stairs', () => {
    const mist = getMap('mistfall')!;
    const gated = { ...mist, warps: [{ x: 12, y: 7, to: 'route-1', toX: 1, toY: 1, requiresFlag: 'beat-champion', blocked: 'Closed.' }] };
    const from = at('mistfall', 11, 7);
    expect(resolveStep(from, gated, {}, 'right')).toEqual({ kind: 'gate', text: 'Closed.' });
    expect(resolveStep({ ...from, flags: { 'beat-champion': true } }, gated, {}, 'right')).toMatchObject({ kind: 'warp' });
    const stairs = { ...mist, warps: [{ x: 12, y: 7, to: '@deeper', toX: 0, toY: 0 }] };
    expect(resolveStep(from, stairs, {}, 'right')).toEqual({ kind: 'deeper' });
  });

  it('draws as before without an outbreak, and swaps the species with one', () => {
    const zone = { rate: 1, table: [{ species: 'pidgey', min: 3, max: 5, weight: 1, catchRate: 255 }] };
    const outbreak = { species: 'eevee', catchRate: 45 };
    const rolls = (withOutbreak: boolean) => {
      const rng = new SeededRng('outbreak');
      return Array.from({ length: 200 }, () => rollWild(zone, undefined, rng, 'day', withOutbreak ? outbreak : undefined)!);
    };
    const plain = new SeededRng('outbreak');
    expect(rolls(false)).toEqual(
      Array.from({ length: 200 }, () => {
        const r = rollEncounter(zone, plain, 'day')!;
        return { kind: 'wild', foeSpecies: r.species, foeLevel: r.level, foeCatchRate: r.catchRate, shiny: plain.chance(SHINY_ODDS) };
      }),
    );
    const swapped = rolls(true).filter((b) => b.foeSpecies === 'eevee');
    expect(swapped.length).toBeGreaterThan(90);
    expect(swapped.length).toBeLessThan(150);
    expect(swapped.every((b) => b.foeCatchRate === 45 && b.foeLevel >= 3 && b.foeLevel <= 5)).toBe(true);
  });

  it('triples the shiny odds of the outbreak species, up to twelve times', () => {
    const zone = { rate: 1, table: [{ species: 'eevee', min: 3, max: 3, weight: 1 }] };
    const outbreak = { species: 'eevee', catchRate: 45 };
    const odds = (count: number) => {
      const rng = new SeededRng('x');
      const chance = vi.spyOn(rng, 'chance');
      rollWild(zone, count ? { species: 'eevee', count } : undefined, rng, 'day', outbreak);
      return chance.mock.lastCall![0];
    };
    expect([odds(0), odds(5), odds(20)]).toEqual([SHINY_ODDS * 3, SHINY_ODDS * 6, SHINY_ODDS * 12]);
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
