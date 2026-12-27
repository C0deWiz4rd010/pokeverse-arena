import { MAPS } from '../../../game/rpg/maps';
import { THEMES, buildingFor, themeFor } from '../../../game/rpg/regions';
import { TILE_PX } from './atlas';
import { findBuildings } from './buildings';
import { gardenPlants } from './garden-plants';
import { buildScene } from './map-scene';
import { treeSpots } from './scene';
import { GROW_MS } from '../../../game/rpg/garden';
import { depthsMap } from '../../../game/rpg/depths/layout';

const maps = Object.values(MAPS);

describe('overworld scene', () => {
  it('has a theme of its own for every map', () => {
    for (const map of maps) {
      expect(THEMES[map.id], map.id).toBeDefined();
      expect(themeFor(map.id).kind === 'outdoor', map.id).toBe(!!map.outdoor);
    }
  });

  it('builds every map the same way every time, on whole pixels', () => {
    for (const map of maps) {
      const plan = buildScene(map);
      expect(plan).toEqual(buildScene(map));
      for (const op of [...plan.ground, ...plan.decor, ...plan.over, ...plan.sway]) {
        expect([op.x, op.y, op.w, op.h].every(Number.isInteger), map.id).toBe(true);
      }
      expect(plan.ground.length, map.id).toBeGreaterThanOrEqual(map.width * map.height * 0.6);
    }
  });

  it('dresses a map that is no place of the Adventure in the look it is given', () => {
    const map = { ...MAPS['route-1']!, id: 'elsewhere', warps: [] };
    const looks = ['route-1', 'starfall-crater'].map((id) => buildScene(map, undefined, THEMES[id]));
    expect(looks[0]).not.toEqual(looks[1]);
    expect(looks[0]!.ground.length).toBeGreaterThan(0);
  });

  it('puts every building door on a warp', () => {
    for (const map of maps.filter((m) => m.outdoor)) {
      for (const b of findBuildings(map)) {
        const warp = map.warps.find((w) => w.x === b.doorX && w.y === b.doorY);
        expect(warp, `${map.id} ${b.doorX},${b.doorY}`).toBeDefined();
        expect(buildingFor(warp!.to)).toBeDefined();
      }
    }
  });

  it('tells the buildings of a town apart', () => {
    expect(['center', 'mart', 'gym', 'lab', 'player-home'].map(buildingFor)).toEqual(['center', 'mart', 'gym-hive', 'lab', 'home']);
  });

  it('shows grass over the feet only where there is tall grass', () => {
    expect(buildScene(MAPS['route-1']!).cover).toMatchObject({ h: TILE_PX / 2 });
    expect(buildScene(MAPS['center']!).cover).toBeNull();
  });

  it('plants wide trees over two tiles and a single one where only one fits', () => {
    // from the left edge of the forest: pairs packed away from the open side
    expect(treeSpots((x) => x < 3, 0, 6).map((t) => t.x)).toEqual([-1, 1]);
    expect(treeSpots((x) => x === 4, 0, 6)).toEqual([{ x: 3.5, lone: true }]);
  });

  it('draws Depths features and shows which are used up', () => {
    const map = depthsMap('depths:q:8')!;
    const spent = new Set(map.signs.map((s) => `${s.x},${s.y}`));
    const fresh = buildScene(map);
    const used = buildScene(map, spent);
    expect(used.lights.length).toBeLessThan(fresh.lights.length);
    expect(used.decor).not.toEqual(fresh.decor);
  });

  it('puts a signboard where the notice board is', () => {
    const base = MAPS['route-1']!;
    const map = { ...base, board: { x: 3, y: 3 } };
    expect(buildScene(map).lights.length).toBe(buildScene(base).lights.length + 1);
  });

  it('grows a plant from seedling to leaves to fruit', () => {
    const map = { ...MAPS['route-1']!, plots: [{ x: 5, y: 8 }, { x: 6, y: 8 }, { x: 5, y: 9 }, { x: 6, y: 9 }] };
    const grow = GROW_MS['oran-berry'];
    const plot = (left: number) => ({ berry: 'oran-berry' as const, readyAt: 1000 + left });
    const plants = gardenPlants(map, [null, plot(grow), plot(grow / 2), plot(0)], 1000);
    expect(plants.map((p) => [p.x, p.y, p.stage])).toEqual([
      [6, 8, 'sprout'],
      [5, 9, 'leafy'],
      [6, 9, 'ripe'],
    ]);
  });

  it('carries a sea at the edge of a map on beyond it', () => {
    const plan = buildScene(MAPS['glimmer-cove']!);
    expect(plan.water.some((w) => w.x > MAPS['glimmer-cove']!.width)).toBe(true);
    expect(plan.water.some((w) => w.y > MAPS['glimmer-cove']!.height)).toBe(true);
  });
});
