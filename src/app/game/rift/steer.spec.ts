import { emptyRoom, fixtureHero, roomFrom } from '../../../testing/rift-replay';
import { BOSS_TEMPLATES, TEMPLATES } from './templates';
import { TILE } from './fixed';
import { isClear, sees, seesYou } from './steer';
import type { ArchetypeId, RoomSpec } from './types';
import { FOE_CAP, H, KIND, addFoe, createWorld, stepWorld, tileCentre, type World } from './world';

const NEUTRAL = 9999;
/** The table keeps foes at a distance; whoever sees you from here has arrived. */
const ARRIVED = 2.25 * TILE;

const wall = (rows: readonly string[]) => roomFrom(rows);
const PILLARS = wall([
  '###############',
  '#.............#',
  '#.............#',
  '#.............#',
  '#......#......#',
  '#.............#',
  '#.............#',
  '#.....###.....#',
  '#.....###.....#',
  '#.............#',
  '#.............#',
  '#......@......#',
  '#.............#',
  '#.............#',
  '###############',
]);

function start(room: RoomSpec, spawn = room.spawn): World {
  return createWorld({ ...room, spawn }, fixtureHero(), 'steer');
}

function distance({ h, foe }: World, i: number): number {
  return Math.hypot(foe.x[i]! - h[H.x]!, foe.y[i]! - h[H.y]!);
}

function hasArrived(w: World, i: number): boolean {
  return distance(w, i) < ARRIVED && seesYou(w, i);
}

describe('looking ahead', () => {
  it('sees walls in the way of a body, not beside it', () => {
    const at = (tile: number) => tileCentre(tile);
    expect(isClear(PILLARS, at(7), at(2), 64, 2 * TILE, 320)).toBe(false);
    expect(isClear(PILLARS, at(7), at(2), 64, TILE, 320)).toBe(true);
    expect(isClear(PILLARS, at(7), at(2), 0, 2 * TILE, 320)).toBe(true);
    // Beside the pillar a small one passes and a large one does not.
    expect(isClear(PILLARS, at(6) + 100, at(3), 64, 2 * TILE, 320)).toBe(true);
    expect(isClear(PILLARS, at(6) + 100, at(3), 64, 2 * TILE, 900)).toBe(false);
    // Whoever leans on a wall can walk along it.
    expect(isClear(PILLARS, TILE + 320, at(5), 64, 2 * TILE, 320)).toBe(true);
  });

  it('sees you unless a wall is between', () => {
    const [x, y] = [tileCentre(7), tileCentre(11)];
    expect(sees(PILLARS, x, tileCentre(9), x, y, 128)).toBe(true);
    expect(sees(PILLARS, x, tileCentre(2), x, y, 128)).toBe(false);
    expect(sees(PILLARS, x, y, x, y, 128)).toBe(true);
    // The middle of the line is free, but a shot is wider.
    const beside = 9 * TILE + 60;
    expect(sees(PILLARS, beside, tileCentre(5), beside, y, 0)).toBe(true);
    expect(sees(PILLARS, beside, tileCentre(5), beside, y, 128)).toBe(false);
  });
});

