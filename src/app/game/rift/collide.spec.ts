import { SeededRng } from '../../core/utils/rng';
import { emptyRoom, fixtureHero, roomFrom } from '../../../testing/rift-replay';
import { FOE_RADIUS, HERO_RADIUS, PUSH_MAX, moveCircle, separateFoes } from './collide';
import type { RoomSpec } from './types';
import { TURN, along, cos256, sin256 } from './fixed';
import { FOE_CAP, KIND, addFoe, createWorld, type World } from './world';

/** Whether a circle overlaps a wall, worked out the slow way over all tiles of the room. */
function overlapsWall(room: RoomSpec, x: number, y: number, r: number): boolean {
  if (x < r || y < r || x > room.w * 1024 - r || y > room.h * 1024 - r) return true;
  return room.solid.some((solid, i) => {
    if (!solid) return false;
    const left = (i % room.w) * 1024;
    const top = Math.floor(i / room.w) * 1024;
    const dx = Math.max(left - x, 0, x - left - 1024);
    const dy = Math.max(top - y, 0, y - top - 1024);
    return dx * dx + dy * dy < r * r;
  });
}

/** Moves a circle again and again; gives the way it took. */
function push(room: RoomSpec, x: number, y: number, dx: number, dy: number, times: number) {
  const at = Int32Array.of(x, y);
  return Array.from({ length: times }, () => {
    moveCircle(room, at, 0, at, 1, dx, dy, HERO_RADIUS);
    return [at[0]!, at[1]!] as const;
  });
}

describe('circles and walls', () => {
  /** One pillar in the middle: tile (3, 3), so 3072 to 4096 both ways. */
  const pillar = roomFrom([
    '.......',
    '.......',
    '.......',
    '...#...',
    '.......',
    '.......',
    '.......',
  ]);

  it('stops at a flat wall, touching it, from all four sides', () => {
    expect(push(pillar, 1536, 3584, 100, 0, 30).at(-1)).toEqual([2772, 3584]);
    expect(push(pillar, 5632, 3584, -100, 0, 30).at(-1)).toEqual([4396, 3584]);
    expect(push(pillar, 3584, 1536, 0, 100, 30).at(-1)).toEqual([3584, 2772]);
    expect(push(pillar, 3584, 5632, 0, -100, 30).at(-1)).toEqual([3584, 4396]);
  });

  it('stops at the edge of the room even without a wall', () => {
    expect(push(pillar, 512, 512, -90, -90, 9).at(-1)).toEqual([300, 300]);
    expect(push(pillar, 6656, 6656, 90, 90, 9).at(-1)).toEqual([6868, 6868]);
  });

  it('walks along a wall it is pushed against', () => {
    expect(push(pillar, 2772, 3100, 50, 50, 10).at(-1)).toEqual([2772, 3600]);
  });

  it('stops however long the step is', () => {
    expect(push(pillar, 1536, 3584, 5000, 0, 1)).toEqual([[2772, 3584]]);
  });

  it.each([
    ['x', 1],
    ['x', -1],
    ['y', 1],
    ['y', -1],
  ])('is led around a corner when only the edge is in the way (along %s, %i)', (axis, dir) => {
    const alongX = axis === 'x';
    for (const past of [30, 150, 290]) {
      // The middle passes the pillar `past` units above or left of it.
      const from = dir > 0 ? 1536 : 5632;
      const side = 3072 - past;
      const way = alongX
        ? push(pillar, from, side, 88 * dir, 0, 80)
        : push(pillar, side, from, 0, 88 * dir, 80);
      const [x, y] = way.at(-1)!;
      const [far, across] = alongX ? [x, y] : [y, x];
      expect(dir > 0 ? far > 5000 : far < 2200, `${past} past the corner: ${far}`).toBe(true);
      expect(across).toBeGreaterThan(3072 - HERO_RADIUS - 100);
      expect(across).toBeLessThanOrEqual(3072 - HERO_RADIUS);
    }
  });

  it('pushed into a corner from both axes, slides to the side it leans to and never shakes', () => {
    // Up and to the right, against the lower left corner of the pillar (3072, 4096).
    for (const [x, y, wins] of [
      [3000, 4600, 'right'],
      [2700, 4200, 'up'],
    ] as const) {
      const way = push(pillar, x, y, 62, -62, 60);
      const [endX, endY] = way.at(-1)!;
      if (wins === 'right') expect(endX).toBeGreaterThan(4400);
      else expect(endY).toBeLessThan(2700);
      const back = way.some(([wx, wy], i) => {
        const before = way[i - 1];
        return !!before && (wins === 'right' ? wx < before[0] : wy > before[1]);
      });
      expect(back).toBe(false);
    }
  });

  it('is not led around where another wall is flat in the way', () => {
    const step = roomFrom(['....', '..##', '..#.', '....']);
    expect(push(step, 512, 2000, 88, 0, 40).at(-1)).toEqual([2048 - 300, 2000]);
  });

  it('finds the way into a gap of one tile', () => {
    const gap = roomFrom(['...#...', '...#...', '.......', '...#...', '...#...']);
    // The gap is 2048 to 3072 high; the middle starts at its very edge.
    for (const y of [2060, 2560, 3060]) {
      expect(push(gap, 1024, y, 88, 0, 90).at(-1)![0]).toBeGreaterThan(5000);
    }
  });

  it('never overlaps a wall and never moves further than the step, for every size of circle', () => {
    const rng = new SeededRng('circles');
    for (let round = 0; round < 60; round++) {
      const w = rng.int(15, 21);
      const h = rng.int(15, 21);
      const room = emptyRoom(w, h);
      for (let i = 0; i < 40; i++) room.solid[rng.int(0, w * h - 1)] = 1;
      for (const r of [HERO_RADIUS, 480, 900]) {
        const at = new Int32Array(2);
        let tries = 0;
        do {
          at[0] = rng.int(0, w * 1024);
          at[1] = rng.int(0, h * 1024);
        } while (overlapsWall(room, at[0], at[1], r) && ++tries < 2000);
        if (tries === 2000) continue;
        for (let t = 0; t < 150; t++) {
          const x: number = at[0];
          const y: number = at[1];
          const dx = rng.int(-205, 205);
          const dy = rng.int(-205, 205);
          moveCircle(room, at, 0, at, 1, dx, dy, r);
          const moved = (at[0] - x) ** 2 + (at[1] - y) ** 2;
          if (moved > dx * dx + dy * dy || overlapsWall(room, at[0], at[1], r)) {
            expect.fail(`round ${round}, r ${r}: ${x},${y} + ${dx},${dy} -> ${at.join()}`);
          }
        }
      }
    }
  });
});

