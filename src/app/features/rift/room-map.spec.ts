import { roomFrom } from '../../../testing/rift-replay';
import { THEMES } from '../../game/rpg/regions';
import { buildScene } from '../rpg/overworld/scene';
import { roomMap, zoneTheme } from './room-map';

const ROOM = ['#####', '#...#', '#.#.#', '#..@#', '#####'];

describe('roomMap', () => {
  it('plants trees on the edge of a meadow and puts rocks inside', () => {
    const map = roomMap(roomFrom(ROOM));
    expect([map.width, map.height, map.outdoor]).toEqual([5, 5, true]);
    expect(map.tiles[0]).toEqual(['tree', 'tree', 'tree', 'tree', 'tree']);
    expect(map.tiles[2]).toEqual(['tree', 'grass', 'rock', 'grass', 'tree']);
  });

  it('builds a cave from walls and floor', () => {
    const map = roomMap(roomFrom(ROOM, { zone: 1 }));
    expect(map.outdoor).toBe(false);
    expect(map.tiles[2]).toEqual(['wall', 'floor', 'wall', 'floor', 'wall']);
  });

  it.each([0, 1, 2] as const)('blocks exactly the solid tiles in zone %i', (zone) => {
    const room = roomFrom(ROOM, { zone });
    const blocked = roomMap(room)
      .tiles.flat()
      .map((kind) => (['tree', 'rock', 'wall'].includes(kind) ? 1 : 0));
    expect(blocked).toEqual([...room.solid]);
  });

  it.each([0, 1, 2] as const)('gives the scene builder all it needs for zone %i', (zone) => {
    const plan = buildScene(roomMap(roomFrom(ROOM, { zone })), undefined, zoneTheme(zone));
    expect(plan.ground.length).toBeGreaterThan(0);
    expect(plan.over.length + plan.decor.length).toBeGreaterThan(0);
  });

  it('strews only flat things over ground you can walk on, and leaves the Adventure as it is', () => {
    // Cells of the sheets: boulder, orange lumps, orange chunks; the large flat rocks of the cave.
    const boulders = ['15,0', '4,0', '1,0'];
    const crater = zoneTheme(2);
    const cave = zoneTheme(1);
    if (crater.kind !== 'outdoor' || cave.kind !== 'cave') throw new Error('other kinds');
    for (const cell of crater.scatter) expect(boulders).not.toContain(String(cell));
    for (const cell of cave.rubble) expect(['17,18', '18,18']).not.toContain(String(cell));
    const adventure = THEMES['starfall-crater']!;
    expect(adventure.kind === 'outdoor' && adventure.scatter.map(String)).toContain('15,0');
  });

  it('gives every zone a look of its own', () => {
    const looks = ([0, 1, 2] as const).map(zoneTheme);
    expect(new Set(looks).size).toBe(3);
    expect(looks[0]).toBe(THEMES['route-1']);
    expect(looks.map((theme) => theme.kind)).toEqual(['outdoor', 'cave', 'outdoor']);
  });
});
