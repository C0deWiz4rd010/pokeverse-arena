import { Injectable } from '@angular/core';
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

interface CacheEntry<T = unknown> {
  key: string;
  data: T;
  fetchedAt: number;
  expiresAt?: number;
  /** Length of the payload as JSON (estimate of its bytes); older rows lack it. */
  size?: number;
}

interface PokeVerseDb extends DBSchema {
  'api-cache': {
    key: string;
    value: CacheEntry;
  };
  savegame: {
    key: string;
    value: unknown;
  };
}

/** Upper bound for the in-memory mirror (entries beyond it are evicted least-recently-used). */
const MAX_MEMORY_ENTRIES = 400;

/** Default time-to-live for cached API responses: 7 days. */
const DEFAULT_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Upper bound for stored API responses; the idle sweep evicts the oldest beyond it. */
export const MAX_DB_ENTRIES = 3000;

/** Byte budget (estimated from the JSON length) of the stored API responses. */
export const MAX_DB_BYTES = 150_000_000;

/** After a failed open (private mode, blocked storage) don't retry IndexedDB for this long. */
const REOPEN_BACKOFF_MS = 30_000;

/**
 * IndexedDB-backed cache for PokeAPI responses and the local savegame.
 *
 * Used by {@link PokeApiClient} to implement a cache-first strategy so the app
 * is offline-capable and respectful of PokeAPI's fair-use policy.
 */
@Injectable({ providedIn: 'root' })
export class CacheService {
  private dbPromise: Promise<IDBPDatabase<PokeVerseDb>> | null = null;
  /** IndexedDB failed to open: until then every call fails fast (memory cache only). */
  private unavailableUntil = 0;
  private sweepScheduled = false;

  /** In-memory mirror to avoid repeated IndexedDB round-trips within a session. */
  private readonly memory = new Map<string, CacheEntry>();

  private db(): Promise<IDBPDatabase<PokeVerseDb>> {
    if (!this.dbPromise && Date.now() < this.unavailableUntil) {
      return Promise.reject(new Error('IndexedDB unavailable'));
    }
    if (!this.dbPromise) {
      let opened: Promise<IDBPDatabase<PokeVerseDb>>;
      try {
        opened = openDB<PokeVerseDb>('pokeverse-arena', 1, {
          upgrade(db) {
            if (!db.objectStoreNames.contains('api-cache')) {
              db.createObjectStore('api-cache', { keyPath: 'key' });
            }
            if (!db.objectStoreNames.contains('savegame')) {
              db.createObjectStore('savegame');
            }
          },
          // Another tab wants to upgrade/delete the DB: step aside so it isn't stuck.
          blocking: () => {
            void opened.then((db) => db.close()).catch(() => undefined);
            this.dbPromise = null;
          },
          // The browser killed the connection (storage cleared, crash): reopen lazily.
          terminated: () => {
            this.dbPromise = null;
          },
        });
      } catch (err) {
        // `indexedDB.open` itself can throw synchronously (blocked storage, missing API).
        opened = Promise.reject(err instanceof Error ? err : new Error(String(err)));
      }
      // A failed open is not cached forever, but retried only after a pause — otherwise every
      // single lookup in private mode would try (and fail) to open the database again.
      opened.catch(() => {
        this.dbPromise = null;
        this.unavailableUntil = Date.now() + REOPEN_BACKOFF_MS;
      });
      this.dbPromise = opened;
      this.scheduleSweep();
    }
    return this.dbPromise;
  }

