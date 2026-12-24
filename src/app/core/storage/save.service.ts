import { DestroyRef, Injectable, InjectionToken, inject } from '@angular/core';
import { ToastService } from '../ui/toast/toast.service';
import { PAGE_RELOAD } from '../update/page-reload';
import { appStore, type KeyValueStore } from './envelope-store';
import type { Guard } from './guards';

/**
 * Tells the other tabs through its `storage` event that the whole save is being replaced: a time
 * (hold still), then {@link REPLACED} or {@link GO_ON}. Not an owned key, so never copied.
 */
const REPLACE_SIGNAL = 'pokeverse:save-replaced';
// Shorter than a time, so that they fit even where the storage is full by now.
const REPLACED = 'done';
const GO_ON = 'go-on';

/** How long the other tabs get to write their last state before the save is replaced (ms). */
export const OTHER_TABS_WAIT = new InjectionToken<number>('OTHER_TABS_WAIT', {
  providedIn: 'root',
  factory: () => 400,
});
/** A held tab that hears this late could write over the new save, so it only stops writing (ms). */
const LAST_WRITE_WITHIN = 200;
/** The tab that asked was closed meanwhile: go on saving after this time (ms). */
const HOLD_LIMIT = 15_000;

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
  private readonly unsaved = new Set<() => boolean>();
  private readonly reload = inject(PAGE_RELOAD);
  private readonly othersWait = inject(OTHER_TABS_WAIT);
  /** This tab is the one replacing the save. */
  private replacing = false;
  /** Runs while another tab replaces the save and this one holds still. */
  private held: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    this.store.setWriteFailedHandler(() => this.warnWriteFailed());
    const onStorage = (e: StorageEvent): void => {
      if (e.key === REPLACE_SIGNAL && e.newValue !== null) this.onReplaceSignal(e.newValue);
    };
    window.addEventListener('storage', onStorage);
    this.destroyRef.onDestroy(() => {
      window.removeEventListener('storage', onStorage);
      clearTimeout(this.held);
      this.store.setWriteFailedHandler(undefined);
      // The store outlives the app instance (specs, hot reload): never leave it sealed.
      this.store.unseal();
      this.store.forgetUnwritten();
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
   * Before the whole save is replaced: the other tabs write what they have only in memory and then
   * stop writing, so nothing old lands on top of the new save. End it with
   * {@link announceReplaced} or {@link releaseOthers}.
   */
  async holdOthers(): Promise<void> {
    this.replacing = true;
    // Held by another tab itself: stay sealed, but do not let that run out in the middle of this.
    clearTimeout(this.held);
    this.held = undefined;
    this.signal(String(Date.now()));
    await new Promise((resolve) => setTimeout(resolve, this.othersWait));
  }

  /** The save was replaced: the other tabs start again from the new one. */
  announceReplaced(): void {
    this.signal(REPLACED);
    this.endSignal();
  }

  /** The save was not replaced after all: every tab goes on saving. */
  releaseOthers(): void {
    this.replacing = false;
    this.signal(GO_ON);
    this.endSignal();
  }

  /**
   * For state that is not written at every change: `write` runs before the save is copied and
   * answers whether everything is stored now.
   */
  onCopy(write: () => boolean, destroyRef = this.destroyRef): void {
    this.unsaved.add(write);
    destroyRef.onDestroy(() => this.unsaved.delete(write));
  }

  /**
   * Write what is only in memory, so that a copy of the storage holds the game as it is now;
   * false when some of it could not be stored.
   */
  writeUnsaved(): boolean {
    return [...this.unsaved].map((write) => write()).every(Boolean);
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

  private onReplaceSignal(value: string): void {
    if (value === REPLACED) {
      // What this tab still holds is old and must not come back.
      clearTimeout(this.held);
      this.held = undefined;
      this.seal();
      this.reload();
      return;
    }
    // Two tabs at it at once: the one that is done first reloads the other.
    if (this.replacing) return;
    if (value === GO_ON) {
      this.goOn();
      return;
    }
    if (Date.now() - Number(value) < LAST_WRITE_WITHIN) this.writeUnsaved();
    this.seal();
    clearTimeout(this.held);
    this.held = setTimeout(() => this.goOn(), HOLD_LIMIT);
  }

  /** Saving works again, starting with what changed while this tab held still. */
  private goOn(): void {
    if (this.held === undefined) return;
    clearTimeout(this.held);
    this.held = undefined;
    this.unseal();
    this.writeUnsaved();
  }

  private signal(value: string): void {
    try {
      localStorage.setItem(REPLACE_SIGNAL, value);
    } catch {
      /* storage full or blocked: the other tabs hear nothing */
    }
  }

  private endSignal(): void {
    try {
      localStorage.removeItem(REPLACE_SIGNAL);
    } catch {
      /* blocked */
    }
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
