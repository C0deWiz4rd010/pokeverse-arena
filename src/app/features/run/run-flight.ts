import { signal } from '@angular/core';

/** The outcome of a fight that is saved, while its result is still on screen. */
interface SettledFight {
  readonly won: boolean;
}

/**
 * What a run of a roguelike mode (Ascension Spire, Odyssey) has in flight: whether something is
 * loading, and the fight that is over but not yet continued. Every async step remembers the
 * {@link token} of its run and drops its result when a {@link renew} came in between, so an
 * abandoned run can never come back.
 */
export class RunFlight<Settled extends SettledFight = SettledFight> {
  readonly busy = signal(false);
  /** The outcome of the fight on screen, once it is settled (saved) but not yet continued. */
  settled: Settled | null = null;
  private current = 0;

  /** The run is replaced or ends early: forget everything still in flight; returns the new token. */
  renew(): number {
    this.settled = null;
    this.busy.set(false);
    return ++this.current;
  }

  token(): number {
    return this.current;
  }

  isCurrent(token: number): boolean {
    return token === this.current;
  }

  /** Loading is over, unless `busy` belongs to a newer run by now. */
  release(token: number): void {
    if (this.isCurrent(token)) this.busy.set(false);
  }
}
