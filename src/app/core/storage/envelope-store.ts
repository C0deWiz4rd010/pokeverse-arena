import {
  LEGACY_SOURCES,
  MIGRATIONS,
  currentVersion,
  migrateData,
  type Migration,
} from './migrations';
import type { Guard } from './guards';

interface Envelope {
  v: number;
  data: unknown;
}

function isEnvelope(x: unknown): x is Envelope {
  return !!x && typeof x === 'object' && 'data' in x;
}

/** What pure game modules need from storage — no Angular, easy to fake in specs. */
export interface KeyValueStore {
  /**
   * Read `key`, or `fallback` when it is missing or unusable. With a `guard`, the stored value
   * must pass it (see `guards.ts`); a value that fails is kept as a `…:corrupt` copy.
   */
  read<T>(key: string, fallback: T, guard?: Guard<T>): T;
  /** Returns false when the write failed. */
  write<T>(key: string, value: T): boolean;
  remove(key: string): void;
}

/**
 * Typed, namespaced, versioned storage over localStorage: values are stored as
 * `{ v, data }` under `pv:<key>`; older versions run through the migration ladder and are
 * written back upgraded, and keys that used to live un-namespaced are imported once from
 * their legacy slot ({@link LEGACY_SOURCES}).
 *
 * Every access is defensive (storage may be disabled):
 * - an unreadable blob, or one that fails the caller's guard, is kept as a `…:corrupt` copy
 *   and the fallback is returned;
 * - a blob written by a *newer* app version is kept as a `…:future` copy, and the key is
 *   frozen for this session so this (older) build never overwrites it;
 * - a failed write is reported through the write-failed handler.
 *
 * Other tabs writing a key are reported to {@link subscribe}rs via the `storage` event.
 */
export class EnvelopeStore implements KeyValueStore {
  private readonly prefix = 'pv:';
  /** Keys that hold data from a newer app version — never overwritten this session. */
  private readonly frozen = new Set<string>();
  /** While sealed nothing is written or removed (see {@link seal}). */
  private sealed = false;
  /** Values whose last write failed, with what was stored under the key then (see {@link unwritten}). */
  private readonly failed = new Map<string, { value: string; stored: string | null }>();
  private readonly listeners = new Map<string, Set<() => void>>();
  private storageListener: ((e: StorageEvent) => void) | null = null;

  constructor(
    private onWriteFailed?: () => void,
    private readonly migrations: Readonly<Record<string, readonly Migration[]>> = MIGRATIONS,
  ) {}

  /** Who to tell when a write fails (the app shell shows a toast). */
  setWriteFailedHandler(handler: (() => void) | undefined): void {
    this.onWriteFailed = handler;
  }

  read<T>(key: string, fallback: T, guard?: Guard<T>): T {
    let raw: string | null;
    try {
      raw = localStorage.getItem(this.prefix + key);
    } catch {
      return fallback;
    }
    if (!raw) return this.importLegacy(key, fallback, guard);

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      this.keepCopy(key, 'corrupt', raw);
      return fallback;
    }
    if (!isEnvelope(parsed)) {
      this.keepCopy(key, 'corrupt', raw);
      return fallback;
    }

    const from = typeof parsed.v === 'number' && Number.isInteger(parsed.v) ? parsed.v : 1;
    const current = currentVersion(key, this.migrations);
    if (from > current) {
      // Written by a newer build (e.g. after a rollback): don't guess, don't overwrite.
      this.frozen.add(key);
      this.keepCopy(key, 'future', raw);
      return fallback;
    }

