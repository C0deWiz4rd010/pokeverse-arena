/**
 * Turns frames of any length into simulation ticks of 1/60 s. The simulation only ever sees whole
 * ticks, so a run ends the same on a 30, 60 or 144 Hz screen.
 */
import { TICK_RATE } from '../../game/rift/fixed';
import { stepWorld, type World } from '../../game/rift/world';

/** Ticks one frame may run at most; a slower device gets slow motion instead of a jump. */
export const MAX_TICKS = 4;

/** Percent milliseconds per tick: with a tempo of 70, 10 ms of a frame count as 700. */
const TICK_COST = (1000 / TICK_RATE) * 100;
/** Frame times add up with tiny errors, which must not cost a tick at exactly 60 Hz. */
const EPSILON = 1e-6 * TICK_COST;

/** Collects time and says how many ticks are due. */
export class FixedStep {
  private saved = 0;

  /** Ticks to run for a frame of `ms` milliseconds. `tempo` is a percentage. */
  take(ms: number, tempo: number): number {
    this.saved += Math.max(0, ms) * tempo;
    const due = Math.floor((this.saved + EPSILON) / TICK_COST);
    // What a frame cannot catch up on is dropped; only the part of a tick is kept.
    this.saved = Math.max(0, this.saved - due * TICK_COST);
    return Math.min(due, MAX_TICKS);
  }

  /** How far the next tick has come, 0 to 1: the picture is drawn between the last two. */
  get alpha(): number {
    return Math.min(1, this.saved / TICK_COST);
  }
}

/** Why the game stands still. It goes on when none is left. */
export type HoldReason = 'hidden' | 'blur' | 'context' | 'pause';

export interface RiftLoopHost {
  /** The input of the next tick. */
  input(): number;
  /** After every single tick: `stepWorld` starts the list of events anew each time. */
  ticked(w: World): void;
  draw(w: World, alpha: number): void;
  /** The game stopped or goes on. */
  held?(held: boolean): void;
}

/** Listens to how long ticks and pictures take; see `tools/perf-rift.mjs`. */
export interface FrameMeter {
  frame(ticks: number, tickMs: number, drawMs: number): void;
}

/** Runs one world in the rhythm of the screen and stops while nobody can see or steer it. */
export class RiftLoop {
  /** Percent; an assist. Slows the clock down, never the rules. */
  tempo = 100;
  meter: FrameMeter | null = null;

  private world: World | null = null;
  private clock = new FixedStep();
  private readonly holds = new Set<HoldReason>();
  private frame = 0;
  /** Time of the last frame; null right after a start, so a pause never counts as time. */
  private last: number | null = null;

  constructor(private readonly host: RiftLoopHost) {
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('focus', this.onFocus);
    document.addEventListener('visibilitychange', this.onVisibility);
    if (document.hidden) this.holds.add('hidden');
  }

  /** Runs this world from now on; a reason to stand still stays one. */
  start(world: World): void {
    this.world = world;
    this.clock = new FixedStep();
    this.last = null;
    this.sync();
  }

  /** Until the next start there is nothing to run. */
  stop(): void {
    this.world = null;
    this.sync();
  }

  /** For good. */
  destroy(): void {
    this.world = null;
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('focus', this.onFocus);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.sync();
  }

  /** Stops for a reason, or takes the reason back. */
  hold(reason: HoldReason, on: boolean): void {
    if (this.holds.has(reason) === on) return;
    const before = this.holds.size > 0;
    if (on) this.holds.add(reason);
    else this.holds.delete(reason);
    const held = this.holds.size > 0;
    if (held !== before) this.host.held?.(held);
    this.sync();
  }

  get running(): boolean {
    return this.frame !== 0;
  }

  /** One frame that took `ms` milliseconds: ticks, then the picture. */
  advance(ms: number): void {
    const { world, host, meter } = this;
    if (!world) return;
    const ticks = this.clock.take(ms, this.tempo);
    const start = meter ? performance.now() : 0;
    for (let t = 0; t < ticks; t++) {
      stepWorld(world, host.input());
      host.ticked(world);
    }
    const between = meter ? performance.now() : 0;
    host.draw(world, this.clock.alpha);
    meter?.frame(ticks, between - start, performance.now() - between);
  }

  private sync(): void {
    const run = !!this.world && this.holds.size === 0;
    if (run && !this.frame) {
      this.last = null;
      this.frame = requestAnimationFrame(this.onFrame);
    } else if (!run && this.frame) {
      cancelAnimationFrame(this.frame);
      this.frame = 0;
    }
  }

  private readonly onFrame = (now: number): void => {
    this.frame = requestAnimationFrame(this.onFrame);
    const ms = this.last === null ? 0 : now - this.last;
    this.last = now;
    this.advance(ms);
  };

  private readonly onBlur = (): void => this.hold('blur', true);
  private readonly onFocus = (): void => this.hold('blur', false);
  private readonly onVisibility = (): void => this.hold('hidden', document.hidden);
}
