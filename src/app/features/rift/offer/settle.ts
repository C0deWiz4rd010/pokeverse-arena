/**
 * The moment before new cards can be chosen. The last foe falls while thumbs and keys still hammer on
 * attack and dodge, and nobody can read three cards in that time. So the cards wait until it has been
 * quiet for a moment.
 */
import { signal } from '@angular/core';
import type { PadState } from '../../../core/input/gamepad';

/** So long nothing may be pressed, in milliseconds. */
export const SETTLE_MS = 500;
/** After so long the cards can be chosen in any case, or a restless thumb would be locked out. */
export const SETTLE_MOST_MS = 2000;

export class Settling {
  private readonly over = signal(false);
  readonly ready = this.over.asReadonly();
  private quiet: ReturnType<typeof setTimeout> | undefined;
  private limit: ReturnType<typeof setTimeout> | undefined;
  /** Fingers and mouse buttons that went down on the cards when these could be chosen. */
  private readonly pointers = new Set<number>();
  /** The one that was lifted last was not among them, so its click does not count. */
  private stale = false;
  /** Buttons of the pad in the last frame; null before the first one. */
  private padHeld: number | null = null;
  private padSteers = false;
  /** The direction on the pad was meant for something else, until it is let go. */
  private padStale = true;

  /** New cards are there, or one was chosen. */
  begin(): void {
    this.stop();
    this.over.set(false);
    this.limit = setTimeout(this.end, SETTLE_MOST_MS);
    this.quiet = setTimeout(this.end, SETTLE_MS);
  }

  stop(): void {
    clearTimeout(this.quiet);
    clearTimeout(this.limit);
  }

  /** Something was pressed: the quiet moment begins anew. */
  disturb(): void {
    if (this.over()) return;
    clearTimeout(this.quiet);
    this.quiet = setTimeout(this.end, SETTLE_MS);
  }

  private readonly end = (): void => {
    this.stop();
    this.over.set(true);
  };

  /* -------------------------------------------------------- fingers and mouse */

  /**
   * Hears every press inside `host`. On the way down, before a button makes a click of it, and not in
   * the templates: nothing on the cards changes with a press, so nothing has to be checked.
   */
  watch(host: HTMLElement): void {
    host.addEventListener('pointerdown', (e) => this.pointerDown(e.pointerId), true);
    host.addEventListener('pointerup', (e) => this.pointerUp(e.pointerId), true);
    host.addEventListener('pointercancel', (e) => this.pointerGone(e.pointerId), true);
    host.addEventListener('keydown', () => this.keyDown(), true);
    // A press would move the focus before its click is refused.
    host.addEventListener('mousedown', (event) => {
      if (!this.open) event.preventDefault();
    });
  }

  pointerDown(id: number): void {
    if (this.over()) this.pointers.add(id);
    this.disturb();
  }

  /**
   * Before its click. The stick and the buttons of the fight are gone, so the browser gives a thumb
   * that still rests there to whatever card lies under it now.
   */
  pointerUp(id: number): void {
    this.stale = !this.pointers.delete(id);
  }

  /** The browser took it, for example to scroll. */
  pointerGone(id: number): void {
    this.pointers.delete(id);
  }

  /** The next click comes from the keyboard. */
  keyDown(): void {
    this.stale = false;
  }

  /** Whether a press may give the focus to what it hits. */
  get open(): boolean {
    return this.over() && !this.stale;
  }

  /** Whether a click on a card counts; one without a pointer comes from a key or a screen reader. */
  allows(): boolean {
    const { open } = this;
    this.stale = false;
    this.disturb();
    return open;
  }

  /* ------------------------------------------------------------------ gamepad */

  /**
   * One frame of the pad; null when it is not for the cards. Returns whether its direction counts: one
   * that was held before the cards were ready has to be let go first.
   */
  pad(state: PadState | null): boolean {
    if (!state) {
      this.padHeld = null;
      return false;
    }
    const steers = state.up || state.down || state.left || state.right;
    const held = state.held ?? 0;
    // Whatever is down in the first frame was not pressed here.
    const first = this.padHeld === null;
    const pressed = !first && ((held & ~this.padHeld!) !== 0 || (steers && !this.padSteers));
    if (pressed || state.aPressed || state.bPressed) this.disturb();
    if (state.aPressed) this.stale = false;
    this.padHeld = held;
    this.padSteers = steers;
    if (!steers) this.padStale = false;
    else if (first || !this.over()) this.padStale = true;
    return !this.padStale;
  }
}
