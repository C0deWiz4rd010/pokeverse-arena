import { emptyRoom, fixtureHero, roomFrom, walking } from '../../../testing/rift-replay';
import { aimAt } from './attack';
import { AREA_SHAPE, OWNER, SHOT_KIND, typeCode } from './codes';
import { HERO_RADIUS } from './collide';
import { EV, YOU } from './events';
import { TILE } from './fixed';
import { DODGE_COOLDOWN, DODGE_TICKS } from './hero';
import { encodeInput } from './input';
import type { HeroSpec, Mods, MoveShape, RiftMove, RoomSpec } from './types';
import {
  AREA,
  EVENT_SIZE,
  H,
  KIND,
  SHOT_CAP,
  addFoe,
  createWorld,
  stepWorld,
  type World,
} from './world';

const NEUTRAL = 9999;
const HP = 5000;
const press = (attacks: number, angle?: number, dodge = false): number =>
  encodeInput({ angle: angle ?? 0, moving: angle !== undefined, dodge, attacks });
const ONE = press(1);

const move = (over: Partial<RiftMove> = {}): RiftMove => ({
  ...fixtureHero().moves[0]!,
  type: 'bug',
  power: 60,
  cooldown: 30,
  windup: 4,
  ...over,
});
const shaped = (shape: MoveShape, over: Partial<RiftMove> = {}): RiftMove =>
  move({ shape, windup: 0, cooldown: 500, type: 'dark', ...over });

function world(moves: RiftMove[], over: { room?: RoomSpec; mods?: Partial<Mods> } = {}): World {
  const { mods } = fixtureHero();
  const hero: Partial<HeroSpec> = { moves, mods: { ...mods, ...over.mods }, types: [] };
  return createWorld(over.room ?? emptyRoom(21, 21), fixtureHero(hero), 'attack');
}
/** A foe this many tiles from you. */
function foeAt(w: World, dx: number, dy: number, kind = KIND.thrower): number {
  const { h } = w;
  return addFoe(w, kind, NEUTRAL, h[H.x]! + dx * TILE, h[H.y]! + dy * TILE, HP);
}
const events = (w: World, code: number) =>
  Array.from({ length: w.evN }, (_, n) => [...w.ev.subarray(n * EVENT_SIZE, (n + 1) * EVENT_SIZE)])
    .filter((event) => event[0] === code)
    .map((event) => event.slice(1, 3));
/** Foes that lost HP. */
const hurt = ({ foe }: World) =>
  [...foe.hp.keys()].filter((i) => foe.maxHp[i] !== 0 && foe.hp[i] !== foe.maxHp[i]);
const casts = (w: World, input: number, ticks: number) => {
  const at: [tick: number, slot: number][] = [];
  for (let t = 0; t < ticks; t++) {
    stepWorld(w, input);
    for (const [, slot] of events(w, EV.cast)) at.push([w.h[H.tick]!, slot!]);
  }
  return at;
};

describe('the timing of an attack', () => {
  it('winds up, goes off, rests and repeats while held', () => {
    const w = world([move()]);
    expect(casts(w, ONE, 110)).toEqual([
      [5, 0],
      [39, 0],
      [73, 0],
      [107, 0],
    ]);
  });

  it('goes off once for one press, also for a short one', () => {
    const w = world([move()]);
    stepWorld(w, ONE);
    expect(casts(w, 0, 100)).toEqual([[5, 0]]);
  });

  it('remembers a press for 8 ticks', () => {
    for (const [early, count] of [
      [8, 2],
      [9, 1],
    ] as const) {
      const w = world([move()]);
      stepWorld(w, ONE);
      const seen = casts(w, 0, 4 + 30 - early - 1);
      seen.push(...casts(w, ONE, 1), ...casts(w, 0, 40));
      expect(seen, `${early} ticks early`).toHaveLength(count);
    }
  });

  it('a new press goes before a held button, then the lower number', () => {
    const w = world([move(), move({ cooldown: 300 }), move({ cooldown: 300 })]);
    casts(w, ONE, 20);
    const seen = casts(w, press(0b101), 10);
    seen.push(...casts(w, press(0b111), 40));
    expect(seen.map(([, slot]) => slot)).toEqual([2, 1, 0]);
  });

  it('counts the cooldown bonus', () => {
    const w = world([move()], { mods: { cooldownPct: 90 } });
    const [first, second] = casts(w, ONE, 60);
    expect(second![0] - first![0]).toBe(27 + 4);
  });

  it('lets you walk while it winds up', () => {
    const w = world([move({ windup: 10 })]);
    const x = w.h[H.x]!;
    for (let t = 0; t < 5; t++) stepWorld(w, press(1, 0));
    expect(w.h[H.x]).toBe(x + 5 * 88);
  });

  it('is broken off by a dodge, which costs nothing', () => {
    const w = world([move({ windup: 10 })]);
    stepWorld(w, ONE);
    expect([w.h[H.castSlot], w.h[H.castT]]).toEqual([1, 10]);
    stepWorld(w, press(0, 0, true));
    expect([w.h[H.castSlot], w.h[H.castT], w.h[H.cd0]]).toEqual([0, 0, 0]);
    expect(events(w, EV.dodge)).toEqual([[YOU, 0]]);
    expect(casts(w, 0, 60)).toEqual([]);
  });

  it('does not start during a dodge, but right after it', () => {
    const w = world([move()]);
    stepWorld(w, press(1, 0, true));
    expect(casts(w, press(1, 0), 40)[0]).toEqual([1 + DODGE_TICKS + 4, 0]);
  });

  it('needs no fourth attack', () => {
    const w = world([move()]);
    expect(casts(w, press(0b1110), 30)).toEqual([]);
  });
});

