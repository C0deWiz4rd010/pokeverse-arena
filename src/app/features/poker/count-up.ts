/** Points that count up. The number is known and saved before; this is only for the eyes. */
import { signal } from '@angular/core';

/** The longest time a player waits for a number. */
export const COUNT_MS = 700;

export const isCalm = (): boolean =>
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export class CountUp {
  private readonly _part = signal<number | null>(null);
  /** The share that is counted already, 0 to 1; null = nothing is being counted. */
  readonly part = this._part.asReadonly();
  private frame = 0;

  run(): void {
    this.stop();
    if (isCalm()) return;
    const from = performance.now();
    this._part.set(0);
    const next = (): void => {
      const t = (performance.now() - from) / COUNT_MS;
      if (t >= 1) return this.stop();
      // Fast at first and slow at the end, like a wheel that comes to rest.
      this._part.set(1 - (1 - Math.max(0, t)) ** 3);
      this.frame = requestAnimationFrame(next);
    };
    this.frame = requestAnimationFrame(next);
  }

  stop(): void {
    cancelAnimationFrame(this.frame);
    this._part.set(null);
  }
}