describe('foes on their way to you', () => {
  it.each([
    ['swarmer', KIND.swarmer],
    ['guard', KIND.guard],
  ])('never stop in front of a pillar (%s)', (_name, kind) => {
    const w = start(PILLARS);
    // Dead centre behind both, where pushing straight on would never end.
    const i = addFoe(w, kind, NEUTRAL, tileCentre(7), tileCentre(1), 60);
    let still = 0;
    let longest = 0;
    for (let t = 0; t < 900 && !hasArrived(w, i); t++) {
      stepWorld(w, 0);
      still = w.foe.x[i] === w.foe.px[i] && w.foe.y[i] === w.foe.py[i] ? still + 1 : 0;
      longest = Math.max(longest, still);
    }
    expect(hasArrived(w, i)).toBe(true);
    expect(longest).toBeLessThan(8);
  });

  it('pass a pillar on both sides when several come', () => {
    const w = start(PILLARS);
    for (let n = 0; n < 6; n++) addFoe(w, KIND.swarmer, NEUTRAL, tileCentre(7), tileCentre(1), 60);
    const sides = new Set<number>();
    for (let t = 0; t < 300; t++) {
      stepWorld(w, 0);
      for (let i = 0; i < 6; i++) sides.add(Math.sign(w.foe.side[i]!));
    }
    expect([...sides].sort()).toEqual([-1, 0, 1]);
  });

  /**
   * You press yourself into the corner of a pillar and wait. A foe that gave way to a friend at
   * every thought turned round for ever here and never saw you.
   */
  it.each([
    [
      'a bend of the meadow',
      0,
      [11 * TILE + 723, 5 * TILE + 301],
      'runner 2 14, swarmer 14 14, guard 15 7, guard 14 2, swarmer 14 2, swarmer 14 2, ' +
        'swarmer 1 7, runner 1 7, swarmer 15 7, guard 1 7, runner 2 2',
    ],
    [
      'a bend of the cave',
      1,
      [5 * TILE + 301, 5 * TILE + 301],
      'swarmer 2 2, guard 17 8, guard 2 2, guard 9 14, swarmer 16 2, guard 16 14, runner 9 2, ' +
        'swarmer 1 8, runner 16 2, swarmer 2 2',
    ],
  ] as const)('do not turn round for ever when many meet in %s', (_name, zone, you, group) => {
    const w = start(roomFrom(TEMPLATES[zone][0]!));
    [w.h[H.x], w.h[H.y]] = you;
    const foes = group.split(', ').map((entry) => {
      const [kind, x, y] = entry.split(' ');
      const [atX, atY] = [tileCentre(Number(x)), tileCentre(Number(y))];
      return addFoe(w, KIND[kind as ArchetypeId], NEUTRAL, atX, atY, 60);
    });
    const hidden = foes.map(() => 0);
    let longest = 0;
    for (let t = 0; t < 1800; t++) {
      stepWorld(w, 0);
      foes.forEach((i) => (hidden[i] = seesYou(w, i) ? 0 : hidden[i]! + 1));
      longest = Math.max(longest, ...hidden);
    }
    expect(longest).toBeLessThan(600);
  });

  /**
   * The proof that "no path search" is enough: from every part of every room to every other one,
   * alone and in pairs that meet each other at a wall.
   */
  const rooms = [...Object.values(TEMPLATES).flat(), ...Object.values(BOSS_TEMPLATES)].map(
    (rows, n) => [n, roomFrom(rows)] as const,
  );
  it.each(rooms)(
    'reach you everywhere in template %i',
    (_n, room) => {
      const free = [...room.solid.keys()].filter((tile) => room.solid[tile] === 0);
      const place = (tile: number) => [tile % room.w, Math.floor(tile / room.w)] as const;
      const late: string[] = [];
      for (let to = 3; to < free.length; to += 31) {
        for (let from = to % 7; from < free.length; from += 17) {
          const w = start(room, place(free[to]!));
          const kind = (from + to) % 2 ? KIND.guard : KIND.swarmer;
          const pair = [free[from]!, free[(from + 23) % free.length]!].slice(0, 1 + (from % 2));
          for (const tile of pair) {
            const [x, y] = place(tile);
            addFoe(w, kind, NEUTRAL, tileCentre(x), tileCentre(y), 60);
          }
          const missing = new Set(pair.keys());
          for (let t = 0; t < 1200 && missing.size > 0; t++) {
            stepWorld(w, 0);
            for (const i of missing) if (hasArrived(w, i)) missing.delete(i);
          }
          for (const i of missing)
            late.push(`${place(pair[i]!).join()} to ${place(free[to]!).join()}`);
        }
      }
      expect(late).toEqual([]);
    },
    60_000,
  );
});

describe('foes that keep their distance', () => {
  it('step back when you are close, come closer when you are far, and stay in between', () => {
    const ends = [1, 3.5, 8].map((tiles) => {
      const w = start(emptyRoom(21, 21));
      const i = addFoe(w, KIND.shooter, NEUTRAL, w.h[H.x]! + tiles * TILE, w.h[H.y]!, 60);
      for (let t = 0; t < 400; t++) stepWorld(w, 0);
      return distance(w, i) / TILE;
    });
    expect(ends[0]).toBeGreaterThanOrEqual(3);
    expect(ends[0]).toBeLessThan(3.3);
    expect(ends[1]).toBe(3.5);
    expect(ends[2]).toBeLessThanOrEqual(4);
    expect(ends[2]).toBeGreaterThan(3.7);
  });

  it('come around a wall that hides you, even from the right distance', () => {
    const w = start(PILLARS);
    const i = addFoe(w, KIND.shooter, NEUTRAL, tileCentre(7), 7 * TILE - 330, 60);
    for (let t = 0; t < 400; t++) stepWorld(w, 0);
    expect(seesYou(w, i)).toBe(true);
  });

  it('stay in a corner and look at you', () => {
    const w = start(emptyRoom(15, 15), [3, 3]);
    const i = addFoe(w, KIND.shooter, NEUTRAL, tileCentre(1), tileCentre(1), 60);
    w.foe.x[i] = w.foe.y[i] = TILE + 320;
    [w.h[H.x], w.h[H.y]] = [3 * TILE, 3 * TILE];
    for (let t = 0; t < 8; t++) stepWorld(w, 0);
    expect(w.foe.heading[i]).toBe(32);
    expect(w.foe.state[i]).toBe(0);
  });
});

describe('a crowd', () => {
  it('keeps apart on the way instead of walking in one heap', () => {
    const w = start(emptyRoom(21, 21));
    for (let n = 0; n < 12; n++) {
      // Not on one line through you: there they queue, for nothing pushes them aside.
      const [x, y] = [tileCentre(3) + ((n * 7) % 5) * 20, tileCentre(3) + ((n * 3) % 4) * 20];
      addFoe(w, KIND.swarmer, NEUTRAL, x, y, 60);
    }
    for (let t = 0; t < 90; t++) stepWorld(w, 0);
    const gaps: number[] = [];
    for (let i = 0; i < 12; i++) {
      let least = Infinity;
      for (let j = 0; j < FOE_CAP; j++) {
        if (j === i || w.foe.kind[j] === 0) continue;
        least = Math.min(least, Math.hypot(w.foe.x[i]! - w.foe.x[j]!, w.foe.y[i]! - w.foe.y[j]!));
      }
      gaps.push(least);
    }
    // Two bodies that touch are 640 apart, and no more than that is what pushing alone would give.
    expect(gaps.reduce((sum, gap) => sum + gap, 0) / 12).toBeGreaterThan(1000);
  });
});
