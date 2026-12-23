import 'fake-indexeddb/auto';
import { deleteDB, openDB } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildBackup } from '../../core/storage/backup';
import type { CapsuleKind, CapsuleMeta } from '../../game/save/capsules';
import { CAPSULE_DB, CapsuleStore } from './capsule.store';

const meta = (id: string, kind: CapsuleKind, createdAt: number): CapsuleMeta => ({
  id,
  name: id,
  kind,
  createdAt,
  size: 10,
});

describe('CapsuleStore', () => {
  let store: CapsuleStore;
  const file = () => buildBackup(localStorage, '3.6.8', new Date(0));
  const ids = async () => (await store.list())?.map((c) => c.id);

  beforeEach(async () => {
    localStorage.clear();
    localStorage.setItem('pv:arena:coins', '{"v":1,"data":5}');
    await deleteDB(CAPSULE_DB);
    store = new CapsuleStore();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('keeps, reads and removes a capsule', async () => {
    expect(await store.list()).toEqual([]);
    expect(await store.add(meta('a', 'mine', 1), file())).toBe('ok');
    expect(await store.list()).toEqual([meta('a', 'mine', 1)]);
    expect(await store.read('a')).toEqual(file());
    expect(await store.remove('a')).toBe(true);
    expect(await store.list()).toEqual([]);
    expect(await store.read('a')).toBeNull();
  });

  it('never overwrites a capsule with the same id', async () => {
    await store.add(meta('a', 'mine', 1), file());
    localStorage.setItem('pv:arena:coins', '{"v":1,"data":9}');
    expect(await store.add(meta('a', 'mine', 2), file())).toBe('failed');
    expect(await store.list()).toEqual([meta('a', 'mine', 1)]);
    expect(JSON.stringify(await store.read('a'))).toContain('\\"data\\":5');
  });

  it('replaces the oldest safety copy, data included, but not the one to spare', async () => {
    for (const n of [1, 2, 3]) await store.add(meta(`a${n}`, 'auto', n), file());
    expect(await store.add(meta('a4', 'auto', 4), file(), 'a1')).toBe('ok');
    expect(await ids()).toEqual(['a4', 'a3', 'a1']);
    expect(await store.read('a2')).toBeNull();
  });

  it('holds the limit when two tabs keep a capsule at the same moment', async () => {
    for (const n of [1, 2, 3, 4]) await store.add(meta(`m${n}`, 'mine', n), file());
    const other = new CapsuleStore();
    const results = await Promise.all([
      store.add(meta('tab-a', 'mine', 5), file()),
      other.add(meta('tab-b', 'mine', 6), file()),
    ]);
    expect(results.sort()).toEqual(['full', 'ok']);
    expect(await store.list()).toHaveLength(5);
  });

  it('leaves everything as it was when the storage is full', async () => {
    for (const n of [1, 2, 3]) await store.add(meta(`a${n}`, 'auto', n), file());
    // The last write of the transaction fails, after the oldest copy was already dropped.
    // eslint-disable-next-line @typescript-eslint/unbound-method -- called with its store below
    const real = IDBObjectStore.prototype.add;
    const quota = vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementation(function (
      this: IDBObjectStore,
      value: unknown,
    ) {
      if (this.name === 'meta') throw new DOMException('full', 'QuotaExceededError');
      return real.call(this, value);
    });
    expect(await store.add(meta('a4', 'auto', 4), file())).toBe('failed');
    quota.mockRestore();
    expect(await ids()).toEqual(['a3', 'a2', 'a1']);
    expect(await store.read('a1')).toEqual(file());
    expect(await store.read('a4')).toBeNull();
  });

  it('answers without throwing when there is no IndexedDB', async () => {
    vi.stubGlobal('indexedDB', undefined);
    expect(await store.list()).toBeNull();
    expect(await store.read('a')).toBeNull();
    expect(await store.add(meta('a', 'mine', 1), file())).toBe('failed');
    expect(await store.remove('a')).toBe(false);
  });

  it('answers without throwing when the browser refuses to open it', async () => {
    vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    expect(await store.list()).toBeNull();
    expect(await store.add(meta('a', 'mine', 1), file())).toBe('failed');
  });

  it('lists damaged rows, so that they can be deleted', async () => {
    await store.add(meta('a', 'mine', 1), file());
    const db = await openDB(CAPSULE_DB, 1);
    await db.put('meta', { id: 'broken', kind: 7 });
    db.close();
    expect(await ids()).toEqual(['a', 'broken']);
    expect(await store.read('broken')).toBeNull();
    expect(await store.remove('broken')).toBe(true);
    expect(await ids()).toEqual(['a']);
  });
});