describe('full pools', () => {
  it.each(['cone', 'lane', 'blast', 'ring', 'dash', 'patch'] as const)(
    'without a free area a %s does not start and costs nothing',
    (shape) => {
      const w = world([shaped(shape, { windup: 4 })]);
      w.area.shape.fill(AREA_SHAPE.circle);
      expect(casts(w, ONE, 20)).toEqual([]);
      expect([w.h[H.castSlot], w.h[H.cd0]]).toEqual([0, 0]);
      // The press is still waiting, or the button held: it goes on as soon as there is a place.
      w.area.shape[17] = 0;
      expect(casts(w, ONE, 5)).toHaveLength(1);
      expect(w.area.type[17]).toBe(typeCode('dark'));
    },
  );

  it('a fan needs three places for shots, a shot one', () => {
    for (const [shape, needs] of [
      ['fan', 3],
      ['shot', 1],
    ] as const) {
      const w = world([shaped(shape)]);
      w.shot.kind.fill(SHOT_KIND.lead);
      w.shot.kind.fill(0, SHOT_CAP - needs + 1);
      expect(casts(w, ONE, 5)).toEqual([]);
      w.shot.kind[3] = 0;
      expect(casts(w, ONE, 1)).toHaveLength(1);
    }
  });

  it('costs nothing either when the last place went during the wind-up', () => {
    const w = world([shaped('cone', { windup: 4 })]);
    casts(w, ONE, 3);
    w.area.shape.fill(AREA_SHAPE.circle);
    casts(w, 0, 3);
    expect([w.h[H.castSlot], w.h[H.cd0]]).toEqual([0, 0]);
  });
});

