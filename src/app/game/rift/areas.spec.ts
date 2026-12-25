import { emptyRoom, fixtureHero, roomFrom } from '../../../testing/rift-replay';
import { SeededRng } from '../../core/utils/rng';
import { BLOW_TICKS, WARNING_MIN, claimArea, startFoeArea, touches } from './areas';
import { AREA_SHAPE, OWNER, typeCode } from './codes';
import { EV, YOU } from './events';
import { TILE, TURN } from './fixed';
import { angleBetween, clearLength } from './geometry';
import type { HeroSpec, RoomSpec } from './types';
import { interrupt, isWindingUp } from './warnings';
import {
  AREA,
  AREA_CAP,
  EVENT_SIZE,
  H,
  KIND,
  addFoe,
  createWorld,
  stepWorld,
  type World,
} from './world';

const NEUTRAL = 9999;
const BUG = typeCode('bug');
const world = (hero: Partial<HeroSpec> = {}, room: Partial<RoomSpec> = {}): World =>
  createWorld({ ...emptyRoom(21, 21), ...room }, fixtureHero(hero), 'areas');

const codes = (w: World) => Array.from({ length: w.evN }, (_, n) => w.ev[n * EVENT_SIZE]);

/** Distance from a point to a line of length `a` along the x axis. */
const toLine = (x: number, y: number, a: number) => Math.hypot(x - Math.min(a, Math.max(0, x)), y);

/** The same question answered with real numbers: how far the point is from the shape. */
function distance(shape: number, x: number, y: number, a: number, b: number): number {
  const far = Math.hypot(x, y);
  if (shape === AREA_SHAPE.circle) return far - a;
  if (shape === AREA_SHAPE.ring) return Math.max(far - a, b - far);
  if (shape === AREA_SHAPE.lane)
    return Math.hypot(Math.max(0, -x, x - a), Math.max(0, Math.abs(y) - b));
  const half = (b / TURN) * 2 * Math.PI;
  if (Math.abs(Math.atan2(y, x)) <= half) return far - a;
  const edge = (side: number) =>
    toLine(x * Math.cos(side) + y * Math.sin(side), y * Math.cos(side) - x * Math.sin(side), a);
  return Math.min(edge(half), edge(-half));
}

describe('what an area covers', () => {
  it.each([
    ['circle', 1536, 0],
    ['ring', 3072, 1536],
    ['cone', 2560, 32],
    ['cone', 3000, 43],
    ['lane', 6144, 410],
    ['lane', 256, 512],
  ] as const)('%s %i, %i is hit exactly where it is drawn', (name, a, b) => {
    const shape = AREA_SHAPE[name];
    const w = world();
    const rng = new SeededRng(`${name} ${a}`);
    const i = claimArea(w, shape);
    let touched = 0;
    for (let n = 0; n < 6000; n++) {
      const heading = rng.int(0, 255);
      const turn = (heading / TURN) * 2 * Math.PI;
      const r = rng.pick([300, 320, 480, 900]);
      const reach = Math.round((a + r) * 1.1);
      const [x, y] = [rng.int(-reach, reach), rng.int(-reach, reach)];
      [w.area.x[i], w.area.y[i], w.area.heading[i]] = [9000, 9000, heading];
      [w.area.a[i], w.area.b[i]] = [a, b];
      const gap = distance(
        shape,
        x * Math.cos(turn) + y * Math.sin(turn),
        y * Math.cos(turn) - x * Math.sin(turn),
        a,
        b,
      );
      const hit = touches(w, i, 9000 + x, 9000 + y, r);
      if (hit) touched++;
      // Within a few units the coarse angles of the simulation decide.
      const blur = shape === AREA_SHAPE.cone ? 70 : 3;
      if (Math.abs(gap - r) > blur)
        expect(hit, `${x},${y} r ${r}, turned ${heading}`).toBe(gap < r);
    }
    expect(touched).toBeGreaterThan(300);
    expect(touched).toBeLessThan(5700);
  });

  it('takes a foe in the very middle', () => {
    const w = world();
    for (const shape of [AREA_SHAPE.circle, AREA_SHAPE.cone, AREA_SHAPE.lane]) {
      const i = claimArea(w, shape);
      [w.area.a[i], w.area.b[i], w.area.heading[i]] = [1000, 30, 128];
      expect(touches(w, i, 0, 0, 320)).toBe(true);
    }
  });
});

