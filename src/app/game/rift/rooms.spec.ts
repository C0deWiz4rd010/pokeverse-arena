import { fixtureHero } from '../../../testing/rift-replay';
import { SeededRng } from '../../core/utils/rng';
import { BOSSES } from './data/kits';
import { ARCHETYPES, speciesOf } from './foes';
import { RIFT_AWAY } from './rifts';
import { budgetOf, readTemplate, roomSpec, zoneOf } from './rooms';
import { BOSS_TEMPLATES, TEMPLATES, type Template } from './templates';
import type { ArchetypeId, RoomSpec } from './types';
import { createWorld, tileCentre } from './world';
import { isSwarmRoom } from './waves';

type Walls = ReturnType<typeof readTemplate>;

const FIGHTS = Object.entries(TEMPLATES).flatMap(([zone, list]) =>
  list.map((rows, n) => [`zone ${Number(zone) + 1}, room ${n + 1}`, rows] as const),
);
const ALL: readonly (readonly [string, Template])[] = [
  ...FIGHTS,
  ...Object.entries(BOSS_TEMPLATES),
];

const isFree = ({ w, h, solid }: Walls, x: number, y: number) =>
  x >= 0 && y >= 0 && x < w && y < h && solid[y * w + x] === 0;

/** All places for a block of two by two tiles, by the tile at its top left. */
function blocksOf(walls: Walls): Set<number> {
  const blocks = new Set<number>();
  for (let y = 0; y < walls.h; y++) {
    for (let x = 0; x < walls.w; x++) {
      const all = [isFree(walls, x, y), isFree(walls, x + 1, y)];
      all.push(isFree(walls, x, y + 1), isFree(walls, x + 1, y + 1));
      if (all.every(Boolean)) blocks.add(y * walls.w + x);
    }
  }
  return blocks;
}

/** How many blocks can be reached from the first one, moving tile by tile and never over `without`. */
function reached(blocks: ReadonlySet<number>, width: number, without: number): number {
  const first = [...blocks].find((block) => block !== without)!;
  const seen = new Set([first]);
  const open = [first];
  while (open.length > 0) {
    const at = open.pop()!;
    for (const next of [at - 1, at + 1, at - width, at + width]) {
      if (next === without || seen.has(next) || !blocks.has(next)) continue;
      seen.add(next);
      open.push(next);
    }
  }
  return seen.size;
}

const spec = (room: number, kind: RoomSpec['kind'] = 'fight', seed = 'rooms') =>
  roomSpec({ room, kind, risk: 0, warnPct: 100 }, seed);
const pointsOf = (room: RoomSpec) =>
  room.waves.map(({ foes }) =>
    foes.filter((foe) => !foe.elite).reduce((sum, foe) => sum + ARCHETYPES[foe.kind].points, 0),
  );
const SEEDS = Array.from({ length: 60 }, (_, n) => `seed ${n}`);

