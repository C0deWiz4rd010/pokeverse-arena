import { crowd, fixtureHero, fixtureRoom, randomLog } from '../../../testing/rift-replay';
import { createWorld, hashWorld, stepWorld, type World } from '../../game/rift/world';
import { FixedStep, MAX_TICKS, RiftLoop, type RiftLoopHost } from './rift-loop';

const TICKS = 900;
/** One input per tick, whoever asks and whenever. */
const inputs = randomLog('loop', TICKS).flatMap(([input, ticks]) =>
  Array<number>(ticks).fill(input),
);

function world(): World {
  const w = createWorld(fixtureRoom(), fixtureHero(), 'loop');
  crowd(w, 30);
  return w;
}

/** A loop that never asks the browser for frames by itself. */
function setup(host: Partial<RiftLoopHost> = {}) {
  vi.stubGlobal('requestAnimationFrame', vi.fn().mockReturnValue(7));
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  const draw = vi.fn<RiftLoopHost['draw']>();
  const held = vi.fn<(held: boolean) => void>();
  const loop = new RiftLoop({ input: () => 0, ticked: () => undefined, draw, held, ...host });
  loops.push(loop);
  return { loop, draw, held };
}
const loops: RiftLoop[] = [];
afterEach(() => loops.splice(0).forEach((loop) => loop.destroy()));

/** Feeds frames until exactly {@link TICKS} ticks have run; the hash is taken after the last. */
function play(frames: (n: number) => number, tempo: (n: number) => number = () => 100) {
  const w = world();
  let ticks = 0;
  let hash = '';
  const { loop } = setup({
    input: () => inputs[ticks % TICKS]!,
    ticked: (now) => {
      if (++ticks === TICKS) hash = hashWorld(now);
    },
  });
  loop.start(w);
  let time = 0;
  for (let n = 0; ticks < TICKS; n++) {
    const ms = frames(n);
    loop.tempo = tempo(n);
    time += ms;
    loop.advance(ms);
  }
  return { hash, time };
}

describe('FixedStep', () => {
  it('gives one tick per frame at exactly 60 Hz, for ten minutes', () => {
    const clock = new FixedStep();
    for (let frame = 0; frame < 36_000; frame++) {
      const ticks = clock.take(1000 / 60, 100);
      if (ticks !== 1) throw new Error(`${ticks} ticks in frame ${frame}`);
    }
  });

  it('keeps what is left of a tick', () => {
    const clock = new FixedStep();
    expect(clock.take(10, 100)).toBe(0);
    expect(clock.alpha).toBeCloseTo(0.6);
    expect(clock.take(10, 100)).toBe(1);
    expect(clock.alpha).toBeCloseTo(0.2);
  });

  it('never catches up more than four ticks and forgets the rest', () => {
    const clock = new FixedStep();
    expect(clock.take(5000, 100)).toBe(MAX_TICKS);
    expect(clock.take(0, 100)).toBe(0);
    expect(clock.alpha).toBeLessThan(1);
  });

  it('runs slower with a tempo and not backwards with a wrong clock', () => {
    const clock = new FixedStep();
    let ticks = 0;
    for (let frame = 0; frame < 600; frame++) ticks += clock.take(1000 / 60, 70);
    expect(ticks).toBe(420);
    expect(clock.take(-100, 100)).toBe(0);
    expect(clock.alpha).toBeGreaterThanOrEqual(0);
  });
});

