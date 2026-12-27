import { emptyRoom, fixtureHero, roomFrom } from '../../../testing/rift-replay';
import { ATTACKERS, FAIR_X, FAIR_Y } from './ai';
import { WARNING_MIN } from './areas';
import { AREA_SHAPE, ELITE, FOE_STATE } from './codes';
import { EV, YOU } from './events';
import { TILE } from './fixed';
import { ARCHETYPES } from './foes';
import { stunFoe, confuseFoe } from './status';
import { sees, seesYou } from './steer';
import { TEMPLATES } from './templates';
import type { ArchetypeId, RoomSpec } from './types';
import {
  AREA_CAP,
  EVENT_SIZE,
  H,
  KIND,
  SHOT_CAP,
  addFoe,
  createWorld,
  stepWorld,
  type World,
} from './world';
import { isWindingUp } from './warnings';

const NEUTRAL = 9999;

/** With an empty wave the room is no stage, so foes attack, and nobody else comes. */
function arena(over: Partial<RoomSpec> = {}): World {
  const room = { ...emptyRoom(21, 21), waves: [{ foes: [] }], ...over };
  return createWorld(room, fixtureHero(), 'ai');
}
/** A foe so many tiles to the right of you and below you, ready to attack. */
function foeAt(w: World, kind: ArchetypeId, dx: number, dy = 0): number {
  const x = w.h[H.x]! + Math.round(dx * TILE);
  return addFoe(w, KIND[kind], NEUTRAL, x, w.h[H.y]! + Math.round(dy * TILE), 9000);
}
/** Codes and values of what happened in this tick to `who`. */
function told(w: World, code: number, who: number): number[] {
  const values: number[] = [];
  for (let e = 0; e < w.evN * EVENT_SIZE; e += EVENT_SIZE) {
    if (w.ev[e] === code && w.ev[e + 1] === who) values.push(w.ev[e + 2]!);
  }
  return values;
}
/** Steps until this has happened to `who`; says in which tick, or -1. */
function until(w: World, code: number, who: number, most = 600): number {
  for (let t = 0; t < most; t++) {
    stepWorld(w, 0);
    if (told(w, code, who).length > 0) return w.h[H.tick]!;
  }
  return -1;
}

describe('thinking', () => {
  it('happens every fourth tick, a quarter of the foes in each', () => {
    const w = arena({ waves: [] });
    for (let i = 0; i < 12; i++) foeAt(w, 'swarmer', 7, i - 6);
    const since = Array<number>(12).fill(0);
    for (let t = 1; t <= 4; t++) {
      stepWorld(w, 0);
      since.forEach((tick, i) => {
        if (tick === 0 && w.foe.state[i] === FOE_STATE.walking) since[i] = t;
      });
    }
    expect(since).toEqual([4, 3, 2, 1, 4, 3, 2, 1, 4, 3, 2, 1]);
  });

  it('looks for you anew each time', () => {
    const w = arena({ waves: [] });
    const i = foeAt(w, 'swarmer', 6);
    for (let t = 0; t < 4; t++) stepWorld(w, 0);
    expect(w.foe.heading[i]).toBe(128);
    w.h[H.y] = w.h[H.y]! + 6 * TILE;
    for (let t = 0; t < 4; t++) stepWorld(w, 0);
    expect(Math.abs(w.foe.heading[i]! - 96)).toBeLessThan(5);
  });
});