describe('helpers', () => {
  it('angleBetween goes the short way', () => {
    expect([angleBetween(10, 250), angleBetween(250, 10), angleBetween(0, 128)]).toEqual([
      16, -16, -128,
    ]);
  });

  it('clearLength ends at the wall, in quarter tiles, and Ghost ignores it', () => {
    const room = roomFrom(['##########', '#@..#....#', '##########']);
    const reach = (type: number, length = 6 * TILE) =>
      clearLength(room, 1.5 * TILE, 1.5 * TILE, 0, length, type);
    expect(reach(BUG)).toBe(2.5 * TILE);
    expect(reach(BUG, TILE)).toBe(TILE);
    expect(reach(typeCode('ghost'))).toBe(6 * TILE);
    for (let heading = 0; heading < 256; heading++) {
      const length = clearLength(room, 1.5 * TILE, 1.5 * TILE, heading, 6 * TILE, BUG);
      expect(length % (TILE / 4)).toBe(0);
    }
  });

  it('claimArea gives the lowest free place, clean', () => {
    const w = world();
    for (let n = 0; n < AREA_CAP; n++) expect(claimArea(w, 1)).toBe(n);
    expect(claimArea(w, 1)).toBe(-1);
    for (const name of AREA) w.area[name][7] = 5;
    w.area.shape[7] = 0;
    expect(claimArea(w, 3)).toBe(7);
    expect(AREA.map((name) => w.area[name][7])).toEqual([3, ...Array(AREA.length - 1).fill(0)]);
  });
});

