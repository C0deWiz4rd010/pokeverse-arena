import {
  MARK_TICKS,
  firstDifference,
  fixtureHero,
  randomLog,
  roomFrom,
  type Recording,
  type ReplayFile,
} from '../../../testing/rift-replay';
import { ELITE, RIFT_SHAPE } from './codes';
import { EV } from './events';
import { TILE } from './fixed';
import { ARCHETYPES, enterFoe } from './foes';
import { loseFoeHp } from './health';
import { encodeInput } from './input';
import { CALLED, CALLS_MAX, RIFT_AWAY, RIFT_TICKS, countRifts } from './rifts';
import { roomSpec } from './rooms';
import { burnFoe, poisonFoe, stunFoe } from './status';
import type { ArchetypeId, HeroSpec, RoomSpec, Wave } from './types';
import { ALIVE_MAX, SWARM_MAX, WAVE_TICKS, aliveLimit } from './waves';
import hashesJson from './waves.hashes.json';
import {
  AREA_CAP,
  EVENT_SIZE,
  H,
  KIND,
  cloneWorld,
  createWorld,
  hashWorld,
  outcome,
  stepWorld,
  type World,
} from './world';

const ROOM = roomFrom([
  '#################',
  '#...............#',
  '#.o...........o.#',
  '#...............#',
  '#...............#',
  '#...............#',
  '#...............#',
  '#...............#',
  '#.......@.......#',
  '#...............#',
  '#...............#',
  '#...............#',
  '#...............#',
  '#...............#',
  '#.o...........o.#',
  '#...............#',
  '#################',
]);
const wave = (count: number, kind: ArchetypeId = 'swarmer', species = 10): Wave => ({
  foes: Array.from({ length: count }, (_, n) => ({ kind, species, hole: n % 4 })),
});
/** You cannot fall, unless a test wants you to. */
const TOUGH = fixtureHero({ hp: 9000, mods: { ...fixtureHero().mods, hpPct: 5600 } });
const start = (waves: readonly Wave[], over: Partial<RoomSpec> = {}, hero = TOUGH) =>
  createWorld({ ...ROOM, waves, ...over }, hero, 'waves');

const steps = (w: World, count: number, each?: () => void) => {
  for (let t = 0; t < count; t++) {
    stepWorld(w, 0);
    each?.();
  }
};
const alive = ({ foe }: World) => [...foe.kind.keys()].filter((i) => foe.kind[i] !== 0);
const defeat = (w: World, count: number) => {
  for (const i of alive(w).slice(0, count)) loseFoeHp(w, i, 99_999);
};
const told = (w: World, code: number) =>
  Array.from({ length: w.evN }, (_, n) => [...w.ev.subarray(n * EVENT_SIZE, (n + 1) * EVENT_SIZE)])
    .filter(([one]) => one === code)
    .map(([, , value]) => value);

describe('rifts', () => {
  it('can be seen for 45 ticks before somebody steps out right there', () => {
    const w = start([wave(1)]);
    while (countRifts(w) === 0) stepWorld(w, 0);
    const at = w.area.shape.indexOf(RIFT_SHAPE);
    const place = [w.area.x[at], w.area.y[at]];
    expect([w.area.windup[at], w.area.windupMax[at], w.area.source[at]]).toEqual([
      RIFT_TICKS,
      RIFT_TICKS,
      -1,
    ]);
    steps(w, RIFT_TICKS - 1);
    expect([w.h[H.alive], w.area.windup[at]]).toEqual([0, 1]);
    steps(w, 1);
    expect([w.h[H.alive], countRifts(w)]).toEqual([1, 0]);
    expect([w.foe.x[0], w.foe.y[0], w.foe.kind[0], w.foe.species[0]]).toEqual([
      ...place,
      KIND.swarmer,
      10,
    ]);
  });

  it('open one after the other, and never two in the same place', () => {
    const w = start([{ foes: wave(4).foes.map((foe) => ({ ...foe, hole: 1 })) }]);
    const opened: number[] = [];
    let before = 0;
    steps(w, 40, () => {
      if (countRifts(w) > before) opened.push(w.h[H.tick]!);
      before = countRifts(w);
    });
    expect(opened).toEqual([7, 13, 19, 25]);
    const places = [...w.area.shape.keys()]
      .filter((i) => w.area.shape[i] === RIFT_SHAPE)
      .map((i) => `${w.area.x[i]} ${w.area.y[i]}`);
    expect(new Set(places).size).toBe(4);
  });

  it('keep away from you, wherever you stand', () => {
    for (const spawn of [
      [2, 2],
      [14, 3],
      [3, 13],
      [12, 12],
      [4, 4],
    ] as const) {
      const w = start([wave(8)], { spawn });
      let seen = 0;
      steps(w, 60, () => {
        for (let i = 0; i < AREA_CAP; i++) {
          if (w.area.shape[i] !== RIFT_SHAPE) continue;
          seen++;
          const away = Math.hypot(w.area.x[i]! - w.h[H.x]!, w.area.y[i]! - w.h[H.y]!);
          expect(away).toBeGreaterThanOrEqual(RIFT_AWAY);
        }
      });
      expect(seen).toBeGreaterThan(0);
    }
  });

  it('hurt nobody', () => {
    const w = start([wave(1, 'guard', 703)]);
    while (countRifts(w) === 0) stepWorld(w, 0);
    const at = w.area.shape.indexOf(RIFT_SHAPE);
    [w.h[H.x], w.h[H.y]] = [w.area.x[at]!, w.area.y[at]!];
    steps(w, RIFT_TICKS);
    expect([w.h[H.alive], w.h[H.taken]]).toEqual([1, 0]);
  });
});

