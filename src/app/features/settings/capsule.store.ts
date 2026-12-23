import { Injectable } from '@angular/core';
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { BackupFile } from '../../core/storage/backup';
import { admit, asCapsuleMeta, newestFirst, type CapsuleMeta } from '../../game/save/capsules';

interface CapsuleDb extends DBSchema {
  meta: { key: string; value: CapsuleMeta };
  data: { key: string; value: { readonly id: string; readonly file: BackupFile } };
}

export type AddResult = 'ok' | 'full' | 'too-big' | 'failed';

export const CAPSULE_DB = 'pokeverse-capsules';

/**
 * Save capsules in their own IndexedDB database: `localStorage` is small, and the API cache may be
 * emptied at any time. No call throws; a browser without IndexedDB (some private windows) answers
 * null, false or `failed`. The connection is opened per call, so it never blocks another tab.
 */
@Injectable({ providedIn: 'root' })
export class CapsuleStore {
  /** Newest first; null when the database cannot be read. */
  list(): Promise<CapsuleMeta[] | null> {
    return this.use(async (db) => metasOf(await db.getAll('meta')));
  }

  /** The copied save as stored (untrusted); null when there is none. */
  read(id: string): Promise<unknown> {
    return this.use<unknown>(async (db) => (await db.get('data', id))?.file ?? null);
  }

  /**
   * Keep a capsule, all or nothing: the limits are checked in the same transaction that writes, so
   * two tabs cannot exceed them together, and old safety copies only go when the new one is stored.
   */
  async add(meta: CapsuleMeta, file: BackupFile, spare?: string): Promise<AddResult> {
    const added = await this.use(async (db): Promise<AddResult> => {
      // `strict`: a safety copy has to be on the disk before the save it protects is replaced.
      const tx = db.transaction(['meta', 'data'], 'readwrite', { durability: 'strict' });
      const done = tx.done.then(
        () => true,
        () => false,
      );
      try {
        const metas = tx.objectStore('meta');
        const data = tx.objectStore('data');
        const place = admit(metasOf(await metas.getAll()), meta, spare);
        if (place.result !== 'ok') return place.result;
        for (const id of place.drop) {
          await metas.delete(id);
          await data.delete(id);
        }
        await data.add({ id: meta.id, file });
        await metas.add(meta);
      } catch {
        try {
          tx.abort();
        } catch {
          /* already over */
        }
      }
      return (await done) ? 'ok' : 'failed';
    });
    return added ?? 'failed';
  }

  async remove(id: string): Promise<boolean> {
    const removed = await this.use(async (db) => {
      const tx = db.transaction(['meta', 'data'], 'readwrite');
      await Promise.all([
        tx.objectStore('meta').delete(id),
        tx.objectStore('data').delete(id),
        tx.done,
      ]);
      return true;
    });
    return removed ?? false;
  }

  private async use<T>(run: (db: IDBPDatabase<CapsuleDb>) => Promise<T>): Promise<T | null> {
    let db: IDBPDatabase<CapsuleDb> | undefined;
    try {
      db = await openDB<CapsuleDb>(CAPSULE_DB, 1, {
        upgrade(fresh) {
          fresh.createObjectStore('meta', { keyPath: 'id' });
          fresh.createObjectStore('data', { keyPath: 'id' });
        },
      });
      return await run(db);
    } catch {
      return null;
    } finally {
      db?.close();
    }
  }
}

function metasOf(rows: readonly unknown[]): CapsuleMeta[] {
  return newestFirst(rows.map(asCapsuleMeta).filter((m) => m !== undefined));
}