describe('the same push for a while', () => {
  const pillar = roomFrom([
    '.......',
    '.......',
    '.......',
    '...#...',
    '.......',
    '.......',
    '.......',
  ]);
  /** The last one is too narrow for the largest circle, which gets stuck between two corners. */
  const rooms = {
    'one pillar': pillar,
    'two offset pillars': roomFrom([
      '.........',
      '.........',
      '...#.....',
      '.........',
      '....#....',
      '.........',
      '.........',
    ]),
    'a gap of one tile': roomFrom([
      '...#...',
      '...#...',
      '...#...',
      '.......',
      '...#...',
      '...#...',
      '...#...',
    ]),
  };
  /** Radius and units per tick: you at three speeds, a small foe, the guard and a boss. */
  const walkers = [
    [HERO_RADIUS, 75],
    [HERO_RADIUS, 88],
    [HERO_RADIUS, 102],
    [320, 40],
    [480, 32],
    [900, 38],
  ] as const;

  interface Walk {
    /** What went wrong first, or nothing. */
    readonly fault: string;
    /** How often it turned round along x or y soon after it had done so before. */
    readonly shakes: number;
    readonly x: number;
    readonly y: number;
    readonly stands: boolean;
  }

  function walk(
    room: RoomSpec,
    from: readonly [number, number],
    r: number,
    speed: number,
    angle: number,
    ticks: number,
  ): Walk {
    const dx = along(speed, cos256(angle));
    const dy = along(speed, sin256(angle));
    const at = Int32Array.from(from);
    // Whoever rounds a pillar walks along its whole side before the next turn; a bit less than a
    // tile, because the last step may already lead past it.
    const soon = (3 * 1024) / 4 / speed;
    const heading = [0, 0];
    const turned = [-1000, -1000];
    let [beforeX, beforeY] = [-1, -1];
    let fault = '';
    let shakes = 0;
    let stands = false;
    for (let t = 0; t < ticks; t++) {
      const [x, y] = [at[0]!, at[1]!];
      moveCircle(room, at, 0, at, 1, dx, dy, r);
      const went = [at[0]! - x, at[1]! - y] as const;
      stands = went[0] === 0 && went[1] === 0;
      if (stands) break;
      const what =
        went[0] * dx + went[1] * dy < 0
          ? 'against the push'
          : at[0] === beforeX && at[1] === beforeY
            ? 'back and forth'
            : '';
      if (what) fault ||= `${what} at ${x},${y}`;
      [beforeX, beforeY] = [x, y];
      for (const axis of [0, 1] as const) {
        const now = Math.sign(went[axis]);
        if (now === 0) continue;
        if (now === -heading[axis]!) {
          if (t - turned[axis]! <= soon) shakes++;
          turned[axis] = t;
        }
        heading[axis] = now;
      }
    }
    return { fault, shakes, x: at[0]!, y: at[1]!, stands };
  }

  it('rounds a corner without shaking, wherever the walk along the lower edge starts', () => {
    // Up and to the right, as with two arrow keys.
    for (let x = 300; x <= 6860; x += 16) {
      for (const speed of [75, 88, 102]) {
        const { fault, shakes } = walk(pillar, [x, 6000], HERO_RADIUS, speed, 224, 120);
        expect({ x, speed, fault, shakes }).toEqual({ x, speed, fault: '', shakes: 0 });
      }
    }
  });

  it('gets on in every single tick around a corner', () => {
    const way = push(pillar, 1036, 6000, 62, -62, 50);
    const past = way.findIndex(([, y]) => y < 3072);
    expect(past).toBeGreaterThan(0);
    const waiting = way.slice(1, past).filter(([, y], i) => y >= way[i]![1]);
    expect(waiting).toEqual([]);
  });

  it.each(Object.entries(rooms))(
    'never goes back and forth or against the push, in any direction (%s)',
    (name, room) => {
      const rng = new SeededRng(name);
      const [right, bottom] = [room.w * 1024, room.h * 1024];
      for (const [r, speed] of walkers) {
        for (let angle = 0; angle < TURN; angle++) {
          for (let n = 0; n < 4; n++) {
            let from: [number, number];
            do from = [rng.int(r, right - r), rng.int(r, bottom - r)];
            while (overlapsWall(room, ...from, r));
            const { fault, shakes } = walk(room, from, r, speed, angle, 100);
            const what = `r ${r}, speed ${speed}, angle ${angle} from ${from.join()}`;
            if (fault) expect.fail(`${what}: ${fault}`);
            // In the gap one more turn is right: off the first corner, then held by the second.
            if (shakes > (room === rooms['a gap of one tile'] ? 1 : 0)) {
              expect.fail(`${what}: ${shakes} turns`);
            }
          }
        }
      }
    },
  );

  it('only gets stuck on a corner that is right in the middle of its way', () => {
    for (const [r, speed] of walkers) {
      for (let angle = 0; angle < TURN; angle++) {
        // The direction of the whole-numbered step; the angle is up to two degrees off.
        const step = [along(speed, cos256(angle)), along(speed, sin256(angle))] as const;
        const [cos, sin] = step.map((part) => part / Math.hypot(...step)) as [number, number];
        for (const [cornerX, cornerY] of [
          [3072, 3072],
          [4096, 3072],
          [3072, 4096],
          [4096, 4096],
        ] as const) {
          // Aimed past the corner by a fifth of the radius, to either side.
          for (const past of [-r / 5, r / 5]) {
            const x = Math.round(cornerX - 1500 * cos - past * sin);
            const y = Math.round(cornerY - 1500 * sin + past * cos);
            if (overlapsWall(pillar, x, y, r)) continue;
            const end = walk(pillar, [x, y], r, speed, angle, 300);
            const beside = (at: number) => at < 3072 || at > 4096;
            const away = Math.hypot(end.x - cornerX, end.y - cornerY);
            if (end.stands && beside(end.x) && beside(end.y) && away < r + 5) {
              expect.fail(`r ${r}, speed ${speed}, angle ${angle}: stands at ${end.x},${end.y}`);
            }
          }
        }
      }
    }
  });
});

