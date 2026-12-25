/** What is left out when frames take too long, in this order. Warnings always stay. */
export const QUALITY = { full: 0, noParticles: 1, noNumbers: 2, fewerPixels: 3 } as const;

/** Slower than 50 frames per second on average is too slow. */
const TOO_SLOW_MS = 20;
/** Frames per judgement: about a second and a half, so one hiccup costs nothing. */
const WINDOW = 90;
/**
 * The first frames say nothing about the device: the browser still translates the code and sends
 * the pictures to the GPU. About three seconds.
 */
const WARM_UP = 180;
/** Longer than this is a pause or a hidden tab, not a slow device. */
const PAUSE_MS = 250;

/** Drawing that takes less, half a frame at 60 Hz, is not what holds the frames up. */
const LIGHT_WORK_MS = 8;
/** An even beat: so many frames of a window are as long as the average, give or take a fifth. */
const EVEN_SHARE = 0.9;
const EVEN_SPREAD = 0.2;
/** Leaving things out was worth it when frames take at most this part of the time before. */
const HELPED = 0.9;
/** After a vain attempt it takes frames this much longer to try again. */
const WORSE = 1.25;

/**
 * Watches the frames and lowers the quality step by step, but only as long as that can help. A
 * screen that shows 30 pictures a second, such as a phone that saves power, is not a slow device:
 * its frames come in an even beat and are drawn in no time. And when all steps together brought no
 * faster frames, they are taken back.
 */
export class QualityGuard {
  level: number = QUALITY.full;
  /** Below 0 while warming up. */
  private frames = -WARM_UP;
  private readonly times = new Float32Array(WINDOW);
  private total = 0;
  private work = 0;
  private limit = TOO_SLOW_MS;
  /** Average frame time when the first thing was left out. */
  private before = 0;
  /** All steps are taken and were worth it. */
  private settled = false;

  /**
   * Another frame, `ms` after the last one; drawing the one before took `drawMs`. True when the
   * level has just changed.
   */
  watch(ms: number, drawMs: number): boolean {
    if (ms > PAUSE_MS || this.settled) return false;
    if (++this.frames <= 0) return false;
    this.times[this.frames - 1] = ms;
    this.total += ms;
    this.work += drawMs;
    if (this.frames < WINDOW) return false;
    const old = this.level;
    this.level = this.judge(this.total / WINDOW, this.work / WINDOW);
    this.frames = this.total = this.work = 0;
    return this.level !== old;
  }

  /** The level that fits a window with these averages. */
  private judge(ms: number, drawMs: number): number {
    const { level } = this;
    const last = level === QUALITY.fewerPixels;
    // The beat of the screen. It may have changed in the middle of the last window.
    const capped = drawMs < LIGHT_WORK_MS && this.isEven(ms);
    const helped = ms <= this.before * HELPED;
    if (level > QUALITY.full && !helped && (capped || last)) {
      this.limit = Math.max(this.limit, ms * WORSE);
      return QUALITY.full;
    }
    this.settled = last;
    if (last || capped || ms <= this.limit) return level;
    if (level === QUALITY.full) this.before = ms;
    return level + 1;
  }

  private isEven(average: number): boolean {
    let near = 0;
    for (const ms of this.times) if (Math.abs(ms - average) <= average * EVEN_SPREAD) near++;
    return near >= WINDOW * EVEN_SHARE;
  }
}