describe('the drawings', () => {
  it('are at least five per zone, all different, and one per boss', () => {
    for (const list of Object.values(TEMPLATES)) {
      expect(list.length).toBeGreaterThanOrEqual(5);
      expect(new Set(list.map((rows) => rows.join())).size).toBe(list.length);
    }
    expect(Object.keys(BOSS_TEMPLATES).sort()).toEqual(BOSSES.map((boss) => boss.slug).sort());
  });

  it.each(ALL)('%s is closed, has one start and enough rifts', (_name, rows) => {
    const walls = readTemplate(rows);
    expect(new Set(rows.map((row) => row.length)).size).toBe(1);
    expect(rows.join('')).toMatch(/^[#.@o]+$/);
    expect(rows.join('').split('@')).toHaveLength(2);
    for (let x = 0; x < walls.w; x++) {
      expect(isFree(walls, x, 0) || isFree(walls, x, walls.h - 1)).toBe(false);
    }
    for (let y = 0; y < walls.h; y++) {
      expect(isFree(walls, 0, y) || isFree(walls, walls.w - 1, y)).toBe(false);
    }
    // The largest rooms a phone can show in a few screens.
    expect(Math.max(walls.w, walls.h)).toBeLessThanOrEqual(21);
    expect(Math.min(walls.w, walls.h)).toBeGreaterThanOrEqual(15);
    expect(walls.holes.length).toBeGreaterThanOrEqual(4);
  });

  it.each(ALL)('%s has no narrow way, no pocket and no floor out of reach', (_name, rows) => {
    const walls = readTemplate(rows);
    const blocks = blocksOf(walls);
    const wide = new Set([...blocks].flatMap((at) => [at, at + 1, at + walls.w, at + walls.w + 1]));
    const floor = [...walls.solid.keys()].filter((tile) => walls.solid[tile] === 0);
    // Every tile is part of a way that is two tiles wide …
    expect(floor.filter((tile) => !wide.has(tile))).toEqual([]);
    // … all of them hang together …
    expect(reached(blocks, walls.w, -1)).toBe(blocks.size);
    // … and still do when any one place is blocked, so nothing is a dead end.
    const needed = [...blocks].filter(
      (block) => reached(blocks, walls.w, block) !== blocks.size - 1,
    );
    expect(needed).toEqual([]);
  });

  it.each(ALL)('%s has a safe start and always rifts away from you', (_name, rows) => {
    const walls = readTemplate(rows);
    const { spawn, holes, w, h, solid } = walls;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        expect(isFree(walls, spawn[0] + dx, spawn[1] + dy)).toBe(true);
      }
    }
    for (const [x, y] of holes) {
      expect(Math.hypot(x - spawn[0], y - spawn[1])).toBeGreaterThanOrEqual(4);
      // The largest foe fits.
      expect(isFree(walls, x, y)).toBe(true);
    }
    for (let tile = 0; tile < w * h; tile++) {
      if (solid[tile]) continue;
      const [x, y] = [tileCentre(tile % w), tileCentre(Math.floor(tile / w))];
      const away = holes.filter(
        // Half a diagonal more, so that it holds for the whole tile.
        (hole) => Math.hypot(tileCentre(hole[0]) - x, tileCentre(hole[1]) - y) > RIFT_AWAY + 725,
      );
      expect(away.length, `at ${tile % w}, ${Math.floor(tile / w)}`).toBeGreaterThanOrEqual(2);
    }
  });
});

