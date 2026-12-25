/**
 * Waits for something that should come back soon and says when that takes too long. Only time in
 * which the page can be seen counts: a browser may keep the GPU from a hidden page for hours.
 */
export class Patience {
  private waiting = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly ms: number,
    private readonly over: () => void,
  ) {
    document.addEventListener('visibilitychange', this.restart);
  }

  /** Starts to wait, or stops because it is back. */
  wait(on: boolean): void {
    this.waiting = on;
    this.restart();
  }

  /** For good. */
  destroy(): void {
    this.wait(false);
    document.removeEventListener('visibilitychange', this.restart);
  }

  private readonly restart = (): void => {
    clearTimeout(this.timer);
    if (!this.waiting || document.hidden) return;
    this.timer = setTimeout(() => {
      this.waiting = false;
      this.over();
    }, this.ms);
  };
}
