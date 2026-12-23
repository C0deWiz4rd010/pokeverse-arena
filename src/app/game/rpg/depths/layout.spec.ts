import { TILE } from '../tiles';
import { depthsMapId } from './ids';
import { ROOM_TEMPLATES, depthsMap, floorPlan } from './layout';
import { wardenTrainer, wildTable } from './tables';

type Point = { x: number; y: number };
const sides = ({ x, y }: Point): Point[] => [{ x: x + 1, y }, { x: x - 1, y }, { x, y: y + 1 }, { x, y: y - 1 }];

/** Every tile that can be stood on from `from`; `through` says which may be crossed. */
function flood(from: Point, through: (p: Point) => boolean): Set<string> {
  const seen = new Set([`${from.x},${from.y}`]);
  const queue = [from];
  for (const at of queue) {
    for (const p of sides(at)) {
      const key = `${p.x},${p.y}`;
      if (seen.has(key) || !through(p)) continue;
      seen.add(key);
      queue.push(p);
    }
  }
  return seen;
}

/** What is wrong with a floor, or '' when everything can be reached. */
function fault(id: string): string {
  const plan = floorPlan(id)!;
  const { map, spawn, stairs } = plan;
  const warden = map.npcs[0];
  const free = (p: Point): boolean => {
    const tile = map.tiles[p.y]?.[p.x];
    // the stairs are walked onto, never through
    return !!tile && tile !== 'door' && TILE[tile].walkable && !(warden && warden.x === p.x && warden.y === p.y);
  };
  if (!free(spawn)) return 'spawn';
  const reached = flood(spawn, free);
  const beside = (p: Point): boolean => sides(p).some((n) => reached.has(`${n.x},${n.y}`));
  if (!beside(stairs)) return 'stairs';
  if (map.tiles[stairs.y]![stairs.x] !== 'door') return 'stairs tile';
  for (const s of map.signs) if (!beside(s) || map.tiles[s.y]![s.x] !== 'sign') return `sign ${s.text}`;
  return '';
}

describe('depths templates', () => {
  it('keeps the four edge middles joined without the feature pocket, mirrored ones too', () => {
    for (const template of ROOM_TEMPLATES) {
      for (const rows of [template, template.map((row) => [...row].reverse().join(''))]) {
        const reached = flood({ x: 2, y: 0 }, (p) => rows[p.y]?.[p.x] === '.');
        for (const middle of ['2,0', '0,2', '4,2', '2,4']) expect(reached.has(middle), rows.join('|')).toBe(true);
        rows.forEach((row, y) => {
          const x = row.indexOf('*');
          if (x >= 0) expect(sides({ x, y }).some((n) => reached.has(`${n.x},${n.y}`)), rows.join('|')).toBe(true);
        });
      }
    }
  });
});

describe('depths floors', () => {
  it('reaches the stairs, the exit and every feature on 1000 seeds', () => {
    const faults: string[] = [];
    for (let i = 0; i < 1000; i++) {
      const seed = (i * 2654435761) >>> 0;
      // every seed on a small floor, a wide one, a spring floor and an arena; all of 1-25 for some
      const floors = i < 40 ? Array.from({ length: 25 }, (_, f) => f + 1) : [1, 3, 4, 8, 5];
      for (const floor of floors) {
        const id = depthsMapId({ seed, floor });
        const wrong = fault(id);
        if (wrong) faults.push(`${id}: ${wrong}`);
      }
    }
    expect(faults).toEqual([]);
  }, 60_000);

  it('builds the same floor from the same id, and hands out the same object while recent', () => {
    const map = depthsMap('depths:abc:4')!;
    expect(depthsMap('depths:abc:4')).toBe(map);
    for (const floor of [1, 2, 3, 6]) depthsMap(`depths:abc:${floor}`);
    expect(depthsMap('depths:abc:4')).not.toBe(map);
    expect(depthsMap('depths:abc:4')).toEqual(map);
    expect(map).toMatchObject({ name: 'Crystal Depths', outdoor: false, items: [], width: 19, height: 13 });
    expect(depthsMap('depths:abc:2')).toMatchObject({ width: 13, height: 13 });
  });

  it('knows nothing of other ids', () => {
    for (const id of ['cave', 'depths:', 'depths:abc:0', 'depths:abc:1000', 'depths:ABC:1', 'depths:zzzzzzz:1']) {
      expect(depthsMap(id), id).toBeUndefined();
    }
  });

  it('puts veins everywhere and a spring on every third floor of five', () => {
    const texts = (floor: number): string[] => depthsMap(`depths:q:${floor}`)!.signs.map((s) => s.text).sort();
    expect(texts(1)).toEqual(['depths:exit', 'depths:vein', 'depths:vein']);
    expect(texts(3)).toEqual(['depths:exit', 'depths:spring', 'depths:vein']);
    expect(texts(8)).toEqual(['depths:exit', 'depths:spring', 'depths:vein', 'depths:vein']);
    expect(texts(10)).toEqual(['depths:exit', 'depths:spring']);
  });

  it('guards every fifth floor with a Warden and no wild Pokémon', () => {
    const map = depthsMap('depths:q:5')!;
    expect(map.encounter).toBeUndefined();
    expect(map.npcs).toMatchObject([{ x: 4, y: 2, kind: 'talk', trainer: { flag: 'depths-guard:5', reward: 0 } }]);
  });

  it('keeps the levels within the league', () => {
    expect(wildTable(1)[0]).toMatchObject({ min: 37, max: 39 });
    expect(wildTable(99)[0]).toMatchObject({ species: 'excadrill', min: 70, max: 72 });
    expect(wardenTrainer(5).team.map((m) => m.level)).toEqual([42, 43]);
    expect(wardenTrainer(100).team.at(-1)!.level).toBe(76);
  });
});