describe('aiming', () => {
  const RANGE = 6 * TILE;

  it('takes the nearest foe, the lower index on a tie', () => {
    const w = world([]);
    foeAt(w, 0, 4);
    foeAt(w, -3, 0);
    foeAt(w, 3, 0);
    expect(aimAt(w, RANGE, false)).toBe(1);
  });

  it('measures the range to the rim', () => {
    const w = world([]);
    foeAt(w, 3, 0);
    expect(aimAt(w, 3 * TILE - 320, false)).toBe(0);
    expect(aimAt(w, 3 * TILE - 321, false)).toBe(-1);
  });

  it('counts foes ahead at half the distance, only while you walk', () => {
    const w = world([]);
    foeAt(w, -2, 0);
    foeAt(w, 3.9, 0);
    w.h[H.heading] = 0;
    expect(aimAt(w, RANGE, false)).toBe(0);
    expect(aimAt(w, RANGE, true)).toBe(1);
    w.foe.x[1] = w.h[H.x]! + 4.1 * TILE;
    expect(aimAt(w, RANGE, true)).toBe(0);
  });

  it.each([
    [0, true],
    [32, true],
    [34, false],
    [-32, true],
    [-34, false],
  ])('a foe %i steps off your way is ahead: %s', (off, ahead) => {
    const w = world([]);
    foeAt(w, -2, 0);
    foeAt(w, 3, 0);
    w.h[H.heading] = off & 255;
    expect(aimAt(w, RANGE, true)).toBe(ahead ? 1 : 0);
  });

  it('turns you to the target only while you stand', () => {
    for (const [input, heading] of [
      [ONE, 64],
      [press(1, 0), 0],
    ] as const) {
      const w = world([shaped('cone')]);
      foeAt(w, 0, 2);
      stepWorld(w, input);
      expect(w.h[H.heading]).toBe(heading);
      expect(w.area.heading[0]).toBeGreaterThan(60);
    }
  });

  it.each([
    ['cone', 3100],
    ['ring', 3900],
  ] as const)('looks as far as a larger %s reaches', (shape, far) => {
    const w = world([shaped(shape)], { mods: { areaPct: 120 } });
    // Behind you, and out of reach without the bonus.
    const i = foeAt(w, -far / TILE, 0);
    stepWorld(w, ONE);
    expect([w.h[H.heading], hurt(w)]).toEqual([128, [i]]);
    const plain = world([shaped(shape)]);
    foeAt(plain, -far / TILE, 0);
    stepWorld(plain, ONE);
    expect([plain.h[H.heading], hurt(plain)]).toEqual([0, []]);
  });

  it.each(['shot', 'fan', 'blast', 'patch', 'lane'] as const)(
    'looks 6 tiles far with a %s, whatever the bonus for areas',
    (shape) => {
      const w = world([shaped(shape)], { mods: { areaPct: 120 } });
      foeAt(w, -6.5, 0);
      stepWorld(w, ONE);
      expect(w.h[H.heading]).toBe(0);
    },
  );

  it('strikes ahead without a target', () => {
    const w = world([shaped('lane')]);
    stepWorld(w, press(1, 192));
    expect(w.area.heading[0]).toBe(192);
  });
});