describe('waves', () => {
  it('begin at once, and the next one when a fifth of the points is left', () => {
    const w = start([wave(10), wave(3)]);
    steps(w, 1);
    expect([w.h[H.wave], w.h[H.pointsLeft], told(w, EV.wave)]).toEqual([1, 10, [1]]);
    // Four rifts, and each is taken for a while.
    steps(w, 170);
    expect(w.h[H.alive]).toBe(10);
    defeat(w, 7);
    steps(w, 1);
    expect([w.h[H.wave], w.h[H.pointsLeft]]).toEqual([1, 3]);
    defeat(w, 1);
    steps(w, 1);
    expect([w.h[H.wave], w.h[H.pointsLeft], told(w, EV.wave)]).toEqual([2, 5, [2]]);
  });

  it('count points, not heads', () => {
    const foes = [...wave(1, 'guard', 703).foes, ...wave(6).foes];
    const w = start([{ foes }, wave(1)], { zone: 1 });
    steps(w, 170);
    const guard = alive(w).find((i) => w.foe.kind[i] === KIND.guard)!;
    for (const i of alive(w)) if (i !== guard) loseFoeHp(w, i, 99_999);
    steps(w, 1);
    // Four of ten.
    expect([w.h[H.pointsLeft], w.h[H.wave]]).toEqual([ARCHETYPES.guard.points, 1]);
  });

  it('do not wait for longer than twelve seconds', () => {
    const w = start([wave(4), wave(4)]);
    steps(w, 1);
    steps(w, WAVE_TICKS - 1, () => expect(w.h[H.wave]).toBe(1));
    steps(w, 2);
    expect([w.h[H.wave], w.h[H.pointsLeft]]).toEqual([2, 8]);
  });

  it('never let in more than the room may hold', () => {
    expect([ALIVE_MAX, SWARM_MAX]).toEqual([[10, 14, 18], 28]);
    for (const zone of [0, 1, 2] as const) {
      // A runner more, or it would be a room for swarmers.
      const w = start([{ foes: [...wave(1, 'runner', 19).foes, ...wave(39).foes] }], { zone });
      let most = 0;
      steps(w, 400, () => (most = Math.max(most, w.h[H.alive]! + countRifts(w))));
      expect(most).toBe(ALIVE_MAX[zone]);
      // Whoever had to wait comes as soon as there is a place.
      defeat(w, 3);
      steps(w, 80);
      expect(w.h[H.alive]).toBe(ALIVE_MAX[zone]);
      expect(w.h[H.spawnI]).toBe(ALIVE_MAX[zone] + 3);
    }
  });

  it('of nothing but swarmers may be larger, from zone 2 on', () => {
    expect(
      [0, 1, 2].map((zone) => aliveLimit({ ...ROOM, zone: zone as 0, waves: [wave(40)] })),
    ).toEqual([10, 28, 28]);
    const w = start([wave(40)], { zone: 1 });
    steps(w, 400);
    expect(w.h[H.alive]).toBe(SWARM_MAX);
  });
});

