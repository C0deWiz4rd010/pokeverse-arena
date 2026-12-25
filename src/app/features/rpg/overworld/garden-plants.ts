/**
 * What grows in the garden, for both renderers. Apart from `scene.ts`, because the garden brings
 * the whole item catalogue along and Rift Hunter needs only the scene.
 */
import { GROW_MS } from '../../../game/rpg/garden';
import type { BerryId, MapDef, Plot } from '../../../game/rpg/rpg-types';

/** A garden plant as it is drawn: a seedling up to half time, then leaves, then fruit. */
export interface GardenPlant {
  readonly x: number;
  readonly y: number;
  readonly stage: 'sprout' | 'leafy' | 'ripe';
  readonly berry: BerryId;
}

/** The plots with something growing in them. */
export function gardenPlants(map: MapDef, plots: readonly (Plot | null)[], now: number): GardenPlant[] {
  return (map.plots ?? []).flatMap((p, i) => {
    const plot = plots[i];
    if (!plot) return [];
    const left = plot.readyAt - now;
    const stage = left <= 0 ? 'ripe' : left <= GROW_MS[plot.berry] / 2 ? 'leafy' : 'sprout';
    return [{ x: p.x, y: p.y, stage, berry: plot.berry }];
  });
}