  /** Clean up once per session, when the browser is idle. */
  private scheduleSweep(): void {
    if (this.sweepScheduled) return;
    this.sweepScheduled = true;
    const run = () => void this.sweep();
    if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 10_000 });
    else setTimeout(run, 3000);
  }

  /**
   * Evict the oldest `api-cache` rows until both {@link MAX_DB_ENTRIES} and
   * {@link MAX_DB_BYTES} hold — the API cache shares the origin's quota with the saves and
   * must not grow without bound. Expiry alone never deletes a row: an expired answer is
   * still the best one there is without a network (see {@link getStale}). The cursor holds
   * one payload at a time; rows stored without a size get one here. Returns how many rows
   * were removed.
   */
  async sweep(maxEntries = MAX_DB_ENTRIES, maxBytes = MAX_DB_BYTES): Promise<number> {
    let removed = 0;
    try {
      const db = await this.db();
      const tx = db.transaction('api-cache', 'readwrite');
      const rows: { key: string; fetchedAt: number; size: number }[] = [];
      let bytes = 0;
      let cursor = await tx.store.openCursor();
      while (cursor) {
        const { key, fetchedAt, data } = cursor.value;
        let size = cursor.value.size;
        if (size === undefined) {
          size = estimateSize(data);
          await cursor.update({ ...cursor.value, size });
        }
        rows.push({ key, fetchedAt, size });
        bytes += size;
        cursor = await cursor.continue();
      }
      rows.sort((a, b) => a.fetchedAt - b.fetchedAt);
      for (const row of rows) {
        if (rows.length - removed <= maxEntries && bytes <= maxBytes) break;
        await tx.store.delete(row.key);
        this.memory.delete(row.key);
        bytes -= row.size;
        removed++;
      }
      await tx.done;
    } catch {
      /* best effort */
    }
    return removed;
  }

  /** LRU mirror: touching an entry moves it to the back; overflow evicts from the front. */
  private remember(key: string, entry: CacheEntry): void {
    this.memory.delete(key);
    this.memory.set(key, entry);
    if (this.memory.size > MAX_MEMORY_ENTRIES) {
      const oldest = this.memory.keys().next().value;
      if (oldest !== undefined) this.memory.delete(oldest);
    }
  }

  /** The cached value, or undefined when there is none or it has expired. */
  async get<T>(key: string): Promise<T | undefined> {
    const cached = await this.entry(key);
    if (!cached || (cached.expiresAt && cached.expiresAt < Date.now())) return undefined;
    return cached.data as T;
  }

  /** The cached value however old it is — the fallback when the network fails. */
  async getStale<T>(key: string): Promise<T | undefined> {
    return (await this.entry(key))?.data as T | undefined;
  }

  async set<T>(key: string, data: T, ttlMs: number = DEFAULT_TTL_MS): Promise<void> {
    const entry: CacheEntry<T> = {
      key,
      data,
      fetchedAt: Date.now(),
      expiresAt: ttlMs > 0 ? Date.now() + ttlMs : undefined,
      size: estimateSize(data),
    };
    this.remember(key, entry);
    try {
      const db = await this.db();
      await db.put('api-cache', entry);
    } catch {
      /* IndexedDB may be unavailable (private mode) — memory cache still works. */
    }
  }

  async delete(key: string): Promise<void> {
    this.memory.delete(key);
    try {
      const db = await this.db();
      await db.delete('api-cache', key);
    } catch {
      /* ignore */
    }
  }

  /** Clear the entire API cache (the "Refresh data" action). */
  async clearApiCache(): Promise<void> {
    this.memory.clear();
    try {
      const db = await this.db();
      await db.clear('api-cache');
    } catch {
      /* ignore */
    }
  }

  /* ----------------------------------------------------------- savegame */

  /** Returns false when the value could not be stored (IndexedDB unavailable or full). */
  async saveState<T>(key: string, value: T): Promise<boolean> {
    try {
      const db = await this.db();
      await db.put('savegame', value, key);
      return true;
    } catch {
      return false;
    }
  }

  async loadState<T>(key: string): Promise<T | undefined> {
    try {
      const db = await this.db();
      return (await db.get('savegame', key)) as T | undefined;
    } catch {
      return undefined;
    }
  }

  async deleteState(key: string): Promise<void> {
    try {
      const db = await this.db();
      await db.delete('savegame', key);
    } catch {
      /* ignore */
    }
  }

  private async entry(key: string): Promise<CacheEntry | undefined> {
    const cached = this.memory.get(key) ?? (await this.readDb(key));
    if (cached) this.remember(key, cached);
    return cached;
  }

  private async readDb(key: string): Promise<CacheEntry | undefined> {
    try {
      const db = await this.db();
      return await db.get('api-cache', key);
    } catch {
      return undefined;
    }
  }
}

function estimateSize(data: unknown): number {
  return JSON.stringify(data)?.length ?? 0;
}