describe('a room is cleared', () => {
  const lonely = (over: Partial<HeroSpec> = {}) => {
    const w = start([wave(1)], {}, { ...TOUGH, ...over });
    while (w.h[H.alive] === 0) stepWorld(w, 0);
    return w;
  };

  it.each([
    ['a burn', burnFoe],
    ['poison', (w: World, i: number) => poisonFoe(w, i, true)],
  ])('when the last foe falls to %s', (_name, afflict) => {
    const w = lonely();
    w.foe.hp[0] = 1;
    afflict(w, 0);
    let last: World | null = null;
    for (let t = 0; t < 120 && outcome(w) === 'running'; t++) {
      last = cloneWorld(w);
      stepWorld(w, 0);
    }
    expect(last!.h[H.alive]).toBe(1);
    expect([outcome(w), w.h[H.alive], w.h[H.pointsLeft], w.h[H.kills]]).toEqual([
      'cleared',
      0,
      0,
      1,
    ]);
    expect(told(w, EV.cleared)).toHaveLength(1);
    // The picture has caught up, and then nothing moves any more.
    steps(w, 1);
    const end = hashWorld(w);
    steps(w, 5);
    expect(hashWorld(w)).toBe(end);
    expect(told(w, EV.cleared)).toEqual([]);
  });

  it('not before the last wave has come', () => {
    const w = start([wave(1), wave(1), wave(1)]);
    let cleared = 0;
    for (let n = 1; n <= 3; n++) {
      while (w.h[H.alive] === 0) stepWorld(w, 0);
      expect([w.h[H.wave], outcome(w)]).toEqual([n, 'running']);
      defeat(w, 1);
      steps(w, 1);
      cleared += told(w, EV.cleared).length;
    }
    expect([outcome(w), cleared]).toEqual(['cleared', 1]);
  });

  it('not if you fall in the same tick', () => {
    const w = lonely();
    w.foe.hp[0] = 1;
    w.h[H.hp] = 1;
    burnFoe(w, 0);
    w.h[H.burnT] = w.foe.burnT[0]!;
    let ticks = 0;
    while (outcome(w) === 'running' && ticks++ < 200) stepWorld(w, 0);
    expect([w.h[H.hp], w.h[H.alive]]).toEqual([0, 0]);
    expect(outcome(w)).toBe('down');
    expect(told(w, EV.cleared)).toEqual([]);
  });

  it('never without waves: that is a stage for foes put there by hand', () => {
    const w = start([]);
    steps(w, 100);
    enterFoe(w, KIND.swarmer, 10, 3000, 3000, 0, 1);
    steps(w, 10);
    defeat(w, 1);
    steps(w, 1000);
    expect([outcome(w), w.h[H.wave], w.h[H.kills]]).toEqual(['running', 0, 1]);
  });

  it('in the room of a boss when the boss has fallen, and not before it has come', () => {
    const w = start([], { kind: 'boss', boss: 'snorlax' });
    expect(aliveLimit(w.room)).toBe(1);
    steps(w, 200);
    expect([outcome(w), w.h[H.alive], w.h[H.wave]]).toEqual(['running', 1, 1]);
    defeat(w, 1);
    steps(w, 1);
    expect([outcome(w), told(w, EV.cleared).length]).toEqual(['cleared', 1]);
  });
});

