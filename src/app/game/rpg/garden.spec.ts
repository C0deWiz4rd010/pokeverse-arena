import { describe, expect, it } from 'vitest';
import { GROW_MS, clampGarden, harvest, plant, plotViews, plotsOf, water } from './garden';
import { ITEMS } from './items-catalog';
import type { RpgSave } from './rpg-types';
import { defaultSave } from './save';

const save = (): RpgSave => ({ ...defaultSave('Red', false, 1), bag: { 'cheri-berry': 2 } });
const NOW = 1_800_000_000_000;
const NEED = GROW_MS['cheri-berry'];

describe('berry garden', () => {
  it('plants a berry, which ripens after its time', () => {
    const planted = plant(save(), 1, 'cheri-berry', NOW)!;
    expect(planted.bag['cheri-berry']).toBe(1);
    expect(plotViews(planted, NOW)).toEqual(['empty', 'growing', 'empty', 'empty']);
    expect(harvest(planted, 1, NOW + NEED - 1)).toBeNull();
    const r = harvest(planted, 1, NOW + NEED)!;
    expect(r.qty).toBe(3);
    expect(r.save.bag['cheri-berry']).toBe(4);
    expect(plotViews(r.save, NOW + NEED)).toEqual(['empty', 'empty', 'empty', 'empty']);
  });

  it('refuses a taken plot and a berry that is not held', () => {
    const planted = plant(save(), 0, 'cheri-berry', NOW)!;
    expect(plant(planted, 0, 'cheri-berry', NOW)).toBeNull();
    expect(plant(planted, 4, 'cheri-berry', NOW)).toBeNull();
    expect(plant(planted, 2, 'leppa-berry', NOW)).toBeNull();
  });

  it('is watered once: sooner, and one berry more', () => {
    const watered = water(plant(save(), 0, 'cheri-berry', NOW)!, 0, NOW)!;
    expect(plotsOf(watered)[0]!.readyAt).toBe(NOW + NEED * 0.75);
    expect(water(watered, 0, NOW)).toBeNull();
    expect(harvest(watered, 0, NOW + NEED)!.qty).toBe(4);
  });

  it('never waits longer than the growing time after the clock went back', () => {
    const planted = plant(save(), 0, 'cheri-berry', NOW)!;
    expect(clampGarden(planted, NOW)).toBe(planted);
    expect(plotsOf(clampGarden(planted, NOW - 10 * NEED))[0]!.readyAt).toBe(NOW - 9 * NEED);
  });

  it('grows nothing that could be sold', () => {
    for (const id of Object.keys(GROW_MS)) expect(ITEMS[id as keyof typeof GROW_MS].price).toBe(0);
  });
});