describe('the same run on every screen', () => {
  /** The ticks alone, without any clock. */
  const reference = () => {
    const w = world();
    for (const input of inputs) stepWorld(w, input);
    return hashWorld(w);
  };

  it.each([
    ['30 Hz', () => 1000 / 30],
    ['60 Hz', () => 1000 / 60],
    ['144 Hz', () => 1000 / 144],
    ['a stuttering screen', (n: number) => [3, 41, 16, 0, 25, 120, 7][n % 7]!],
  ])('%s', (_name, frames) => {
    const { hash } = play(frames);
    expect(hash).toMatch(/^[0-9a-f]{8}$/);
    expect(hash).toBe(reference());
  });

  it.each([85, 70])('takes longer with a tempo of %i but ends the same', (tempo) => {
    const slow = play(
      () => 1000 / 60,
      () => tempo,
    );
    expect(slow.hash).toBe(reference());
    expect(slow.time / ((TICKS * 1000) / 60)).toBeCloseTo(100 / tempo, 1);
  });

  it('ends the same when the tempo is changed in the middle of it, again and again', () => {
    const often = play(
      () => 1000 / 60,
      (n) => [100, 70, 85][Math.floor(n / 40) % 3]!,
    );
    expect(often.hash).toBe(reference());
  });
});

describe('RiftLoop', () => {
  it('reports every single tick and draws once per frame', () => {
    const seen: number[] = [];
    const { loop, draw } = setup({ ticked: (w) => seen.push(w.h[0]!) });
    loop.advance(100);
    expect(draw).not.toHaveBeenCalled();
    const w = world();
    loop.start(w);
    loop.advance(50);
    expect(seen).toEqual([1, 2, 3]);
    expect(draw).toHaveBeenCalledTimes(1);
    expect(draw.mock.calls[0]![0]).toBe(w);
    expect(draw.mock.calls[0]![1]).toBeCloseTo(0);
  });

  it('counts the time between the frames of the browser, but none before the first', () => {
    const { loop, draw } = setup();
    const w = world();
    loop.start(w);
    const frame = () => vi.mocked(requestAnimationFrame).mock.lastCall![0];
    frame()(5000);
    expect(w.h[0]).toBe(0);
    frame()(5034);
    expect(w.h[0]).toBe(2);
    expect(draw).toHaveBeenCalledTimes(2);
  });

  it('stands still while the window is not in front, and a pause is no time', () => {
    const { loop, held } = setup();
    const w = world();
    loop.start(w);
    expect(loop.running).toBe(true);
    vi.mocked(requestAnimationFrame).mock.lastCall![0](1000);
    window.dispatchEvent(new Event('blur'));
    expect(loop.running).toBe(false);
    expect(cancelAnimationFrame).toHaveBeenCalled();
    window.dispatchEvent(new Event('focus'));
    expect(loop.running).toBe(true);
    vi.mocked(requestAnimationFrame).mock.lastCall![0](90_000);
    expect(w.h[0]).toBe(0);
    expect(held.mock.calls).toEqual([[true], [false]]);
  });

  it('goes on only when the last reason to stand still is gone', () => {
    const { loop, held } = setup();
    loop.start(world());
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    loop.hold('context', true);
    loop.hold('context', true);
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(loop.running).toBe(false);
    loop.hold('context', false);
    expect(loop.running).toBe(true);
    expect(held).toHaveBeenCalledTimes(2);
  });

  it('waits when it is started in a hidden tab', () => {
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    const { loop } = setup();
    loop.start(world());
    expect(loop.running).toBe(false);
  });

  it('starts no second row of frames for a new world', () => {
    const { loop } = setup();
    loop.start(world());
    loop.start(world());
    expect(requestAnimationFrame).toHaveBeenCalledTimes(1);
  });

  it('lets go of everything in the end', () => {
    const { loop, draw, held } = setup();
    loop.start(world());
    loop.destroy();
    expect(loop.running).toBe(false);
    window.dispatchEvent(new Event('blur'));
    loop.advance(100);
    expect(draw).not.toHaveBeenCalled();
    expect(held).not.toHaveBeenCalled();
  });

  it('tells a listener how long ticks and picture took', () => {
    const { loop } = setup();
    const frame = vi.fn<(ticks: number, tickMs: number, drawMs: number) => void>();
    loop.meter = { frame };
    loop.start(world());
    loop.advance(50);
    const [ticks, tickMs, drawMs] = frame.mock.calls[0]!;
    expect(ticks).toBe(3);
    expect(tickMs).toBeGreaterThanOrEqual(0);
    expect(drawMs).toBeGreaterThanOrEqual(0);
  });
});