describe('a room', () => {
  it('is in the zone of its number and spends its budget in three waves', () => {
    expect([0, 4, 5, 9, 10, 14].map(zoneOf)).toEqual([0, 0, 1, 1, 2, 2]);
    expect([0, 1, 14].map((room) => budgetOf(room, 'fight'))).toEqual([36, 39, 78]);
    expect([0, 7, 14].map((room) => budgetOf(room, 'elite'))).toEqual([21, 34, 46]);
    for (const seed of SEEDS) {
      for (let room = 0; room < 15; room++) {
        for (const kind of ['fight', 'elite'] as const) {
          const points = pointsOf(spec(room, kind, seed));
          expect(points).toHaveLength(3);
          expect(points.reduce((sum, some) => sum + some, 0)).toBe(budgetOf(room, kind));
          expect(Math.max(...points) - Math.min(...points)).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it('has only foes and rifts of its own', () => {
    const met = [new Set<ArchetypeId>(), new Set<ArchetypeId>(), new Set<ArchetypeId>()];
    for (const seed of SEEDS) {
      for (let room = 0; room < 15; room++) {
        const { zone, waves, holes } = spec(room, 'fight', seed);
        for (const foe of waves.flatMap((wave) => wave.foes)) {
          met[zone]!.add(foe.kind);
          expect(ARCHETYPES[foe.kind].zone).toBeLessThanOrEqual(zone);
          expect(speciesOf(zone, foe.kind)).toContain(foe.species);
          expect(foe.hole).toBeGreaterThanOrEqual(0);
          expect(foe.hole).toBeLessThan(holes.length);
          expect(foe.elite).toBeUndefined();
        }
      }
    }
    expect(met.map((kinds) => kinds.size)).toEqual([3, 5, 6]);
  });

  it('is full of swarmers now and then, from zone 2 on', () => {
    const share = [0, 1, 2].map((zone) => {
      const rooms = SEEDS.flatMap((seed) =>
        [0, 1, 2, 3].map((n) => spec(zone * 5 + n, 'fight', seed)),
      );
      return rooms.filter(isSwarmRoom).length / rooms.length;
    });
    expect(share[0]).toBe(0);
    for (const part of share.slice(1)) {
      expect(part).toBeGreaterThan(0.15);
      expect(part).toBeLessThan(0.35);
    }
  });

  it('for an elite has exactly one, first in the last wave', () => {
    const seen = new Set<string>();
    for (const seed of SEEDS) {
      for (const room of [0, 5, 10]) {
        const { waves, zone } = spec(room, 'elite', seed);
        const elites = waves.flatMap((wave) => wave.foes).filter((foe) => foe.elite);
        expect(elites).toEqual([waves[2]!.foes[0]]);
        seen.add(`${zone} ${elites[0]!.kind}`).add(elites[0]!.elite!);
      }
    }
    expect([...seen].sort()).toEqual([
      '0 runner',
      '1 guard',
      '1 runner',
      '2 guard',
      '2 runner',
      'shield',
      'split',
      'swift',
    ]);
  });

  it('for a boss has walls, a start and the boss of the zone, but no waves', () => {
    expect([4, 9, 14].map((room) => spec(room, 'boss').boss)).toEqual(
      BOSSES.map((boss) => boss.slug),
    );
    for (const room of [4, 9, 14]) {
      const one = spec(room, 'boss');
      expect(one.waves).toEqual([]);
      expect(() => createWorld(one, fixtureHero(), 'boss')).not.toThrow();
    }
  });

  it('passes on what it was asked for', () => {
    expect(roomSpec({ room: 6, kind: 'elite', risk: 3, warnPct: 125 }, 'x')).toMatchObject({
      room: 6,
      zone: 1,
      kind: 'elite',
      risk: 3,
      warnPct: 125,
    });
  });
});

describe('the luck of rooms', () => {
  it('is the same for the same seed and another one for others', () => {
    for (const kind of ['fight', 'elite', 'boss'] as const) {
      expect(spec(7, kind)).toEqual(spec(7, kind));
    }
    const all = new Set(SEEDS.map((seed) => JSON.stringify(spec(3, 'fight', seed).waves)));
    expect(all.size).toBe(SEEDS.length);
  });

  it('comes from streams of its own, whatever is drawn elsewhere and in whichever order', () => {
    const before = [0, 1, 2, 3].map((room) => spec(room));
    const fight = new SeededRng('rooms:fight:0');
    for (let n = 0; n < 100; n++) fight.next();
    // Risk and the choice of the player do not change who comes either.
    const later = [3, 2, 1, 0].map((room) =>
      roomSpec({ room, kind: 'fight', risk: 5, warnPct: 150 }, 'rooms'),
    );
    expect(later.reverse().map(({ waves, solid }) => [waves, solid])).toEqual(
      before.map(({ waves, solid }) => [waves, solid]),
    );
  });

  it('never shows the same walls twice in one zone, but turns them about', () => {
    const shapes = new Set<string>();
    /** The same for all four mirror images. */
    const nameOf = ({ w, h, solid }: RoomSpec) => {
      const rows = Array.from({ length: h }, (_, y) => [...solid.slice(y * w, y * w + w)].join(''));
      const flip = (some: string[]) => some.map((row) => [...row].reverse().join(''));
      return [rows, flip(rows), [...rows].reverse(), flip([...rows].reverse())]
        .map((some) => some.join('/'))
        .sort()[0]!;
    };
    for (const seed of SEEDS) {
      for (const zone of [0, 1, 2]) {
        const rooms = [0, 1, 2, 3, 4].map((n) => spec(zone * 5 + n, 'fight', seed));
        expect(new Set(rooms.map(nameOf)).size).toBe(5);
        rooms.forEach(({ solid }) => shapes.add(solid.join('')));
      }
    }
    expect(shapes.size).toBeGreaterThan(FIGHTS.length);
  });
});