describe('foes apart', () => {
  const place = (room: RoomSpec, foes: readonly (readonly [number, number, number])[]): World => {
    const w = createWorld(room, fixtureHero(), 'apart');
    for (const [kind, x, y] of foes) addFoe(w, kind, 1, x, y, 1);
    return w;
  };
  const distance = ({ foe }: World, i: number, j: number) =>
    Math.hypot(foe.x[i]! - foe.x[j]!, foe.y[i]! - foe.y[j]!);
  const open = emptyRoom(21, 21);

  it('knows the sizes of all foes', () => {
    const size = (kind: number) => FOE_RADIUS[kind];
    expect([0, KIND.swarmer, KIND.caller, KIND.guard].map(size)).toEqual([0, 320, 320, 480]);
    expect([KIND.snorlax, KIND.steelix, KIND.giratina].map(size)).toEqual([900, 900, 900]);
  });

  it('leaves foes alone that only touch', () => {
    const w = place(open, [
      [KIND.swarmer, 5000, 5000],
      [KIND.swarmer, 5640, 5000],
    ]);
    separateFoes(w);
    expect([...w.foe.x.subarray(0, 2)]).toEqual([5000, 5640]);
  });

  it('pushes both by half the overlap, at most 64 units', () => {
    const w = place(open, [
      [KIND.swarmer, 5000, 5000],
      [KIND.swarmer, 5600, 5000],
      [KIND.guard, 5000, 9000],
      [KIND.guard, 5000, 9100],
    ]);
    separateFoes(w);
    expect([...w.foe.x.subarray(0, 2)]).toEqual([4980, 5620]);
    expect(w.foe.y[2]).toBeGreaterThanOrEqual(9000 - PUSH_MAX);
    expect(w.foe.y[2]).toBeLessThanOrEqual(9000 - PUSH_MAX + 1);
    expect(w.foe.y[2]! + w.foe.y[3]!).toBe(18100);
  });

  it('parts foes on the very same spot', () => {
    const w = place(open, Array(12).fill([KIND.swarmer, 9000, 9000]));
    for (let t = 0; t < 200; t++) separateFoes(w);
    for (let i = 0; i < 12; i++) {
      for (let j = 0; j < i; j++) expect(distance(w, i, j)).toBeGreaterThan(600);
    }
  });

  it('does not depend on the order of the foes', () => {
    const rng = new SeededRng('order');
    const spots = Array.from(
      { length: 60 },
      () => [KIND.swarmer, rng.int(7000, 9500), rng.int(7000, 9500)] as const,
    );
    const one = place(open, spots);
    const two = place(open, [...spots].reverse());
    separateFoes(one);
    separateFoes(two);
    expect([...two.foe.x.subarray(0, 60)].reverse()).toEqual([...one.foe.x.subarray(0, 60)]);
    expect([...two.foe.y.subarray(0, 60)].reverse()).toEqual([...one.foe.y.subarray(0, 60)]);
  });

  it('pushes nobody into a wall or further than 64 units, however many there are', () => {
    const pit = roomFrom(['#####', '#...#', '#...#', '#...#', '#####']);
    const w = place(pit, []);
    const rng = new SeededRng('pit');
    while (addFoe(w, KIND.swarmer, 1, rng.int(1400, 3700), rng.int(1400, 3700), 1) >= 0);
    for (let t = 0; t < 100; t++) {
      const before = [w.foe.x.slice(), w.foe.y.slice()] as const;
      separateFoes(w);
      for (let i = 0; i < FOE_CAP; i++) {
        const [x, y] = [w.foe.x[i]!, w.foe.y[i]!];
        expect(Math.hypot(x - before[0][i]!, y - before[1][i]!)).toBeLessThanOrEqual(PUSH_MAX);
        expect(overlapsWall(pit, x, y, 320)).toBe(false);
      }
    }
  });
});
