import {
  crowd,
  emptyRoom,
  fixtureHero,
  fixtureRoom,
  randomLog,
} from '../../../testing/rift-replay';
import { countsCoverage } from '../../../testing/coverage';
import { modsOf } from '../../../testing/rift-build';
import { POKEMON_TYPES } from '../../core/utils/type-chart';
import { claimArea, startFoeArea } from './areas';
import { SOURCE } from './boon-moves';
import { BOON_IDS } from './boons';
import { bossOf } from './bosses';
import { AREA_SHAPE, FOE_STATE, OWNER, SHOT_KIND } from './codes';
import { encodeInput } from './input';
import { ITEM_IDS } from './items';
import { roomSpec } from './rooms';
import { fireFoeShot, fireShot } from './shots';
import type { HeroSpec, RiftMove, RoomSpec } from './types';
import { AREA_CAP, FOE_CAP, H, SHOT_CAP, createWorld, stepWorld, type World } from './world';

/**
 * What a tick costs with the 80 foes the engine is built for: time and memory. `npm run test:cost`
 * judges the budget. Under coverage a tick is about ten times slower and shares the computer with
 * all the other specs, so there the limit only catches a tick that got out of hand.
 */
const FOES = 80;
const WARM_UP = 2000;
/** Milliseconds per tick; the budget of the contract for a computer that runs the tests. */
const LIMIT = 1;
const LIMIT_WITH_COVERAGE = 4;

function crowded(room: RoomSpec): World {
  const w = createWorld(room, fixtureHero(), 'cost');
  crowd(w, FOES);
  return w;
}

/** One input per tick. */
const pressed = Int32Array.from(
  randomLog('cost', WARM_UP).flatMap(([input, ticks]) => Array<number>(ticks).fill(input)),
);

/** The dearest attacks: electric ones jump, dark ones ask who winds up, fans fill the pool. */
function fighter(): HeroSpec {
  const attack = (type: RiftMove['type'], shape: RiftMove['shape']): RiftMove => ({
    ...fixtureHero().moves[0]!,
    type,
    shape,
    drain: 50,
    recoil: 33,
    ailment: { id: 'burn', chance: 50 },
  });
  return fixtureHero({
    moves: [
      attack('electric', 'patch'),
      attack('dark', 'ring'),
      attack('bug', 'fan'),
      attack('ice', 'lane'),
    ],
  });
}

/** All four attacks held on top of the way somebody walks. */
const fighting = pressed.map(
  (input) => input | encodeInput({ angle: 0, moving: false, dodge: false, attacks: 15 }),
);

/**
 * Keeps both pools full and everybody on their feet. An eighth of the shots and half of the areas
 * are yours; your patches hit on every tenth tick here, more often than in the game.
 */
function refill(w: World): void {
  const { h, foe, area, shot } = w;
  h[H.hp] = h[H.maxHp]!;
  for (let i = 0; i < FOE_CAP; i++) if (foe.kind[i] !== 0) foe.hp[i] = 5000;
  for (let i = 0; i < SHOT_CAP; i++) {
    if (shot.kind[i] !== 0) continue;
    const from = i % FOES;
    if (i % 8 === 0) fireShot(w, 2, SHOT_KIND.lead, i * 37, 400, from, 1);
    else fireFoeShot(w, from, i * 37, 85, 50, 1 + (i % POKEMON_TYPES.length));
  }
  for (let i = 0; i < AREA_CAP; i++) {
    if (area.shape[i] !== 0) continue;
    const from = i % FOES;
    const [x, y] = [foe.x[from]!, foe.y[from]!];
    if (i % 2) {
      startFoeArea(w, from, 1 + (i % 4), x, y, i * 5, 3000, 40, 40, 60, 1 + (i % 18));
      continue;
    }
    const own = claimArea(w, AREA_SHAPE.circle);
    area.source[own] = i % 4;
    area.x[own] = x;
    area.y[own] = y;
    area.a[own] = 1229;
    area.active[own] = 60 + i;
    area.every[own] = 10;
    area.power[own] = 250;
    area.type[own] = 1;
  }
}

/** One tick of a fight that never ends. */
const fightTick =
  (w: World) =>
  (t: number): void => {
    refill(w);
    stepWorld(w, fighting[t]!);
  };

function battle(room: RoomSpec): World {
  const w = createWorld(room, fighter(), 'cost');
  crowd(w, FOES);
  return w;
}

/**
 * The foes of the game: all six kinds think, attack and call, and whoever falls is replaced. The
 * wave is empty, but because there is one the room is no stage, and so many places are free that
 * callers find room.
 */
function thinking(): World {
  const room: RoomSpec = { ...fixtureRoom(), zone: 2, waves: [{ foes: [] }] };
  const w = createWorld(room, fighter(), 'cost');
  crowd(w, FOES);
  w.h[H.aliveMax] = FOE_CAP;
  for (let i = 0; i < FOES; i++) w.foe.kind[i] = 1 + (i % 6);
  return w;
}