describe('an attack', () => {
  const near: Readonly<Record<Exclude<ArchetypeId, 'caller'>, number>> = {
    swarmer: 0.9,
    runner: 2.5,
    shooter: 3.5,
    thrower: 3.5,
    guard: 1.5,
  };

  it.each(Object.entries(near) as [keyof typeof near, number][])(
    'of a %s hits after exactly its warning and comes again after its pause',
    (kind, away) => {
      const w = arena();
      const i = foeAt(w, kind, away);
      const { warning, pause } = ARCHETYPES[kind];
      const from = until(w, EV.warn, i);
      expect(from).toBeLessThanOrEqual(4);
      const at = [w.foe.x[i]!, w.foe.y[i]!, w.foe.heading[i]!];
      const hit = until(w, EV.hit, YOU);
      if (kind === 'shooter') {
        // The shot leaves at the end of the warning and needs its time to you.
        expect(hit - from).toBeGreaterThan(warning + 20);
        expect(hit - from).toBeLessThan(warning + 50);
      } else {
        expect(hit - from).toBe(warning);
        // Whoever warns stands still and looks where it will hit.
        expect([w.foe.px[i]!, w.foe.py[i]!, w.foe.heading[i]!]).toEqual(at);
      }
      const next = until(w, EV.warn, i);
      expect(next - from).toBeGreaterThanOrEqual(warning + pause);
      if (kind !== 'runner') expect(next - from).toBeLessThan(warning + pause + 60);
    },
  );

  it.each([
    ['swarmer', 1.2],
    ['runner', 4.7],
    ['guard', 2.4],
  ] as const)('of a %s does not start where it could not reach you', (kind, away) => {
    const w = arena();
    const i = foeAt(w, kind, away);
    const x = w.foe.x[i]!;
    for (let t = 0; t < 60; t++) {
      stepWorld(w, 0);
      w.foe.x[i] = x;
      expect(isWindingUp(w, i)).toBe(false);
    }
  });

  it('starts only where you can see it on every screen', () => {
    expect([FAIR_X, FAIR_Y]).toEqual([4.75 * TILE, 4.25 * TILE]);
    const starts = (dx: number, dy: number) => {
      const w = arena();
      const i = foeAt(w, 'thrower', dx, dy);
      const [x, y] = [w.foe.x[i]!, w.foe.y[i]!];
      for (let t = 0; t < 8; t++) {
        [w.foe.x[i], w.foe.y[i]] = [x, y];
        stepWorld(w, 0);
      }
      return isWindingUp(w, i);
    };
    expect([starts(4.75, 0), starts(-4.75, 4.25), starts(0, -4.25)]).toEqual([true, true, true]);
    expect([starts(4.8, 0), starts(-4.8, 0), starts(0, 4.3), starts(2, -4.3)]).toEqual([
      false,
      false,
      false,
      false,
    ]);
  });

  it('needs a free line where a wall would catch it', () => {
    for (const kind of ['runner', 'shooter', 'guard'] as const) {
      const room = emptyRoom(21, 21);
      // A wall right beside you.
      room.solid[10 * 21 + 11] = 1;
      const w = arena(room);
      w.room.solid[10 * 21 + 11] = 1;
      const i = foeAt(w, kind, 2);
      const x = w.foe.x[i]!;
      for (let t = 0; t < 40; t++) {
        stepWorld(w, 0);
        [w.foe.x[i], w.foe.y[i]] = [x, w.h[H.y]!];
        expect(isWindingUp(w, i), kind).toBe(false);
      }
    }
  });

  /**
   * Beside a pillar there are places from which the line to you is free, but too narrow for a shot.
   * Foes that took them for good stood there for ever, and the room had no end.
   */
  it.each([
    ['shooter', 0, 2, [6.08, 2.42], [4.82, 5.42]],
    ['shooter', 0, 1, [7.996, 8.71], [7.99, 11.85]],
    ['runner', 0, 1, [7.996, 8.71], [7.99, 11.31]],
    ['runner', 1, 3, [5.74, 15.56], [4.45, 14.5]],
  ] as const)(
    'comes from a %s that cannot quite see you past a pillar (zone %i, template %i)',
    (kind, zone, template, you, foe) => {
      const room = roomFrom(TEMPLATES[zone][template]!);
      const w = arena({ ...room, zone, waves: [{ foes: [] }] });
      [w.h[H.x], w.h[H.y]] = [Math.round(you[0] * TILE), Math.round(you[1] * TILE)];
      const i = foeAt(w, kind, foe[0] - you[0], foe[1] - you[1]);
      const [x, y] = [w.foe.x[i]!, w.foe.y[i]!];
      expect(sees(room, x, y, w.h[H.x]!, w.h[H.y]!, 0)).toBe(true);
      expect(seesYou(w, i)).toBe(false);
      expect(until(w, EV.warn, i, 300)).toBeGreaterThan(0);
    },
  );

  it.each([0, 1, 2] as const)('is prepared by a few at once only (zone %i)', (zone) => {
    const w = arena({ zone });
    for (let n = 0; n < 10; n++) foeAt(w, 'thrower', 3 + (n % 2) * 0.7, (n - 5) * 0.6);
    const warning = () => [...w.foe.state].filter((state) => state === FOE_STATE.warning).length;
    let most = 0;
    for (let t = 0; t < 40; t++) {
      stepWorld(w, 0);
      most = Math.max(most, warning());
    }
    expect(most).toBe(ATTACKERS[zone]);
    // One swarmer may still, a second one may not.
    const biters = [foeAt(w, 'swarmer', -0.9), foeAt(w, 'swarmer', 0, -0.9)];
    for (let t = 0; t < 5; t++) stepWorld(w, 0);
    expect(biters.filter((i) => isWindingUp(w, i))).toHaveLength(1);
    expect(warning()).toBe(ATTACKERS[zone] + 1);
  });

  it('is prepared by one more from the third level of risk on', () => {
    const most = ([2, 3, 5] as const).map((risk) => {
      const w = arena({ zone: 1, risk });
      for (let n = 0; n < 10; n++) foeAt(w, 'thrower', 3 + (n % 2) * 0.7, (n - 5) * 0.6);
      let count = 0;
      for (let t = 0; t < 40; t++) {
        stepWorld(w, 0);
        count = Math.max(count, [...w.foe.state].filter((s) => s === FOE_STATE.warning).length);
      }
      return count;
    });
    expect(most).toEqual([ATTACKERS[1], ATTACKERS[1] + 1, ATTACKERS[1] + 1]);
  });

  it('warns longer if you want it to', () => {
    const w = arena({ warnPct: 150 });
    const i = foeAt(w, 'thrower', 3.5);
    const from = until(w, EV.warn, i);
    expect(until(w, EV.hit, YOU) - from).toBe(81);
  });

  it('warns less if an elite is swift, but never too little', () => {
    const waits = (['swarmer', 'runner', 'guard'] as const).map((kind) => {
      const w = arena();
      const i = foeAt(w, kind, near[kind]);
      w.foe.elite[i] = ELITE.swift;
      const from = until(w, EV.warn, i);
      return until(w, EV.hit, YOU) - from;
    });
    expect(waits).toEqual([WARNING_MIN, WARNING_MIN, 33]);
  });

  it('that is broken off is gone, and costs the whole pause', () => {
    const w = arena();
    const i = foeAt(w, 'guard', 1.5);
    const from = until(w, EV.warn, i);
    for (let t = 0; t < 20; t++) stepWorld(w, 0);
    stunFoe(w, i, 20);
    expect(isWindingUp(w, i)).toBe(false);
    const { warning, pause } = ARCHETYPES.guard;
    let hits = 0;
    let next = 0;
    while (next === 0) {
      stepWorld(w, 0);
      hits += told(w, EV.hit, YOU).length;
      if (told(w, EV.warn, i).length > 0) next = w.h[H.tick]!;
    }
    expect(hits).toBe(0);
    expect(next - from).toBeGreaterThanOrEqual(warning + pause);
  });

  it('does not begin while a foe is confused or stopped', () => {
    const w = arena();
    const [one, two] = [foeAt(w, 'thrower', 3.5), foeAt(w, 'thrower', -3.5)];
    confuseFoe(w, one);
    stunFoe(w, two, 50);
    for (let t = 0; t < 48; t++) {
      stepWorld(w, 0);
      expect([isWindingUp(w, one), isWindingUp(w, two)]).toEqual([false, false]);
    }
    expect(until(w, EV.warn, one, 40)).toBeGreaterThan(0);
  });

  it('never begins in a room without waves, however long you stand there', () => {
    const w = arena({ waves: [] });
    for (const kind of Object.keys(ARCHETYPES) as ArchetypeId[]) foeAt(w, kind, 1, 1);
    for (let t = 0; t < 900; t++) {
      stepWorld(w, 0);
      expect(w.area.shape.every((shape) => shape === 0)).toBe(true);
    }
    expect([w.h[H.taken], w.h[H.outcome]]).toEqual([0, 0]);
  });
});

