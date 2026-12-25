import { SeededRng } from '../../core/utils/rng';
import {
  crowd,
  emptyRoom,
  fixtureHero,
  fixtureRoom,
  playLog,
  randomLog,
  roomFrom,
} from '../../../testing/rift-replay';
import { FOE_RADIUS, HERO_RADIUS, PUSH_MAX, SUM_MAX } from './collide';
import { ARCHETYPES } from './foes';
import { DODGE_SPEED } from './hero';
import { ROOM_MAX, TILE, TRIG_ONE, TURN, headingOf, isqrt } from './fixed';
import { decodeInput, encodeInput } from './input';
import type { RoomSpec } from './types';
import {
  AREA,
  AREA_CAP,
  FOE,
  FOE_CAP,
  H,
  HEAD,
  KIND,
  SHOT,
  SHOT_CAP,
  WORLD_SIZE,
  addFoe,
  createWorld,
  hashWorld,
  outcome,
  stepWorld,
  worldOver,
  type World,
} from './world';

/** A walled room with random pillars and a free start. */
function randomRoom(rng: SeededRng): RoomSpec {
  const room = emptyRoom(rng.int(15, 21), rng.int(15, 21));
  const start = room.spawn[1] * room.w + room.spawn[0];
  for (let i = rng.int(10, 90); i > 0; i--) {
    const tile = rng.int(0, room.solid.length - 1);
    if (tile !== start) room.solid[tile] = 1;
  }
  return room;
}

/** Tiles you can walk to from the start without squeezing through between two corners. */
function reachable({ w, solid, spawn }: RoomSpec): Set<number> {
  const seen = new Set([spawn[1] * w + spawn[0]]);
  for (const tile of seen) {
    for (const next of [tile - 1, tile + 1, tile - w, tile + w]) if (!solid[next]) seen.add(next);
  }
  return seen;
}

describe('the layout', () => {
  it('has the size and the names of the contract', () => {
    expect([HEAD, FOE, SHOT, AREA].map((names) => names.length)).toEqual([56, 36, 16, 17]);
    for (const names of [HEAD, FOE, SHOT, AREA]) expect(new Set(names).size).toBe(names.length);
    expect(WORLD_SIZE).toBe(6376);
  });

  it('gives every column its own part of the state', () => {
    const w = createWorld(fixtureRoom(), fixtureHero(), 'layout');
    w.m.fill(0);
    const parts = [w.h, ...[w.foe, w.shot, w.area].flatMap((cols) => Object.values(cols))];
    expect([w.foe, w.shot, w.area].map((cols) => Object.keys(cols))).toEqual([FOE, SHOT, AREA]);
    expect([w.foe.kind.length, w.shot.kind.length, w.area.shape.length]).toEqual([
      FOE_CAP,
      SHOT_CAP,
      AREA_CAP,
    ]);
    for (const part of parts) for (let i = 0; i < part.length; i++) part[i] = part[i]! + 1;
    expect(w.m.every((v) => v === 1)).toBe(true);
  });
});

describe('a new world', () => {
  it('puts you into the middle of the start tile with your HP', () => {
    const hero = fixtureHero({ hp: 90, revived: true });
    const { h, rng } = createWorld(fixtureRoom(), hero, 'new');
    expect([h[H.x], h[H.y], h[H.px], h[H.py]]).toEqual([8704, 7680, 8704, 7680]);
    expect([h[H.hp], h[H.maxHp], h[H.revived], h[H.nextId]]).toEqual([90, 160, 1, 1]);
    expect(h[H.rngFight]! >>> 0).toBe(rng.snapshot);
  });

  it('counts the HP bonus and never starts above the maximum', () => {
    const { mods } = fixtureHero();
    const { h } = createWorld(
      fixtureRoom(),
      fixtureHero({ hp: 999, mods: { ...mods, hpPct: 112 } }),
      'hp',
    );
    expect([h[H.hp], h[H.maxHp]]).toEqual([179, 179]);
  });

  it('has luck of its own per run and room', () => {
    const luck = (seed: string, room: number) =>
      createWorld({ ...fixtureRoom(), room }, fixtureHero(), seed).h[H.rngFight];
    expect(new Set([luck('a', 1), luck('b', 1), luck('a', 2)]).size).toBe(3);
    expect(createWorld({ ...fixtureRoom(), room: 4 }, fixtureHero(), 'a').rng.snapshot).toBe(
      new SeededRng('a:fight:4').snapshot,
    );
  });

  it('refuses a room it cannot calculate with', () => {
    const start = (room: RoomSpec) => () => createWorld(room, fixtureHero(), 'bad');
    expect(start(emptyRoom(22, 15))).toThrow('22 x 15');
    expect(start({ ...fixtureRoom(), solid: new Uint8Array(3) })).toThrow('3 entries');
    expect(start(roomFrom(['###', '###', '###']))).toThrow('inside a wall');
  });

  it('says how it went', () => {
    const w = createWorld(fixtureRoom(), fixtureHero(), 'end');
    const all = [0, 1, 2].map((value) => {
      w.h[H.outcome] = value;
      return outcome(w);
    });
    expect(all).toEqual(['running', 'cleared', 'down']);
  });
});