describe('the eight shapes', () => {
  /** The area that the only attack puts into the room, by column. */
  function areaOf(w: World, input = ONE): Record<string, number> {
    stepWorld(w, input);
    expect(w.area.shape.filter(Boolean)).toHaveLength(1);
    return Object.fromEntries(AREA.map((name) => [name, w.area[name][0]!]));
  }

  it('shot: straight on for 6 tiles, 171 units per tick', () => {
    const w = world([shaped('shot')]);
    const x = w.h[H.x]!;
    stepWorld(w, ONE);
    const { shot } = w;
    expect([shot.kind[0], shot.vx[0], shot.vy[0], shot.r[0]]).toEqual([
      SHOT_KIND.lead,
      171,
      0,
      160,
    ]);
    expect([shot.px[0], shot.x[0]]).toEqual([x, x + 171]);
    let far = 0;
    while (shot.kind[0] !== 0) {
      far = shot.x[0]! - x;
      stepWorld(w, 0);
    }
    expect(far + 171).toBeGreaterThanOrEqual(6 * TILE);
    expect(far).toBeLessThan(6 * TILE);
  });

  it('fan: three shots with 40 % each', () => {
    const w = world([shaped('fan')]);
    foeAt(w, 1.5, 0);
    stepWorld(w, ONE);
    const { shot } = w;
    expect([...shot.kind.subarray(0, 4)]).toEqual([
      SHOT_KIND.lead,
      SHOT_KIND.side,
      SHOT_KIND.side,
      0,
    ]);
    expect([...shot.power.subarray(0, 3)]).toEqual([400, 400, 400]);
    expect(shot.vy[0]).toBe(0);
    expect(shot.vy[1]).toBe(-shot.vy[2]!);
    let hits = 0;
    for (let t = 0; t < 20; t++) {
      hits += events(w, EV.hit).length + events(w, EV.crit).length;
      stepWorld(w, 0);
    }
    expect(hits).toBe(3);
  });

  it('cone: a quarter turn, 2.5 tiles, 115 %', () => {
    const w = world([shaped('cone')]);
    foeAt(w, 2, 0);
    foeAt(w, 0.5, 1.9);
    foeAt(w, -1.5, 0);
    foeAt(w, 0, -2);
    const area = areaOf(w, press(1, 0));
    expect(area).toMatchObject({ shape: AREA_SHAPE.cone, a: 2560, b: 32, power: 1150, every: 0 });
    expect(hurt(w)).toEqual([0]);
  });

  it('lane: 6 tiles long, 0.8 wide, and ends at a wall', () => {
    const w = world([shaped('lane')]);
    foeAt(w, 2, 0);
    foeAt(w, 5.9, 0.6);
    foeAt(w, 4, 1);
    foeAt(w, -1.5, 0.5, KIND.guard);
    const area = areaOf(w, press(1, 0));
    expect(area).toMatchObject({ shape: AREA_SHAPE.lane, a: 6144, b: 410, power: 1000 });
    expect(hurt(w)).toEqual([0, 1]);

    const room = roomFrom(['#########', '#..@.#..#', '#########']);
    const walled = world([shaped('lane')], { room });
    foeAt(walled, 3, 0);
    expect(areaOf(walled)['a']).toBe(1.5 * TILE);
    expect(hurt(walled)).toEqual([]);
    const ghost = world([shaped('lane', { type: 'ghost' })], { room });
    foeAt(ghost, 3, 0);
    expect(areaOf(ghost)['a']).toBe(6 * TILE);
    expect(hurt(ghost)).toEqual([0]);
  });

  it('blast: 1.5 tiles around the target', () => {
    const w = world([shaped('blast')]);
    const target = foeAt(w, 0, 4);
    foeAt(w, 1.2, 5);
    foeAt(w, 0, 7);
    const y = w.foe.y[target]!;
    const area = areaOf(w);
    expect(area).toMatchObject({ shape: AREA_SHAPE.circle, a: 1536, y, power: 1000 });
    expect(hurt(w)).toEqual([0, 1]);
  });

  it('ring: 3 tiles around you with a hole of half the size', () => {
    const w = world([shaped('ring')]);
    foeAt(w, 1, 0);
    foeAt(w, -2, 0);
    foeAt(w, 0, 3.2);
    foeAt(w, 0, -3.5);
    expect(areaOf(w)).toMatchObject({ shape: AREA_SHAPE.ring, a: 3072, b: 1536, power: 1150 });
    expect(hurt(w)).toEqual([1, 2]);
  });

  it('patch: 1.2 tiles, five times a quarter, one hit every 30 ticks', () => {
    const w = world([shaped('patch')]);
    const i = foeAt(w, 3, 0);
    const [x, y] = [w.foe.x[i]!, w.foe.y[i]!];
    const at: number[] = [];
    for (let t = 1; t <= 200; t++) {
      [w.foe.x[i], w.foe.y[i]] = [x, y];
      stepWorld(w, ONE);
      if (events(w, EV.hit).length + events(w, EV.crit).length) at.push(t);
      if (t === 1) expect([w.area.a[0], w.area.power[0]]).toEqual([1229, 250]);
      expect(w.area.shape[0]).toBe(t < 150 ? AREA_SHAPE.circle : 0);
    }
    expect(at).toEqual([1, 31, 61, 91, 121]);
  });

  it('thrown attacks land a little ahead without a target, but not behind a wall', () => {
    const w = world([shaped('blast')]);
    expect(areaOf(w, press(1, 64))['y']).toBe(w.h[H.py]! + 2.5 * TILE);
    const walled = world([shaped('blast')], { room: roomFrom(['#####', '#.@.#', '#####']) });
    const x = walled.h[H.x]!;
    expect(areaOf(walled)['x']).toBe(x + 1.5 * TILE);
  });

  it('grow with the bonus for areas', () => {
    const sizes = (shape: MoveShape) => {
      const w = world([shaped(shape)], { mods: { areaPct: 120 } });
      foeAt(w, 3, 0);
      stepWorld(w, ONE);
      return [w.area.a[0], w.area.b[0], w.shot.r[0]];
    };
    expect(sizes('cone')).toEqual([3072, 32, 0]);
    expect(sizes('ring')).toEqual([3686, 1536, 0]);
    expect(sizes('blast')).toEqual([1843, 0, 0]);
    expect(sizes('patch')).toEqual([1474, 0, 0]);
    expect(sizes('lane')).toEqual([6144, 492, 0]);
    expect(sizes('shot')).toEqual([0, 0, 192]);
  });

  it('belong to you and say which attack they are', () => {
    const w = world([move(), shaped('cone')]);
    expect(areaOf(w, press(2))).toMatchObject({ owner: OWNER.hero, source: 1, windup: 0 });
  });
});

