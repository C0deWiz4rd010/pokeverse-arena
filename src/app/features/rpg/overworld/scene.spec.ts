import { MAPS } from '../../../game/rpg/maps';
import { THEMES, buildingFor, themeFor } from '../../../game/rpg/regions';
import { TILE_PX } from './atlas';
import { findBuildings } from './buildings';
import { buildScene, treeSpots } from './scene';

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
});