    let data: unknown;
    try {
      data = migrateData(key, parsed.data, from, this.migrations);
    } catch {
      this.keepCopy(key, 'corrupt', raw);
      return fallback;
    }
    const value = guard ? guard(data) : (data as T);
    if (value === undefined) {
      this.keepCopy(key, 'corrupt', raw);
      return fallback;
    }
    // Persist the upgrade — the migrated data itself, never the guard's view of it: a guard
    // may project (e.g. the profile only peeks at list lengths of the RPG save).
    if (from < current) this.write(key, data);
    return value;
  }

  write<T>(key: string, value: T): boolean {
    if (this.sealed || this.frozen.has(key)) return false;
    const slot = this.prefix + key;
    let text: string | undefined;
    try {
      const env: Envelope = { v: currentVersion(key, this.migrations), data: value };
      text = JSON.stringify(env);
      localStorage.setItem(slot, text);
      this.failed.delete(slot);
      return true;
    } catch {
      if (text !== undefined) this.rememberFailed(slot, text);
      this.onWriteFailed?.();
      return false;
    }
  }

  /**
   * What did not fit into the storage, as it would be stored: an export or a copy of the save has
   * to hold it, because it exists only in memory. Left out is what another tab replaced since.
   */
  unwritten(): Record<string, string> {
    const entries: Record<string, string> = {};
    for (const [slot, { value, stored }] of this.failed) {
      if (localStorage.getItem(slot) === stored) entries[slot] = value;
    }
    return entries;
  }

  /** Drop {@link unwritten}: this store outlives the app instance (specs, hot reload). */
  forgetUnwritten(): void {
    this.failed.clear();
  }

  remove(key: string): void {
    if (this.sealed || this.frozen.has(key)) return;
    this.failed.delete(this.prefix + key);
    try {
      localStorage.removeItem(this.prefix + key);
    } catch {
      /* ignore */
    }
  }

  /**
   * Stop all writing: a restore or reset is about to replace the save and reload, and the
   * services still holding the old state (e.g. flushing on `pagehide`) must not bring it
   * back. `write` returns false and `remove` does nothing, without reporting a failure.
   */
  seal(): void {
    this.sealed = true;
  }

  /** Allow writing again (the restore or reset failed, so the app keeps running). */
  unseal(): void {
    this.sealed = false;
  }

  /** True when `key` holds data from a newer app version (read-only this session). */
  isFrozen(key: string): boolean {
    return this.frozen.has(key);
  }

  /**
   * Call `listener` whenever *another tab* changes `key` (or clears storage). Returns the
   * unsubscribe function. One shared `storage` listener serves every key.
   */
  subscribe(key: string, listener: () => void): () => void {
    let set = this.listeners.get(key);
    if (!set) {
      set = new Set();
      this.listeners.set(key, set);
    }
    set.add(listener);
    this.ensureStorageListener();
    return () => {
      set.delete(listener);
      if (!set.size) this.listeners.delete(key);
      if (!this.listeners.size) this.dropStorageListener();
    };
  }

  /** Dispatch a `storage` event (exposed for specs; browsers call it through the listener). */
  handleStorageEvent(event: Pick<StorageEvent, 'key'>): void {
    if (event.key === null) {
      // localStorage.clear() in another tab: everything changed.
      for (const set of [...this.listeners.values()]) for (const fn of [...set]) fn();
      return;
    }
    if (!event.key.startsWith(this.prefix)) return;
    const key = event.key.slice(this.prefix.length);
    for (const fn of [...(this.listeners.get(key) ?? [])]) fn();
  }

  private ensureStorageListener(): void {
    if (this.storageListener || typeof window === 'undefined') return;
    this.storageListener = (e) => this.handleStorageEvent(e);
    window.addEventListener('storage', this.storageListener);
  }

  private dropStorageListener(): void {
    if (!this.storageListener) return;
    window.removeEventListener('storage', this.storageListener);
    this.storageListener = null;
  }

  /** One-time import of a value an older version stored under an un-namespaced key. */
  private importLegacy<T>(key: string, fallback: T, guard?: Guard<T>): T {
    const source = LEGACY_SOURCES[key];
    if (!source) return fallback;
    try {
      const raw = localStorage.getItem(source.key);
      if (raw === null) return fallback;
      const parsed = source.parse(raw);
      if (parsed === undefined) return fallback;
      const value = guard ? guard(parsed) : (parsed as T);
      if (value === undefined) return fallback;
      if (this.write(key, parsed)) localStorage.removeItem(source.key);
      return value;
    } catch {
      return fallback;
    }
  }

  private rememberFailed(slot: string, value: string): void {
    try {
      this.failed.set(slot, { value, stored: localStorage.getItem(slot) });
    } catch {
      /* not even readable: then nothing can be exported either */
    }
  }

  private keepCopy(key: string, kind: 'corrupt' | 'future', raw: string): void {
    try {
      // Keep the first copy only, so repeated reads don't overwrite the evidence.
      const slot = `${this.prefix}${key}:${kind}`;
      if (localStorage.getItem(slot) === null) localStorage.setItem(slot, raw);
    } catch {
      /* ignore */
    }
  }
}

/**
 * The one store instance of the app. Pure `game/**` modules use it directly; Angular code goes
 * through `SaveService`, which wraps this same instance and installs the write-failed toast.
 */
export const appStore = new EnvelopeStore();