describe('a dash', () => {
  const dash = (w: World, input = ONE) => {
    const [x, y] = [w.h[H.x]!, w.h[H.y]!];
    for (let t = 0; t < 15; t++) stepWorld(w, input);
    return [w.h[H.x]! - x, w.h[H.y]! - y];
  };

  it('carries you 2.5 tiles and nothing steers it', () => {
    const w = world([shaped('dash')]);
    stepWorld(w, ONE);
    expect(w.h[H.dashT]).toBe(10);
    const right = w.h[H.x]!;
    for (let t = 0; t < 9; t++) stepWorld(w, walking(64));
    expect([w.h[H.x], w.h[H.dashT]]).toEqual([right + 9 * 256, 1]);
    expect(w.h[H.y]).toBe(w.h[H.py]);
    stepWorld(w, walking(64));
    expect(w.h[H.y]).toBe(w.h[H.py]! + 88);
  });

  it('stops in front of the first foe, and only Flying passes', () => {
    const run = (type: RiftMove['type']) => {
      const w = world([shaped('dash', { type })]);
      foeAt(w, 1.5, 0);
      foeAt(w, 2.7, 0.3);
      return [dash(w)[0]!, hurt(w)] as const;
    };
    const [short, one] = run('fighting');
    // The rim of the foe is 1216 away, yours 300 ahead of you.
    expect(short).toBe(3 * 256);
    expect(one).toEqual([0]);
    const [far, both] = run('flying');
    expect(far).toBe(2560);
    expect(both).toEqual([0, 1]);
  });

  it('strikes on the spot when somebody is in the way', () => {
    const w = world([shaped('dash')]);
    foeAt(w, 0.6, 0);
    expect(dash(w)).toEqual([0, 0]);
    expect(hurt(w)).toEqual([0]);
  });

  /** Foe 0 is 1,200 units ahead, foe 1 at (dx, dy) in units. */
  const beside = (dx: number, dy: number) => {
    const w = world([shaped('dash', { type: 'fighting' })]);
    foeAt(w, 1200 / TILE, 0);
    foeAt(w, dx / TILE, dy / TILE);
    return [dash(w, press(1, 0))[0]!, hurt(w)] as const;
  };

  it.each([
    ['whom you would pass by', 10, 640],
    ['who touches you from the side', 60, 600],
    ['whom you brush in the first step', 320, 554],
    ['who touches you from behind', -430, 430],
  ])('is not stopped by somebody %s', (_, dx, dy) => {
    const [way, hit] = beside(dx, dy);
    // 580 units of room in front of foe 0 are two steps; then you walk on.
    expect(way).toBeGreaterThanOrEqual(2 * 256);
    expect(hit).toContain(0);
  });

  it.each([
    ['who touches you in front', 500, 350, 0],
    ['whom your body runs into later', 500, 600, 1],
  ])('is stopped by somebody %s', (_, dx, dy, steps) => {
    const w = world([shaped('dash', { type: 'fighting' })]);
    foeAt(w, dx / TILE, dy / TILE);
    // Without the first one there is room for two steps.
    foeAt(w, 1200 / TILE, 0);
    stepWorld(w, press(1, 0));
    expect(w.h[H.dashT]).toBe(steps);
    expect(hurt(w)).toEqual([0]);
  });

  it('ends at a wall', () => {
    const w = world([shaped('dash')], { room: roomFrom(['######', '#@...#', '######']) });
    expect(dash(w)).toEqual([2560, 0]);
    expect(dash(w, 0)).toEqual([0, 0]);
    expect(w.h[H.x]! + HERO_RADIUS).toBeLessThanOrEqual(5 * TILE);
  });

  it('is ended by a dodge, which goes its own way', () => {
    const w = world([shaped('dash')]);
    stepWorld(w, ONE);
    stepWorld(w, press(0, 64, true));
    const x = w.h[H.x]!;
    expect(w.h[H.dashT]).toBe(0);
    for (let t = 0; t < DODGE_COOLDOWN; t++) stepWorld(w, 0);
    expect(w.h[H.x]).toBe(x);
  });
});

it('all places are free again when everything is over', () => {
  const shapes = ['shot', 'fan', 'cone', 'lane', 'blast', 'ring', 'dash', 'patch'] as const;
  for (const shape of shapes) {
    const w = world([shaped(shape)]);
    casts(w, ONE, 1);
    casts(w, 0, 200);
    expect(w.area.shape.filter(Boolean)).toHaveLength(0);
    expect(w.shot.kind.filter(Boolean)).toHaveLength(0);
  }
});