/** The same with all boons, sets and items at once, far more than anybody can hold. */
function gifted(): World {
  const plain = thinking();
  const hero = { ...fighter(), mods: modsOf(BOON_IDS, ITEM_IDS, 2) };
  const w = createWorld(plain.room, hero, 'cost');
  crowd(w, FOES);
  w.h[H.aliveMax] = FOE_CAP;
  for (let i = 0; i < FOES; i++) w.foe.kind[i] = 1 + (i % 6);
  return w;
}

/**
 * As {@link restore}, but every third tick one foe has nearly fallen while it burns and is frozen,
 * and its place is taken again: so bursts and shatters are measured too.
 */
function restoreGifted(w: World): void {
  const { h, foe } = w;
  for (let i = 0; i < FOES; i++) {
    if (foe.kind[i] !== 0) continue;
    foe.kind[i] = 1 + (i % 6);
    foe.shield[i] = 0;
    h[H.alive] = h[H.alive]! + 1;
  }
  restore(w);
  // Rolls whenever it can, and the shield breaks at once.
  h[H.shield] = Math.min(h[H.shield]!, 1);
  const tick = h[H.tick]!;
  if (tick % 3 !== 0) return;
  const i = tick % FOES;
  foe.hp[i] = 1;
  foe.burnT[i] = foe.freezeT[i] = 60;
}

const giftTick =
  (w: World) =>
  (t: number): void => {
    restoreGifted(w);
    stepWorld(w, fighting[t]!);
  };

/** Nobody ever falls, and called ones go again, so that there is always somebody to call. */
function restore({ h, foe }: World): void {
  h[H.hp] = h[H.maxHp]!;
  for (let i = 0; i < FOE_CAP; i++) {
    if (foe.kind[i] === 0) continue;
    foe.hp[i] = 5000;
    foe.step[i] = 0;
    // Six times as many attacks as in the game.
    foe.cd[i] = Math.min(foe.cd[i]!, foe.t[i]! + 20);
    if (i < FOES) continue;
    foe.kind[i] = 0;
    h[H.alive] = h[H.alive]! - 1;
  }
}

/** A boss room with every gift, where the boss attacks all the time and never falls. */
function bossFight(zone: 0 | 1 | 2): World {
  const room = roomSpec({ room: zone * 5 + 4, kind: 'boss', risk: 5, warnPct: 85 }, 'cost');
  const hero = { ...fighter(), mods: modsOf(BOON_IDS, ITEM_IDS, 2) };
  return createWorld(room, hero, 'cost');
}

function restoreBoss(w: World): void {
  const { h, foe } = w;
  h[H.hp] = h[H.maxHp]!;
  const i = bossOf(w);
  if (i < 0) return;
  foe.hp[i] = 5000;
  // Only the walk between two patterns is left out.
  foe.cd[i] = Math.min(foe.cd[i]!, 5);
}

const bossTick =
  (w: World) =>
  (t: number): void => {
    restoreBoss(w);
    stepWorld(w, fighting[t]!);
  };

const thinkTick =
  (w: World) =>
  (t: number): void => {
    restore(w);
    stepWorld(w, fighting[t]!);
  };

