/**
 * What to draw for every place of the Adventure, houses included. Apart from `scene.ts`, because Rift
 * Hunter draws its rooms with that one and has no use for houses and furniture.
 */
import { buildingFor, themeFor, type Theme } from '../../../game/rpg/regions';
import type { MapDef } from '../../../game/rpg/rpg-types';
import { drawBuilding, findBuildings } from './buildings';
import { furnishRoom } from './interiors';
import type { ScenePlan } from './plan';
import { buildLandscape, type Houses } from './scene';

const HOUSES: Houses = {
  find: findBuildings,
  draw: (plan, house, to, theme) => drawBuilding(plan, house, buildingFor(to), !!theme.snowRoofs),
};

/** `theme` is the look for maps that are not places of the Adventure. */
export function buildScene(map: MapDef, spent?: ReadonlySet<string>, theme: Theme = themeFor(map.id)): ScenePlan {
  return theme.kind === 'interior' ? furnishRoom(map, theme) : buildLandscape(map, theme, spent, HOUSES);
}