describe('announced attacks of foes', () => {
  /** A foe far away with a circle on your spot. */
  function threat(w: World, over: { windup?: number; power?: number; off?: number } = {}): number {
    const { windup = 36, power = 60, off = 0 } = over;
    const foe = addFoe(w, KIND.shooter, NEUTRAL, 3000, 3000, 100);
    const [x, y] = [w.h[H.x]! + off, w.h[H.y]!];
    expect(startFoeArea(w, foe, AREA_SHAPE.circle, x, y, 0, 820, 0, windup, power, BUG)).toBe(0);
    return foe;
  }

  it('warn first and hit once, exactly when the warning ends', () => {
    const w = world();
    threat(w);
    const full = w.h[H.hp]!;
    for (let t = 1; t < 36; t++) {
      stepWorld(w, 0);
      expect([w.area.windup[0], w.h[H.hp]]).toEqual([36 - t, full]);
    }
    stepWorld(w, 0);
    expect(w.h[H.hp]).toBeLessThan(full);
    expect(w.h[H.taken]).toBe(full - w.h[H.hp]!);
    expect(codes(w).some((code) => code === EV.hit || code === EV.crit)).toBe(true);
    expect(w.ev[1]).toBe(YOU);
    const after = w.h[H.hp];
    for (let t = 1; t < BLOW_TICKS; t++) {
      stepWorld(w, 0);
      expect(w.area.shape[0]).toBe(AREA_SHAPE.circle);
    }
    stepWorld(w, 0);
    expect([w.area.shape[0], w.h[H.hp]]).toEqual([0, after]);
  });

  /**
   * `w` for a foe that decides something in the middle of its first tick, as the foe AI does: the
   * room is first asked for when everybody moves.
   */
  function deciding(w: World, decide: (w: World) => void): World {
    const { room } = w;
    let decided = false;
    return Object.defineProperty({ ...w }, 'room', {
      get(this: World) {
        if (!decided) {
          decided = true;
          decide(this);
        }
        return room;
      },
    });
  }

  it.each([
    [30, 60],
    [36, 60],
    [36, 0],
  ])('give you %i inputs also when they start within a tick (power %i)', (windup, power) => {
    const w = deciding(world(), (now) => threat(now, { windup, power }));
    stepWorld(w, 0);
    // The first picture shows the whole warning.
    expect([w.area.windup[0], w.area.windupMax[0]]).toEqual([windup, windup]);
    for (let t = 1; t < windup; t++) stepWorld(w, 0);
    expect([w.area.windup[0], w.h[H.taken]]).toEqual([1, 0]);
    stepWorld(w, 0);
    expect(w.area.windup[0]).toBe(0);
    expect(w.h[H.taken]! > 0).toBe(power > 0);
  });

  it('spare whoever left in time or comes too late', () => {
    const w = world();
    threat(w, { off: 820 + 300 });
    const full = w.h[H.hp]!;
    for (let t = 0; t < 36; t++) stepWorld(w, 0);
    expect(w.area.windup[0]).toBe(0);
    w.h[H.x] = w.area.x[0]!;
    for (let t = 0; t < 8; t++) stepWorld(w, 0);
    expect(w.h[H.hp]).toBe(full);
  });

  it.each([
    [100, 36, 36],
    [130, 36, 46],
    [160, 54, 86],
    [85, 32, WARNING_MIN],
    [100, 5, WARNING_MIN],
  ])('with %i %% a warning of %i takes %i ticks', (warnPct, windup, ticks) => {
    const w = world({}, { warnPct });
    threat(w, { windup });
    expect([w.area.windup[0], w.area.windupMax[0]]).toEqual([ticks, ticks]);
  });

  it('only show the aim without power', () => {
    const w = world();
    threat(w, { power: 0 });
    for (let t = 0; t < 45; t++) stepWorld(w, 0);
    expect([w.h[H.taken], w.area.shape[0]]).toEqual([0, 0]);
  });

  it('do not start without a free place', () => {
    const w = world();
    const foe = addFoe(w, KIND.shooter, NEUTRAL, 3000, 3000, 100);
    w.area.shape.fill(1);
    const before = w.m.slice();
    expect(startFoeArea(w, foe, 1, 0, 0, 0, 500, 0, 40, 50, BUG)).toBe(-1);
    expect(w.m).toEqual(before);
  });

  it('end at walls when they are lanes', () => {
    const w = createWorld(roomFrom(['#######', '#..#.@#', '#######']), fixtureHero(), 'wall');
    const foe = addFoe(w, KIND.runner, NEUTRAL, 1.5 * TILE, 1.5 * TILE, 100);
    startFoeArea(w, foe, AREA_SHAPE.lane, 1.5 * TILE, 1.5 * TILE, 0, 5 * TILE, 512, 30, 70, BUG);
    expect(w.area.a[0]).toBe(1.5 * TILE);
    for (let t = 0; t < 40; t++) stepWorld(w, 0);
    expect(w.h[H.taken]).toBe(0);
  });

  it('vanish with their foe, also when somebody else takes its place', () => {
    const w = world();
    const foe = threat(w);
    const other = addFoe(w, KIND.guard, NEUTRAL, 4000, 4000, 100);
    startFoeArea(w, other, AREA_SHAPE.circle, 0, 0, 0, 500, 0, 40, 50, BUG);
    w.foe.hp[foe] = 1;
    w.foe.burnT[foe] = 60;
    for (let t = 0; t < 31; t++) stepWorld(w, 0);
    expect(w.foe.kind[foe]).toBe(0);
    expect([...w.area.shape.subarray(0, 3)]).toEqual([0, AREA_SHAPE.circle, 0]);
  });

  it('know who winds up and can be broken off, but not those of bosses', () => {
    const w = world();
    const foe = threat(w);
    const boss = addFoe(w, KIND.snorlax, NEUTRAL, 9000, 4000, 100);
    startFoeArea(w, boss, AREA_SHAPE.ring, 0, 0, 0, 900, 500, 40, 50, BUG);
    expect([isWindingUp(w, foe), isWindingUp(w, boss), isWindingUp(w, 5)]).toEqual([
      true,
      true,
      false,
    ]);
    interrupt(w, foe);
    interrupt(w, boss);
    interrupt(w, foe);
    expect([isWindingUp(w, foe), isWindingUp(w, boss)]).toEqual([false, true]);
    expect(codes(w)).toEqual([EV.interrupt]);
  });
});

it('an entry without a type is only a picture', () => {
  // The demo page of D-2a draws into the pools; its entries must neither move nor hurt.
  const w = world();
  const i = claimArea(w, AREA_SHAPE.circle);
  Object.entries({ owner: OWNER.foe, a: 9000, windup: 2, power: 90 }).forEach(([name, value]) => {
    w.area[name as 'a'][i] = value;
  });
  [w.shot.kind[0], w.shot.owner[0], w.shot.vx[0], w.shot.r[0]] = [1, OWNER.foe, 50, 9000];
  for (let t = 0; t < 10; t++) stepWorld(w, 0);
  expect([w.area.windup[i], w.shot.x[0], w.h[H.taken]]).toEqual([2, 0, 0]);
});