describe('the cost of a tick', () => {
  it.each([
    ['open room', emptyRoom(21, 21)],
    ['room with pillars', fixtureRoom()],
  ])('stays below 1 ms with 80 foes (%s)', (name, room) => {
    const w = crowded(room);
    for (const input of pressed) stepWorld(w, input);
    expectQuick(name, w, pressed);
  });

  it('stays below 1 ms with 80 foes and full pools', () => {
    const w = battle(fixtureRoom());
    const tick = fightTick(w);
    for (let t = 0; t < WARM_UP; t++) tick(t);
    const full = w.shot.kind.filter(Boolean).length + w.area.shape.filter(Boolean).length;
    expect(full).toBeGreaterThan((SHOT_CAP + AREA_CAP) * 0.75);
    expect(w.h[H.alive]).toBe(FOES);
    expectQuick('full pools', w, fighting, refill);
  });

  it('stays below 1 ms with 80 foes that think and attack', () => {
    const w = thinking();
    const tick = thinkTick(w);
    const seen = new Set<number>();
    for (let t = 0; t < WARM_UP; t++) {
      tick(t);
      for (let i = 0; i < FOES; i++) {
        if (w.foe.state[i] === FOE_STATE.warning) seen.add(w.foe.kind[i]!);
      }
    }
    // Everybody has had a turn, so all of it is measured.
    expect([...seen].sort()).toEqual([1, 2, 3, 4, 5, 6]);
    expect(w.h[H.alive]).toBeGreaterThanOrEqual(FOES);
    expectQuick('thinking', w, fighting, restore);
  });

  it('stays below 1 ms with 80 foes and every boon, set and item', () => {
    const w = gifted();
    const tick = giftTick(w);
    const seen = new Set<number>();
    for (let t = 0; t < WARM_UP; t++) {
      tick(t);
      const { shape, owner, source } = w.area;
      for (let i = 0; i < AREA_CAP; i++) {
        if (shape[i] !== 0 && owner[i] === OWNER.hero) seen.add(source[i]!);
      }
    }
    for (const [name, source] of Object.entries(SOURCE)) expect(seen.has(source), name).toBe(true);
    expectQuick('all gifts', w, fighting, restoreGifted);
  });

  it.each([0, 1, 2] as const)('stays below 1 ms with a boss (zone index %i)', (zone) => {
    const w = bossFight(zone);
    const tick = bossTick(w);
    const seen = new Set<number>();
    for (let t = 0; t < WARM_UP; t++) {
      tick(t);
      const i = bossOf(w);
      if (i >= 0 && w.foe.pattern[i] !== 0) seen.add(w.foe.pattern[i]!);
    }
    // All of its attacks in the second phase.
    expect(seen.size).toBe([3, 3, 4][zone]!);
    expectQuick(`boss of zone index ${zone}`, w, fighting, restoreBoss);
  });

  /** Plays in small batches. What `prepare` does before every tick is not counted. */
  function expectQuick(
    name: string,
    w: World,
    inputs: Int32Array,
    prepare?: (w: World) => void,
  ): void {
    const batches = 101;
    const batch = 20;
    const measure = (): number => {
      const times: number[] = [];
      for (let b = 0; b < batches; b++) {
        let spent = 0;
        for (let t = 0; t < batch; t++) {
          prepare?.(w);
          const from = performance.now();
          stepWorld(w, inputs[(b * batch + t) % WARM_UP]!);
          spent += performance.now() - from;
        }
        times.push(spent / batch);
      }
      return times.sort((a, b) => a - b)[batches >> 1]!;
    };
    const limit = countsCoverage() ? LIMIT_WITH_COVERAGE : LIMIT;
    let median = measure();
    // Other programs can only make it slower, so a slow result gets two more chances.
    for (let more = 0; more < 2 && median >= limit; more++) median = Math.min(median, measure());
    console.log(`Rift tick, ${name}: median ${median.toFixed(4)} ms`);
    expect(median).toBeLessThan(limit);
  }

  it('is no memory at all while you walk', () => {
    const w = crowded(fixtureRoom());
    expectNoMemory('walking', (t) => stepWorld(w, pressed[t]!), 1, 400);
  });

  // While coverage is counted, the engine optimises less, and then the fractions inside `SeededRng`
  // are put into memory, 16 bytes each. A fight asks for many, so there it would show memory that is
  // neither the rules' nor used in the game.
  it.skipIf(countsCoverage())('is no memory at all in a fight with full pools', () => {
    const w = battle(fixtureRoom());
    // Longer, until the rare paths are optimised too, and so that rare memory shows.
    expectNoMemory('fighting', fightTick(w), 5, 1600);
  });

  it.skipIf(countsCoverage())('is no memory at all for foes that think and attack', () => {
    const w = thinking();
    expectNoMemory('thinking', thinkTick(w), 5, 1600);
  });

  it.skipIf(countsCoverage())('is no memory at all with every boon, set and item', () => {
    expectNoMemory('all gifts', giftTick(gifted()), 5, 1600);
  });

  it.skipIf(countsCoverage())('is no memory at all with a boss', () => {
    for (const zone of [0, 1, 2] as const) {
      expectNoMemory(`boss of zone index ${zone}`, bossTick(bossFight(zone)), 5, 1600);
    }
  });

  /** `warmUps`: how often all inputs are played before `ticks` ticks count. */
  function expectNoMemory(
    name: string,
    tick: (t: number) => void,
    warmUps: number,
    ticks: number,
  ): void {
    const { without, withObject } = memoryPerTick(name, tick, warmUps, ticks);
    // The measurement itself is tested too: one small object per tick must show.
    expect(withObject).toBeGreaterThan(15);
    // Low enough to notice even a single object per dodge.
    expect(without).toBeLessThan(0.25);
  }

  /** Bytes per tick. */
  function memoryPerTick(name: string, tick: (t: number) => void, warmUps: number, ticks: number) {
    const { process } = globalThis as unknown as {
      process: { memoryUsage(): { heapUsed: number } };
    };
    for (let t = 0; t < warmUps * WARM_UP; t++) tick(t % WARM_UP);
    let kept: unknown = null;
    /** Bytes. The least of many tries, because the engine itself uses memory now and then. */
    const bytes = (work: () => void): number => {
      let least = Infinity;
      for (let attempt = 0; attempt < 10; attempt++) {
        const before = process.memoryUsage().heapUsed;
        work();
        const used = process.memoryUsage().heapUsed - before;
        // Less than before: the memory was cleaned up in between, which says nothing.
        if (used >= 0) least = Math.min(least, used);
      }
      return least;
    };
    const run = (objects: boolean) => () => {
      for (let t = 0; t < ticks; t++) {
        tick(t);
        if (objects) kept = { tick: t, first: kept === null };
      }
    };
    const reading = bytes(() => undefined);
    const withObject = (bytes(run(true)) - reading) / ticks;
    const without = (bytes(run(false)) - reading) / ticks;
    console.log(
      `Rift tick, ${name}: ${without.toFixed(2)} bytes, with an object ${withObject.toFixed(2)}`,
    );
    return { without, withObject };
  }
});
