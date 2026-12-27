import { Injectable, InjectionToken, inject, signal, type Type } from '@angular/core';
import type { InputMode } from '../controls/rift-input';

/** Fetches the page of the options, a chunk of its own. A token so that specs can let it fail. */
export const LOAD_OPTIONS = new InjectionToken<() => Promise<Type<unknown>>>('LOAD_OPTIONS', {
  providedIn: 'root',
  factory: () => () => import('./options-page').then((m) => m.RiftOptionsComponent),
});

/**
 * Opens the options from wherever somebody may want them. The menu below stays until the page has
 * been fetched: in between nothing would hold the keys and the gamepad back from the game.
 */
@Injectable()
export class OptionsMenu {
  private readonly load = inject(LOAD_OPTIONS);
  private readonly shown = signal<Type<unknown> | null>(null);
  private readonly missed = signal(false);
  /** What is open; null while nothing is. */
  readonly page = this.shown.asReadonly();
  /** It could not be fetched the last time. */
  readonly failed = this.missed.asReadonly();
  /** What you play with; the page of the game sets it. Fingers have another default. */
  mode: () => InputMode = () => 'keys';
  /** Whoever closes everything meanwhile does not want it any more. */
  private asked = 0;

  async open(): Promise<void> {
    const own = ++this.asked;
    this.missed.set(false);
    try {
      const page = await this.load();
      if (own === this.asked) this.shown.set(page);
    } catch {
      if (own === this.asked) this.missed.set(true);
    }
  }

  close(): void {
    this.asked++;
    this.shown.set(null);
    this.missed.set(false);
  }
}
