import {
  crowd,
  emptyRoom,
  fixtureHero,
  fixtureRoom,
  randomLog,
} from '../../../testing/rift-replay';
import type { RoomSpec } from './types';
import { createWorld, stepWorld, type World } from './world';

/**
 * What a tick costs with the 80 foes the engine is built for: time and memory. `npm run verify`
 * runs this with coverage, which makes a tick about ten times slower; the limits hold there too.
 */
const FOES = 80;
const WARM_UP = 2000;
/** Milliseconds per tick; the budget of the contract for a computer that runs the tests. */
const LIMIT = 1;

function crowded(room: RoomSpec): World {
  const w = createWorld(room, fixtureHero(), 'cost');
  crowd(w, FOES);
  return w;
}

/** One input per tick. */
const pressed = Int32Array.from(
  randomLog('cost', WARM_UP).flatMap(([input, ticks]) => Array<number>(ticks).fill(input)),
);

describe('the cost of a tick', () => {
  it.each([
    ['open room', emptyRoom(21, 21)],
    ['room with pillars', fixtureRoom()],
  ])('stays below 1 ms with 80 foes (%s)', (name, room) => {
    const w = crowded(room);
    for (const input of pressed) stepWorld(w, input);
    const batches = 101;
    const batch = 20;
    const measure = (): number => {
      const times: number[] = [];
      for (let b = 0; b < batches; b++) {
        const from = performance.now();
        for (let t = 0; t < batch; t++) stepWorld(w, pressed[(b * batch + t) % WARM_UP]!);
        times.push((performance.now() - from) / batch);
      }
      return times.sort((a, b) => a - b)[batches >> 1]!;
    };
    let median = measure();
    // Other programs can only make it slower, so a slow result gets two more chances.
    for (let more = 0; more < 2 && median >= LIMIT; more++) median = Math.min(median, measure());
    console.log(`Rift tick, 80 foes, ${name}: median ${median.toFixed(4)} ms`);
    expect(median).toBeLessThan(LIMIT);
  });

  it('is no memory at all', () => {
    const { process } = globalThis as unknown as {
      process: { memoryUsage(): { heapUsed: number } };
    };
    const w = crowded(fixtureRoom());
    for (const input of pressed) stepWorld(w, input);
    const ticks = 400;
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
        stepWorld(w, pressed[t]!);
        if (objects) kept = { tick: t, first: kept === null };
      }
    };
    const reading = bytes(() => undefined);
    // The measurement itself is tested too: one small object per tick must show.
    const withObject = (bytes(run(true)) - reading) / ticks;
    const without = (bytes(run(false)) - reading) / ticks;
    console.log(
      `Rift tick, 80 foes: ${without.toFixed(2)} bytes, with an object ${withObject.toFixed(2)}`,
    );
    expect(withObject).toBeGreaterThan(15);
    // Low enough to notice even a single object per dodge.
    expect(without).toBeLessThan(0.25);
  });
});