describe('foes', () => {
  it('take the lowest free place, start clean and keep their own number', () => {
    const w = createWorld(fixtureRoom(), fixtureHero(), 'foes');
    for (let i = 0; i < FOE_CAP; i++) {
      expect(addFoe(w, KIND.runner, 5, 2000 + i, 3000, 60)).toBe(i);
    }
    expect(addFoe(w, KIND.runner, 5, 2000, 3000, 60)).toBe(-1);
    for (const name of FOE) w.foe[name][7] = 99;
    w.foe.kind[7] = 0;
    expect(addFoe(w, KIND.guard, 6, 4000, 5000, 320)).toBe(7);
    const row = Object.fromEntries(FOE.map((name) => [name, w.foe[name][7]!]));
    const filled = Object.fromEntries(Object.entries(row).filter(([, value]) => value !== 0));
    expect(filled).toEqual({
      kind: KIND.guard,
      species: 6,
      id: FOE_CAP + 1,
      x: 4000,
      y: 5000,
      px: 4000,
      py: 5000,
      hp: 320,
      maxHp: 320,
    });
    expect(w.foe.x[6]).toBe(2006);
    expect(w.foe.x[8]).toBe(2008);
  });

  it('walk up to you, stop there and leave you where you are', () => {
    const w = createWorld(emptyRoom(15, 15), fixtureHero(), 'chase');
    const [x, y] = [w.h[H.x]!, w.h[H.y]!];
    addFoe(w, KIND.swarmer, 1, x + 4000, y + 1000, 60);
    playLog(w, [[0, 200]]);
    const away = Math.hypot(w.foe.x[0]! - x, w.foe.y[0]! - y);
    // It thinks every fourth tick, so it can take three steps too many.
    expect(away).toBeLessThanOrEqual(ARCHETYPES.swarmer.far);
    expect(away).toBeGreaterThan(ARCHETYPES.swarmer.far - 4 * ARCHETYPES.swarmer.speed);
    expect([w.h[H.x], w.h[H.y]]).toEqual([x, y]);
    expect([w.foe.px[0], w.foe.py[0]]).toEqual([w.foe.x[0], w.foe.y[0]]);
  });
});

describe('a tick', () => {
  it('counts itself, keeps the state of the luck and starts with an empty event list', () => {
    const w = createWorld(fixtureRoom(), fixtureHero(), 'tick');
    w.rng.next();
    w.evN = 5;
    stepWorld(w, 0);
    expect(w.h[H.tick]).toBe(1);
    expect(w.h[H.rngFight]! >>> 0).toBe(w.rng.snapshot);
    expect(w.evN).toBe(0);
  });

  it('plays the same with the same input, and another run with another', () => {
    const play = (inputs: string) => {
      const w = createWorld(fixtureRoom(), fixtureHero(), 'same');
      crowd(w, 20);
      playLog(w, randomLog(inputs, 400));
      return hashWorld(w);
    };
    expect(play('one')).toBe(play('one'));
    expect(play('one')).not.toBe(play('two'));
    expect(play('one')).toMatch(/^[0-9a-f]{8}$/);
  });

  it('has a hash that sees every bit of every number', () => {
    const w = createWorld(fixtureRoom(), fixtureHero(), 'bits');
    const seen = new Set([hashWorld(w)]);
    for (let i = 0; i < 640; i++) {
      const at = (i * 997) % WORLD_SIZE;
      w.m[at] = w.m[at]! ^ (1 << (i % 32));
      seen.add(hashWorld(w));
    }
    expect(seen.size).toBe(641);
  });
});

