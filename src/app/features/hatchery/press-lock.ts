/** The short moments in which the Hatchery takes no presses, so that a double tap is only one. */
import { signal } from '@angular/core';

/** Presses are ignored this long after an action. */
export const PAUSE_MS = 300;
/** Longer on a new screen: its buttons lie where the last one was pressed. */
export const NEW_PAUSE_MS = 700;

export class PressLock {
  private readonly _locked = signal(false);
  /** Presses do nothing now. */
  readonly locked = this._locked.asReadonly();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private freeSince = 0;

  /** For clicks, before anything else hears them. */
  readonly guard = (event: Event): void => {
    // Also a tap made during the lock that a busy phone hands over only after it.
    if (!this._locked() && event.timeStamp >= this.freeSince) return;
    event.stopPropagation();
    event.preventDefault();
  };

  /** Locked until {@link rest} or {@link free}. */
  hold(): void {
    clearTimeout(this.timer);
    this._locked.set(true);
  }

  /** Locked for a moment. */
  rest(ms = PAUSE_MS): void {
    this.hold();
    this.timer = setTimeout(() => {
      // Read from an event, so that it is the same clock as that of the taps.
      this.freeSince = new Event('free').timeStamp;
      this._locked.set(false);
    }, ms);
  }

  free(): void {
    clearTimeout(this.timer);
    this._locked.set(false);
  }
}