describe('a runner', () => {
  it('rushes along its lane when the warning is over, and past you if you leave', () => {
    const w = arena();
    const i = foeAt(w, 'runner', 3);
    until(w, EV.warn, i);
    const x = w.foe.x[i]!;
    w.h[H.y] = w.h[H.y]! + 3 * TILE;
    let charged = 0;
    for (let t = 0; t < 41 + 21; t++) {
      stepWorld(w, 0);
      if (w.foe.state[i] === FOE_STATE.charging) charged++;
      else if (charged === 0) expect(w.foe.x[i]).toBe(x);
    }
    expect(charged).toBe(20);
    expect(x - w.foe.x[i]!).toBeGreaterThanOrEqual(5 * TILE - 256);
    expect(x - w.foe.x[i]!).toBeLessThanOrEqual(5 * TILE + 256);
    expect(w.h[H.taken]).toBe(0);
  });

  it('stops where a wall ends its lane', () => {
    const w = arena({ spawn: [2, 10] });
    const i = foeAt(w, 'runner', 3);
    until(w, EV.warn, i);
    const lane = w.area.shape.indexOf(AREA_SHAPE.lane);
    expect(w.area.a[lane]).toBeLessThan(4.6 * TILE);
    for (let t = 0; t < 70; t++) stepWorld(w, 0);
    expect(w.foe.state[i]).not.toBe(FOE_STATE.charging);
  });
});

