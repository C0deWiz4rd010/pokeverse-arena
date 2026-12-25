import { QUALITY, QualityGuard } from './quality';

/** Milliseconds for drawing: hardly any, and so many that a frame at 60 Hz is not enough. */
const LIGHT = 3;
const HEAVY = 20;
const WINDOW = 90;

describe('QualityGuard', () => {
  /** Feeds frames of these lengths in turn and says how often the level changed. */
  const feed = (guard: QualityGuard, ms: number | number[], frames: number, drawMs = HEAVY) => {
    const beat = [ms].flat();
    return Array.from({ length: frames }, (_, i) =>
      guard.watch(beat[i % beat.length]!, drawMs),
    ).filter(Boolean).length;
  };

  const warm = () => {
    const guard = new QualityGuard();
    feed(guard, 16.7, 180);
    return guard;
  };

  it('forgives a slow start, once', () => {
    const guard = new QualityGuard();
    expect(feed(guard, 60, 180)).toBe(0);
    expect(feed(guard, 16.7, WINDOW)).toBe(0);
    expect(feed(guard, 60, WINDOW)).toBe(1);
  });

  it('leaves out one thing after the other while it stays slow, and keeps it so if that helps', () => {
    const guard = warm();
    expect(feed(guard, 40, WINDOW)).toBe(1);
    expect(guard.level).toBe(QUALITY.noParticles);
    expect(feed(guard, 36, WINDOW)).toBe(1);
    expect(feed(guard, 32, WINDOW)).toBe(1);
    expect(guard.level).toBe(QUALITY.fewerPixels);
    expect(feed(guard, 25, 900)).toBe(0);
    expect(feed(guard, 50, 900)).toBe(0);
    expect(guard.level).toBe(QUALITY.fewerPixels);
  });

  it('stops as soon as it is fast enough', () => {
    const guard = warm();
    feed(guard, 25, WINDOW);
    expect(feed(guard, 16.7, 900)).toBe(0);
    expect(guard.level).toBe(QUALITY.noParticles);
  });

  it('keeps everything at 60 Hz, with a hiccup and after a pause', () => {
    const guard = warm();
    feed(guard, 16.7, 80);
    guard.watch(200, HEAVY);
    guard.watch(60_000, HEAVY);
    feed(guard, 16.7, 500);
    expect(guard.level).toBe(QUALITY.full);
  });

  it.each([1000 / 30, 1000 / 40, 1000 / 24])(
    'keeps everything on a screen that shows a picture every %d ms',
    (ms) => {
      const guard = new QualityGuard();
      const jitter = [ms - 2, ms + 2, ms, ms + 1, ms - 1];
      expect(feed(guard, jitter, 3000, LIGHT)).toBe(0);
      expect(guard.level).toBe(QUALITY.full);
    },
  );

  it('is not fooled by an even beat when drawing is what takes the time', () => {
    expect(feed(warm(), 1000 / 30, WINDOW)).toBe(1);
  });

  it('lowers the quality when frames come unevenly, however little the processor has to do', () => {
    expect(feed(warm(), [16.7, 33.3], WINDOW, LIGHT)).toBe(1);
  });

  it('takes a step back when the screen turned out to be limited', () => {
    const guard = warm();
    // The phone starts to save power in the middle of a window.
    feed(guard, 16.7, 40, LIGHT);
    expect(feed(guard, 1000 / 30, 50, LIGHT)).toBe(1);
    expect(feed(guard, 1000 / 30, 2000, LIGHT)).toBe(1);
    expect(guard.level).toBe(QUALITY.full);
  });

  it('takes everything back when it was in vain, and tries again only when it gets worse', () => {
    const guard = warm();
    expect(feed(guard, 30, 4 * WINDOW)).toBe(4);
    expect(guard.level).toBe(QUALITY.full);
    expect(feed(guard, 34, 2000)).toBe(0);
    expect(feed(guard, 45, WINDOW)).toBe(1);
    expect(guard.level).toBe(QUALITY.noParticles);
  });
});