describe('a caller', () => {
  /** One that is ready to call, four tiles away from you in a room with nobody else to come. */
  function caller(others = 0): World {
    const w = start([{ foes: [] }], { zone: 2 });
    enterFoe(w, KIND.caller, 65, w.h[H.x]! + 4 * TILE, w.h[H.y]!, 0, 5);
    w.foe.cd[0] = 0;
    for (let n = 0; n < others; n++) enterFoe(w, KIND.swarmer, 10, 2000 + n * 700, 2000, 0, 1);
    w.h[H.aliveMax] = ALIVE_MAX[2];
    return w;
  }
  const { warning } = ARCHETYPES.caller;

  it('opens rifts for three swarmers, for as long as it warns', () => {
    const w = caller();
    while (countRifts(w) === 0) stepWorld(w, 0);
    expect(countRifts(w)).toBe(CALLED);
    steps(w, warning - 1);
    expect([w.h[H.alive], countRifts(w)]).toEqual([1, CALLED]);
    steps(w, 2);
    expect([w.h[H.alive], countRifts(w)]).toEqual([4, 0]);
    // They come for nothing: the wave does not count them.
    expect(w.h[H.pointsLeft]).toBe(0);
    expect(alive(w).map((i) => w.foe.points[i])).toEqual([5, 0, 0, 0]);
  });

  it('calls no more than there is room for', () => {
    const w = caller(ALIVE_MAX[2] - 3);
    while (countRifts(w) === 0) stepWorld(w, 0);
    expect(countRifts(w)).toBe(2);
    const full = caller(ALIVE_MAX[2] - 1);
    steps(full, 60, () => expect(countRifts(full)).toBe(0));
    expect(full.foe.cd[0]).toBe(0);
  });

  it.each([
    ['broken off', (w: World) => stunFoe(w, 0, 20), 1],
    ['defeated', (w: World) => void loseFoeHp(w, 0, 99_999), 0],
  ])('that is %s gets nobody', (_name, stop, left) => {
    const w = caller();
    while (countRifts(w) === 0) stepWorld(w, 0);
    steps(w, 30);
    stop(w);
    expect(countRifts(w)).toBe(0);
    steps(w, 60);
    expect(w.h[H.alive]).toBe(left);
  });

  it('stops calling after a few times, so that a room comes to an end', () => {
    const w = caller();
    let calls = 0;
    steps(w, 6 * 400, () => {
      calls += told(w, EV.warn).filter((kind) => kind === KIND.caller).length;
      for (const i of alive(w)) if (w.foe.kind[i] === KIND.swarmer) loseFoeHp(w, i, 99_999);
    });
    expect(calls).toBe(CALLS_MAX);
  });
});

describe('an elite that falls apart', () => {
  const elite = (over: Partial<Wave['foes'][number]> = {}): Wave => ({
    foes: [{ kind: 'runner', species: 19, hole: 0, elite: 'split', ...over }],
  });

  it('leaves three swarmers, and the room waits for them', () => {
    const w = start([elite()], { kind: 'elite' });
    while (w.h[H.alive] === 0) stepWorld(w, 0);
    expect([w.foe.elite[0], w.foe.hp[0]]).toEqual([ELITE.split, 4 * ARCHETYPES.runner.hp]);
    const place = [w.foe.x[0]!, w.foe.y[0]!];
    defeat(w, 1);
    steps(w, 1);
    expect([outcome(w), w.h[H.alive]]).toEqual(['running', CALLED]);
    expect(alive(w).map((i) => [w.foe.kind[i], w.foe.elite[i]])).toEqual(
      Array(CALLED).fill([KIND.swarmer, 0]),
    );
    expect([w.foe.x[0], w.foe.y[0]]).toEqual(place);
    // Only once.
    steps(w, 30);
    expect(w.h[H.alive]).toBe(CALLED);
    defeat(w, CALLED);
    steps(w, 1);
    expect(outcome(w)).toBe('cleared');
  });

  it('others do not', () => {
    for (const kind of ['swift', 'shield'] as const) {
      const w = start([elite({ elite: kind })], { kind: 'elite' });
      while (w.h[H.alive] === 0) stepWorld(w, 0);
      defeat(w, 1);
      steps(w, 1);
      expect(outcome(w)).toBe('cleared');
    }
  });
});

/* ------------------------------------------------------- the rooms of the game */

/**
 * Whole rooms as `rooms.ts` makes them, with all six kinds of foe, played by somebody who runs
 * about with all attack buttons held and is strong enough to win. They change whenever a number of
 * a foe, a wave or a template does; that is intended, then record them anew:
 * GOLDEN_UPDATE=1 npx ng test --no-watch --include "src/app/game/rift/waves.spec.ts"
 */
const RUNS = (
  [
    [0, 'fight'],
    [2, 'elite'],
    [6, 'fight'],
    [8, 'elite'],
    [10, 'fight'],
    [13, 'fight'],
    [12, 'elite'],
  ] as const
).map(([room, kind]) => ({ name: `room ${room}, ${kind}`, room, kind }));
type Run = (typeof RUNS)[number];

