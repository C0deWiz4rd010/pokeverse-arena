/**
 * When the game stands still and how it goes on. A menu never just closes: a short countdown comes
 * first, because foes and their warnings are where they were, but your eyes and thumbs are not.
 * It only runs for a window in front: a gamepad still reaches the menu of one in the back.
 */
import { signal } from '@angular/core';

/**
 * `menu`: the pause menu is open. `covered`: something else of the app lies over the game, for
 * example the search. `count`: it goes on in a moment.
 */
export type PauseState = 'off' | 'menu' | 'covered' | 'count';

/** Counted down one by one, with so many milliseconds each. The same with reduced motion. */
export const COUNT_FROM = 3;
export const COUNT_MS = 600;

export interface PauseHost {
  /** Whether there is a game that could stand still. */
  live(): boolean;
  /** Whether it can be seen now. Nobody can get ready for a room without its picture. */
  seen(): boolean;
  /** The game stands still (true) or goes on. */
  hold(on: boolean): void;
}

export class Pause {
  private readonly now = signal<PauseState>('off');
  private readonly left = signal(0);
  readonly state = this.now.asReadonly();
  /** What the countdown shows: 3, 2, 1. */
  readonly count = this.left.asReadonly();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private blurred = false;

  constructor(private readonly host: PauseHost) {
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('focus', this.onFocus);
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  destroy(): void {
    clearTimeout(this.timer);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('focus', this.onFocus);
    document.removeEventListener('visibilitychange', this.onVisibility);
  }

  /** Whether the player is somewhere else: the window has lost the focus or cannot be seen. */
  get away(): boolean {
    return this.blurred || document.hidden;
  }

  /** Opens the menu, also in the middle of a countdown. */
  open(): void {
    // Not under something of the app: it would lie on top of that. The countdown comes anyway.
    if (this.now() === 'off' || this.now() === 'count') this.enter('menu');
  }

  /** Something else covers the game (true) or has gone away. */
  cover(on: boolean): void {
    const state = this.now();
    if (on && (state === 'off' || state === 'count')) this.enter('covered');
    if (!on && state === 'covered') this.goOn();
  }

  /** Counts down and then lets the game go on. While you are away, it is the menu that waits. */
  goOn(): void {
    if (this.away) {
      this.enter('menu');
      return;
    }
    if (!this.enter('count')) return;
    this.recount();
  }

  /** The picture went away or came back: a countdown waits for it and then begins anew. */
  recount(): void {
    if (this.now() !== 'count') return;
    clearTimeout(this.timer);
    this.left.set(COUNT_FROM);
    if (this.host.seen()) this.step();
  }

  /** There is no game any more, or a new picture of it: nothing holds it from here. */
  clear(): void {
    clearTimeout(this.timer);
    this.now.set('off');
    this.host.hold(false);
  }

  private enter(state: PauseState): boolean {
    if (!this.host.live()) return false;
    clearTimeout(this.timer);
    this.now.set(state);
    this.host.hold(true);
    return true;
  }

  private step(): void {
    this.timer = setTimeout(() => {
      if (this.left() <= 1) return this.clear();
      this.left.update((n) => n - 1);
      this.step();
    }, COUNT_MS);
  }

  private readonly onBlur = (): void => {
    this.blurred = true;
    this.open();
  };

  private readonly onFocus = (): void => {
    this.blurred = false;
  };

  private readonly onVisibility = (): void => {
    if (document.hidden) this.open();
  };
}
