import { DestroyRef, Injectable, inject } from '@angular/core';
import { ToastService } from '../ui/toast/toast.service';
import { appStore, type KeyValueStore } from './envelope-store';
import type { Guard } from './guards';

/**
 * The app-wide persistence service: a thin Angular wrapper over the shared {@link appStore}
 * (versioned `{ v, data }` envelopes, migrations, legacy-key import, shape guards,
 * corrupt-blob backup). The pure `game/**` modules write through the same instance, so the
 * one-time "could not be saved" toast installed here covers every system — progress never
 * vanishes silently.
 */
@Injectable({ providedIn: 'root' })
export class SaveService implements KeyValueStore {
  private readonly toast = inject(ToastService);
  private warnedWriteFailure = false;
  private persistenceRequested = false;
  private readonly store = appStore;
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    this.store.setWriteFailedHandler(() => this.warnWriteFailed());
    this.destroyRef.onDestroy(() => {
      this.store.setWriteFailedHandler(undefined);
      // The store outlives the app instance (specs, hot reload): never leave it sealed.
      this.store.unseal();
    });
  }

  read<T>(key: string, fallback: T, guard?: Guard<T>): T {
    return this.store.read(key, fallback, guard);
  }

  /** Returns false when the write failed (and tells the player once per session). */
  write<T>(key: string, value: T): boolean {
    const ok = this.store.write(key, value);
    if (ok) this.requestPersistence();
    return ok;
  }

  remove(key: string): void {
    this.store.remove(key);
  }

  /** Ignore every write and remove from now on (see `EnvelopeStore.seal`). */
  seal(): void {
    this.store.seal();
  }

  unseal(): void {
    this.store.unseal();
  }

  /**
   * Run `listener` when another tab changes `key`, so a long-lived signal can re-read it
   * instead of later overwriting the other tab's progress with a stale copy. The
   * subscription ends with `destroyRef` (default: this root service, i.e. the app).
   */
  onExternalChange(key: string, listener: () => void, destroyRef = this.destroyRef): void {
    const off = this.store.subscribe(key, listener);
    destroyRef.onDestroy(off);
  }

  /**
   * Ask the browser not to evict our storage under pressure. Best effort, and only once the
   * player has actually saved something: asking at startup shows a permission prompt to
   * every first-time visitor in Firefox.
   */
  requestPersistence(): void {
    if (this.persistenceRequested) return;
    this.persistenceRequested = true;
    void (async () => {
      try {
        if (!navigator.storage?.persist) return;
        if (!(await navigator.storage.persisted())) await navigator.storage.persist();
      } catch {
        /* best effort */
      }
    })();
  }

  private warnWriteFailed(): void {
    if (this.warnedWriteFailure) return;
    this.warnedWriteFailure = true;
    this.toast.show(
      {
        title: 'Progress could not be saved',
        text: 'Browser storage is full or blocked. Export your save from the Settings page.',
        icon: 'download',
        kind: 'info',
      },
      9000,
    );
  }
}