const HOLD_ALL = encodeInput({ angle: 0, moving: false, dodge: false, attacks: 15 });
const STRONG: HeroSpec = { ...TOUGH, mods: { ...TOUGH.mods, damagePct: 300 } };
const LIMIT = 9000;

const inputsOf = ({ name }: Run) =>
  randomLog(name, LIMIT).flatMap(([input, ticks]) => Array<number>(ticks).fill(input | HOLD_ALL));
const begin = ({ name, room, kind }: Run) =>
  createWorld(roomSpec({ room, kind, risk: 0, warnPct: 100 }, name), STRONG, name);

function record(run: Run): Recording {
  const w = begin(run);
  let marks = '';
  for (const input of inputsOf(run)) {
    if (outcome(w) !== 'running') break;
    stepWorld(w, input);
    if (w.h[H.tick]! % MARK_TICKS === 0) marks += hashWorld(w).slice(0, 4);
  }
  return { hash: `${w.h[H.tick]}:${hashWorld(w)}`, marks };
}

const nodeProcess = (
  globalThis as unknown as {
    process?: { env?: Readonly<Record<string, string | undefined>>; cwd?(): string };
  }
).process;
const UPDATE = nodeProcess?.env?.['GOLDEN_UPDATE'] === '1';

describe('recorded rooms', () => {
  const expected = hashesJson as ReplayFile;

  it.runIf(UPDATE)('records them anew (GOLDEN_UPDATE=1)', async () => {
    const specifier = 'node:fs';
    const fs = (await import(/* @vite-ignore */ specifier)) as {
      writeFileSync(path: string, data: string): void;
    };
    const note = 'Generated by waves.spec.ts with GOLDEN_UPDATE=1 — do not edit by hand.';
    const runs = Object.fromEntries(RUNS.map((run) => [run.name, record(run)]));
    fs.writeFileSync(
      `${nodeProcess?.cwd?.() ?? '.'}/src/app/game/rift/waves.hashes.json`,
      `${JSON.stringify({ note, runs }, null, 2)}\n`,
    );
  });

  describe.skipIf(UPDATE)('play as before', () => {
    it.each(RUNS.map((run) => [run.name, run] as const))('%s', (name, run) => {
      const now = record(run);
      const before = expected.runs[name];
      expect(now, `"${name}" ${firstDifference(before, now)}\n`).toEqual(before);
    });

    it('and there is a recording of each', () => {
      expect(Object.keys(expected.runs).sort()).toEqual(RUNS.map((run) => run.name).sort());
    });
  });

  it('are played to the end, against every kind of foe', () => {
    const warned = new Set<number>();
    for (const run of RUNS) {
      const w = begin(run);
      for (const input of inputsOf(run)) {
        stepWorld(w, input);
        for (const kind of told(w, EV.warn)) warned.add(kind!);
        if (outcome(w) !== 'running') break;
      }
      expect([outcome(w), w.h[H.wave], w.h[H.pointsLeft]], run.name).toEqual(['cleared', 3, 0]);
      expect(w.foe.kind.every((kind) => kind === 0)).toBe(true);
    }
    expect([...warned].sort()).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('go on exactly alike in a copy, wherever it is made', () => {
    for (const run of [RUNS[3]!, RUNS[4]!]) {
      const inputs = inputsOf(run);
      const end = record(run).hash;
      const running = begin(run);
      const met = { rifts: 0, warnings: 0, shots: 0 };
      for (let t = 0; outcome(running) === 'running'; t++) {
        if (t % 151 === 0) {
          if (countRifts(running) > 0) met.rifts++;
          if (running.foe.state.includes(2)) met.warnings++;
          if (running.shot.owner.includes(1)) met.shots++;
          const copy = cloneWorld(running);
          expect(hashWorld(copy)).toBe(hashWorld(running));
          for (let later = t; outcome(copy) === 'running'; later++) stepWorld(copy, inputs[later]!);
          expect(`${copy.h[H.tick]}:${hashWorld(copy)}`, `copied at tick ${t}`).toBe(end);
        }
        stepWorld(running, inputs[t]!);
      }
      // In the middle of everything.
      for (const [what, times] of Object.entries(met)) expect(times, what).toBeGreaterThan(0);
    }
  });
});
