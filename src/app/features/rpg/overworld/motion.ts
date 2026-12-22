/** Grid-step timing and field sizing shared by the canvas and the Pixi renderer. */

export const RUN_STEP_MS = 95;
export const HOP_STEP_MS = 260;

/**
 * One grid step. The duration is also the pause before the next step may start, so it stays
 * in place with reduced motion — only the glide between the tiles is dropped.
 */
export class StepTween {
  /** Visual position in tiles. */
  x = 0;
  y = 0;
  /** Progress 0…1 of the current step. */
  t = 1;
  active = false;
  hopped = false;
  private fromX = 0;
  private fromY = 0;
  private toX = 0;
  private toY = 0;
  private start_ = 0;
  private duration = 0;

  constructor(private readonly reduced: boolean) {}

  /** Jump to a tile without a step (spawn, warp, map rebuild). */
  place(x: number, y: number): void {
    this.x = this.toX = x;
    this.y = this.toY = y;
    this.active = false;
  }

  start(fromX: number, fromY: number, toX: number, toY: number, ms: number, now: number, hopped = false): void {
    this.fromX = this.reduced ? toX : fromX;
    this.fromY = this.reduced ? toY : fromY;
    this.toX = toX;
    this.toY = toY;
    this.x = this.fromX;
    this.y = this.fromY;
    this.start_ = now;
    this.duration = ms;
    this.hopped = hopped;
    this.t = 0;
    this.active = true;
  }

  /** When the current (or last) step is over. */
  get endedAt(): number {
    return this.start_ + this.duration;
  }

  update(now: number): void {
    if (!this.active) return;
    this.t = Math.min(1, (now - this.start_) / this.duration);
    this.x = this.fromX + (this.toX - this.fromX) * this.t;
    this.y = this.fromY + (this.toY - this.fromY) * this.t;
    if (this.t >= 1) this.active = false;
  }
}

/** Height of the map view; on short (landscape phone) screens it must not exceed the screen. */
export function fieldHeight(width: number, viewportHeight: number): number {
  const ideal = Math.max(360, Math.min(560, Math.round(width * 0.62)));
  return viewportHeight < 520 ? Math.max(240, Math.min(ideal, viewportHeight - 72)) : ideal;
}

/** On a landscape phone the field only just fits: bring all of it on screen when it appears. */
export function revealField(el: HTMLElement): void {
  if (window.innerHeight < 520) el.scrollIntoView?.({ block: 'start' });
}
