import type { Direction } from '../../../game/rpg/rpg-types';
import type { StepResult } from '../rpg.service';
import { RUN_STEP_MS, StepTween } from './motion';

/** The game state a walker moves through. */
export interface MovementWorld {
  /** Walking only happens in the `overworld` phase (not under dialogue, battle, menus …). */
  phase(): string;
  player(): { readonly x: number; readonly y: number } | null;
  face(dir: Direction): void;
  commitStep(dir: Direction): StepResult;
}

/** The held direction and the run modifier. */
export interface MovementInput {
  next(): Direction | null;
  isRunning(): boolean;
}

/** What a renderer adds to a step: poses, sounds, particles. */
export interface MovementHooks {
  /** A step was attempted: the walker now faces `dir`, whether or not it moved. */
  turned?(dir: Direction): void;
  stepped?(from: { x: number; y: number }, to: { x: number; y: number }, hopped: boolean): void;
}

export interface MovementTiming {
  /** Reduced motion: no glide, but the step's duration still passes before the next one. */
  readonly reduced: boolean;
  readonly walkMs: number;
  /** Ledge hops; without it a hop takes as long as any step. */
  readonly hopMs?: number;
}

/** Held direction → face and commit the step → tween; shared by the Pixi and the canvas renderer. */
export class MovementController {
  /** Visual (tweened) position; the logical one lives in the service. */
  readonly tween: StepTween;
  /** The direction that stepped on the stairs; it has to be let go before it counts again. */
  private stairs: Direction | null = null;

  constructor(
    private readonly world: MovementWorld,
    private readonly input: MovementInput,
    private readonly timing: MovementTiming,
    private readonly hooks: MovementHooks = {},
  ) {
    this.tween = new StepTween(timing.reduced);
  }

  /** Put the walker on the player's tile without a step (spawn, warp, map change, resume). */
  snap(): void {
    const p = this.world.player();
    if (p) this.tween.place(p.x, p.y);
  }

  update(now: number): void {
    if (this.stairs && this.input.next() !== this.stairs) this.stairs = null;
    // When a step ends between two frames, the next one starts where it ended: no hitch.
    let start = now;
    if (this.tween.active) {
      this.tween.update(now);
      if (this.tween.active) return;
      start = now - this.tween.endedAt < 50 ? this.tween.endedAt : now;
    }
    if (this.world.phase() !== 'overworld') return;
    const dir = this.input.next();
    if (!dir || dir === this.stairs) return;
    this.world.face(dir);
    const before = this.world.player();
    if (!before) return;
    const res = this.world.commitStep(dir);
    const after = this.world.player();
    if (!after) return;
    this.hooks.turned?.(dir);
    if (res.deeper) this.stairs = dir;
    if (res.warped || res.deeper) {
      // another map, or another floor of the Depths: no glide from the old one
      this.tween.place(after.x, after.y);
    } else if (res.moved) {
      const hopped = !!res.hopped;
      const ms = hopped && this.timing.hopMs ? this.timing.hopMs : this.input.isRunning() ? RUN_STEP_MS : this.timing.walkMs;
      this.tween.start(before.x, before.y, after.x, after.y, ms, start, hopped);
      this.tween.update(now);
      this.hooks.stepped?.(before, after, hopped);
    }
  }
}
