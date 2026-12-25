import { FAMILIES } from './boons';
import { LAST_ROOM, ROOMS, buildMap, doorCount, kindOf, placeOf } from './map';

const SEEDS = Array.from({ length: 1000 }, (_, i) => `map ${i}`);
const MAPS = SEEDS.map((seed) => ({ seed, map: buildMap(seed) }));

describe('the map of a run', () => {
  it('is valid for 1,000 seeds', () => {
    for (const { seed, map } of MAPS) {
      expect(new Set(map.families).size, seed).toBe(4);
      for (const family of map.families) expect(FAMILIES).toContain(family);
      expect(map.doors, seed).toHaveLength(15);
      map.doors.forEach((doors, room) => {
        const where = `${seed}, room ${room}`;
        expect(doors, where).toHaveLength(doorCount(room));
        expect(new Set(doors).size, where).toBe(doors.length);
        const kinds = [...doors].sort();
        if (room % 5 === 0) expect(kinds, where).toEqual(['fight']);
        else if (room % 5 === 4) expect(kinds, where).toEqual(['boss']);
        else if (room % 5 === 2) {
          for (const kind of kinds) expect(['shop', 'rest', 'riddle'], where).toContain(kind);
        } else expect(kinds, where).toEqual(['elite', 'fight']);
      });
    }
  });

  it('is the same for the same seed', () => {
    for (const { seed, map } of MAPS.slice(0, 50)) expect(buildMap(seed)).toEqual(map);
  });

  it('hides nothing by its place: every kind stands on both sides equally often', () => {
    for (const room of [1, 2, 3, 6, 7, 8, 11, 12, 13]) {
      const left = MAPS.map(({ map }) => map.doors[room]![0]!);
      const kinds = [...new Set(left)];
      expect(kinds).toHaveLength(placeOf(room) === 'special' ? 3 : 2);
      for (const kind of kinds) {
        const share = left.filter((one) => one === kind).length / left.length;
        expect(share, `${kind} in room ${room}`).toBeGreaterThan(0.8 / kinds.length);
      }
    }
  });

  it('brings every family sooner or later', () => {
    const met = new Set(MAPS.flatMap(({ map }) => map.families));
    expect(met.size).toBe(FAMILIES.length);
  });
});

describe('the kind of a room', () => {
  it('is the one behind the door that was taken', () => {
    const { map } = MAPS[0]!;
    expect(kindOf({ room: 0, path: [0] }, map)).toBe('fight');
    for (const i of [0, 1]) {
      expect(kindOf({ room: 1, path: [0, i] }, map)).toBe(map.doors[1]![i]);
      expect(kindOf({ room: 2, path: [0, 0, i] }, map)).toBe(map.doors[2]![i]);
    }
    const path = Array.from({ length: ROOMS }, () => 0);
    expect(kindOf({ room: LAST_ROOM, path }, map)).toBe('boss');
  });

  it('is never missing, however broken the path', () => {
    const { map } = MAPS[0]!;
    expect(kindOf({ room: 2, path: [] }, map)).toBe(map.doors[2]![0]);
    expect(kindOf({ room: 2, path: [0, 0, 9] }, map)).toBe(map.doors[2]![0]);
    expect(kindOf({ room: 99, path: [] }, map)).toBe('fight');
  });
});
