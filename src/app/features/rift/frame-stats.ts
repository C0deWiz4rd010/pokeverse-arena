/** Numbers for `tools/perf-rift.mjs`: collected only when the address asks for them (`?probe=1`). */
import type { FrameMeter } from './rift-loop';

/** Seconds of 144 Hz that fit; older frames are overwritten. */
const KEEP = 60 * 144;

export class FrameStats implements FrameMeter {
  /** Three numbers per frame: ticks, milliseconds for them, milliseconds for the picture. */
  private readonly data = new Float32Array(KEEP * 3);
  private count = 0;

  frame(ticks: number, tickMs: number, drawMs: number): void {
    const at = (this.count++ % KEEP) * 3;
    this.data[at] = ticks;
    this.data[at + 1] = tickMs;
    this.data[at + 2] = drawMs;
  }

  reset(): void {
    this.count = 0;
  }

  /** What was measured since the last reset. */
  report(): { frames: number; ticks: number; simMsPerTick: number; drawMsPerFrame: number } {
    const frames = Math.min(this.count, KEEP);
    let ticks = 0;
    let sim = 0;
    let draw = 0;
    for (let i = 0; i < frames; i++) {
      ticks += this.data[i * 3]!;
      sim += this.data[i * 3 + 1]!;
      draw += this.data[i * 3 + 2]!;
    }
    return {
      frames,
      ticks,
      simMsPerTick: ticks ? sim / ticks : 0,
      drawMsPerFrame: frames ? draw / frames : 0,
    };
  }
}

declare global {
  interface Window {
    /** Only with `?probe=1`. */
    riftStats?: FrameStats;
  }
}