describe('a shooter', () => {
  const shotOf = (w: World) =>
    w.shot.kind.findIndex((kind, n) => kind !== 0 && w.shot.owner[n] === 1);

  it('shoots along the line it has shown, even if it was pushed away from it', () => {
    const w = arena();
    const i = foeAt(w, 'shooter', 3.5);
    until(w, EV.warn, i);
    const line = w.area.shape.indexOf(AREA_SHAPE.lane);
    expect([w.area.power[line], w.area.source[line]]).toEqual([0, i]);
    const [x, y, heading] = [w.area.x[line]!, w.area.y[line]!, w.area.heading[line]!];
    [w.foe.pushH[i], w.foe.pushT[i]] = [64, 10];
    while (shotOf(w) < 0) stepWorld(w, 0);
    expect(w.foe.y[i]! - y).toBeGreaterThan(TILE);
    const n = shotOf(w);
    expect(heading).toBe(128);
    // It flies in the tick in which it leaves.
    expect([w.shot.x[n], w.shot.y[n]]).toEqual([x + w.shot.vx[n]!, y]);
  });

  it('does not aim when no shot is free', () => {
    const w = arena();
    const i = foeAt(w, 'shooter', 3.5);
    for (let n = 0; n < SHOT_CAP; n++) w.shot.kind[n] = 1;
    // Type 0: they stand where they are.
    for (let t = 0; t < 20; t++) stepWorld(w, 0);
    expect(isWindingUp(w, i)).toBe(false);
    w.shot.kind.fill(0);
    expect(until(w, EV.warn, i, 5)).toBeGreaterThan(0);
  });

  it('keeps on walking when there is no place for a warning', () => {
    const w = arena();
    const i = foeAt(w, 'thrower', 3.5);
    w.area.shape.fill(AREA_SHAPE.circle, 0, AREA_CAP);
    for (let t = 0; t < 20; t++) stepWorld(w, 0);
    expect(told(w, EV.warn, i)).toEqual([]);
    expect([w.foe.state[i], w.foe.cd[i]]).toEqual([FOE_STATE.standing, 0]);
  });
});