describe('whatever you press', () => {
  it('you never end inside a wall, outside the room or behind a wall', () => {
    const rng = new SeededRng('walls');
    for (let round = 0; round < 40; round++) {
      const room = randomRoom(rng);
      const inside = reachable(room);
      const speed = rng.int(70, 140);
      const hero = fixtureHero({ stats: { ...fixtureHero().stats, speed } });
      const w = createWorld(room, hero, 'walls');
      crowd(w, round % 2 ? 0 : 20);
      const walls = [...room.solid.keys()].filter((tile) => room.solid[tile]);
      playLog(w, randomLog(`walls ${round}`, 900), ({ h }) => {
        const [x, y] = [h[H.x]!, h[H.y]!];
        const clear = walls.every((tile) => {
          const left = (tile % room.w) * 1024;
          const top = Math.floor(tile / room.w) * 1024;
          const dx = Math.max(left - x, 0, x - left - 1024);
          const dy = Math.max(top - y, 0, y - top - 1024);
          return dx * dx + dy * dy >= HERO_RADIUS * HERO_RADIUS;
        });
        // A step is shorter than the radius, so nothing can lie between two clear places. The set
        // of tiles checks it once more: whoever got through a wall would be in one of the others.
        const step = Math.hypot(x - h[H.px]!, y - h[H.py]!);
        const tile = (y >> 10) * room.w + (x >> 10);
        if (!clear || step > DODGE_SPEED || !inside.has(tile)) {
          expect.fail(`round ${round}, tick ${h[H.tick]}: ${x},${y}, step ${step}, ${clear}`);
        }
      });
    }
  });

  it('mirrored input gives the mirrored run', () => {
    const rng = new SeededRng('mirror');
    const flipX = (angle: number) => (128 - angle) & 255;
    const flipY = (angle: number) => -angle & 255;
    for (let round = 0; round < 30; round++) {
      const room = randomRoom(rng);
      const { w: width, h: height } = room;
      const alongX = round % 2 === 0;
      const flip = alongX ? flipX : flipY;
      const place = (tile: number) => {
        const [column, row] = [tile % width, Math.floor(tile / width)];
        return alongX ? row * width + (width - 1 - column) : (height - 1 - row) * width + column;
      };
      const other: RoomSpec = {
        ...room,
        solid: room.solid.map((_, tile) => room.solid[place(tile)]!),
        spawn: alongX
          ? [width - 1 - room.spawn[0], room.spawn[1]]
          : [room.spawn[0], height - 1 - room.spawn[1]],
      };
      const mirrorX = (x: number) => (alongX ? width * 1024 - x : x);
      const mirrorY = (y: number) => (alongX ? y : height * 1024 - y);
      const one = createWorld(room, fixtureHero(), 'mirror');
      const two = createWorld(other, fixtureHero(), 'mirror');
      two.h[H.heading] = flip(one.h[H.heading]!);
      crowd(one, 12);
      for (let i = 0; i < 12; i++) {
        addFoe(two, one.foe.kind[i]!, 1, mirrorX(one.foe.x[i]!), mirrorY(one.foe.y[i]!), 60);
      }
      // Foes only matter for a dodge without a direction. They decide by their number on which side
      // they pass a pillar, which has no mirror image, so they stay where they are.
      for (const w of [one, two]) w.foe.stunT.fill(700 + 1);
      for (const [input, ticks] of randomLog(`mirror ${round}`, 700)) {
        const parts = decodeInput(input);
        const mirrored = encodeInput({ ...parts, angle: flip(parts.angle) });
        for (let t = 0; t < ticks; t++) {
          stepWorld(one, input);
          stepWorld(two, mirrored);
          const offX = Math.abs(mirrorX(two.h[H.x]!) - one.h[H.x]!);
          const offY = Math.abs(mirrorY(two.h[H.y]!) - one.h[H.y]!);
          if (offX > 1 || offY > 1) {
            expect.fail(`round ${round}, tick ${one.h[H.tick]}: ${offX}, ${offY} apart`);
          }
        }
      }
    }
  });

  it('every number stays whole and within 32 bits', () => {
    // The same run once more on numbers with fractions and without a limit. An Int32Array would
    // silently cut both, so a rounding that is only done by storing shows as a difference.
    const start = (): World => {
      const w = createWorld(fixtureRoom(), fixtureHero(), 'whole');
      crowd(w, 80);
      return w;
    };
    const whole = start();
    const exact = start();
    const numbers = Float64Array.from(exact.m);
    const loose = worldOver(
      numbers as unknown as Int32Array,
      exact.room,
      exact.hero,
      SeededRng.restore(exact.rng.snapshot),
    );
    for (const [input, ticks] of randomLog('whole', 5000)) {
      for (let t = 0; t < ticks; t++) {
        stepWorld(whole, input);
        stepWorld(loose, input);
        // Equal to a whole 32-bit number means whole and within 32 bits.
        let at = whole.m.length - 1;
        while (at >= 0 && whole.m[at] === numbers[at]) at--;
        if (at >= 0) {
          expect.fail(`tick ${whole.h[H.tick]}, number ${at}: ${numbers[at]} or ${whole.m[at]}`);
        }
      }
    }
    expect(whole.h[H.tick]).toBe(5000);
  });

  it('no product can leave 32 bits, even in the worst case', () => {
    // The largest room from corner to corner, and the two largest circles on top of each other.
    const far = ROOM_MAX * TILE;
    const radius = Math.max(...FOE_RADIUS);
    const worst = {
      'distance squared': 2 * far * far,
      'speed times sine': Math.max(DODGE_SPEED, 2 * radius) * TRIG_ONE,
      'heading, short side times table': (TURN / 2) * far + far,
      'pushes added up, squared': 2 * SUM_MAX * SUM_MAX,
      'push cut to length': SUM_MAX * PUSH_MAX,
      'two circles touching, squared': (2 * radius) ** 2,
      'distance times overlap': 2 * radius * radius,
      'pushes of all foes added up': FOE_CAP * radius,
      'way out of a corner, rounded': 2 * radius * radius + radius,
      'way out of a corner, across the push': 2 * SUM_MAX * (SUM_MAX + 2 * radius),
    };
    for (const [what, value] of Object.entries(worst)) {
      expect(value, what).toBeLessThan(2 ** 31);
    }
    expect(isqrt(2 * far * far)).toBe(Math.floor(Math.sqrt(2) * far));
    expect(headingOf(-far, -far)).toBe(160);
  });
});
