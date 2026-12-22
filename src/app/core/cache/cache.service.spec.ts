import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CacheService } from './cache.service';

describe('CacheService', () => {
  let cache: CacheService;

  beforeEach(async () => {
    TestBed.resetTestingModule();
    cache = TestBed.inject(CacheService);
    await cache.clearApiCache();
  });

  it('stores and returns a value (memory and IndexedDB)', async () => {
    await cache.set('k', { a: 1 });
    expect(await cache.get('k')).toEqual({ a: 1 });
    // a fresh instance has an empty memory mirror and must read it back from IndexedDB
    TestBed.resetTestingModule();
    const fresh = TestBed.inject(CacheService);
    expect(await fresh.get('k')).toEqual({ a: 1 });
  });

  it('returns undefined for unknown keys', async () => {
    expect(await cache.get('nope')).toBeUndefined();
  });

  it('hides expired entries from get() but keeps them for offline use', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(1_000_000);
      await cache.set('short', 'x', 1000);
      expect(await cache.get('short')).toBe('x');
      vi.setSystemTime(1_005_000);
      expect(await cache.get('short')).toBeUndefined();
      expect(await cache.getStale('short')).toBe('x');
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps entries forever when the ttl is 0', async () => {
    await cache.set('forever', 1, 0);
    expect(await cache.get('forever')).toBe(1);
  });

  it('keeps expired rows through a sweep (a week offline must not empty the cache)', async () => {
    await cache.set('old', 1, 10);
    TestBed.resetTestingModule(); // drop the memory mirror so the sweep sees IndexedDB only
    const fresh = TestBed.inject(CacheService);
    expect(await fresh.sweep()).toBe(0);
    expect(await fresh.getStale('old')).toBe(1);
  });

  it('evicts the oldest rows beyond the byte budget, also rows without a stored size', async () => {
    const db = await openDB('pokeverse-arena', 1);
    // written by an older version: no size field
    await db.put('api-cache', { key: 'legacy', data: 'x'.repeat(100), fetchedAt: 1 });
    db.close();
    await cache.set('a', 'y'.repeat(100), 0);
    await cache.set('b', 'z'.repeat(100), 0);
    expect(await cache.sweep(10, 250)).toBe(1);
    expect(await cache.getStale('legacy')).toBeUndefined();
    expect(await cache.getStale('a')).toBeDefined();
    expect(await cache.getStale('b')).toBeDefined();
  });

  it('evicts the oldest rows beyond the size cap', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      // ttl 0 = no expiry, so only the size cap decides
      vi.setSystemTime(1_000);
      await cache.set('first', 1, 0);
      vi.setSystemTime(2_000);
      await cache.set('second', 2, 0);
      vi.setSystemTime(3_000);
      await cache.set('third', 3, 0);
    } finally {
      vi.useRealTimers();
    }
    expect(await cache.sweep(2)).toBe(1);
    TestBed.resetTestingModule();
    const fresh = TestBed.inject(CacheService);
    expect(await fresh.get('first')).toBeUndefined();
    expect(await fresh.get('third')).toBe(3);
  });

  it('stops retrying a database that cannot be opened, for a while', async () => {
    const idb = globalThis.indexedDB;
    const open = vi.fn(() => {
      throw new Error('blocked');
    });
    Object.defineProperty(globalThis, 'indexedDB', { value: { open }, configurable: true });
    try {
      TestBed.resetTestingModule();
      const broken = TestBed.inject(CacheService);
      await broken.set('a', 1); // memory still works
      expect(await broken.get('a')).toBe(1);
      expect(await broken.get('b')).toBeUndefined();
      expect(await broken.get('c')).toBeUndefined();
      expect(open).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { value: idb, configurable: true });
    }
  });

  it('deletes single keys and clears everything', async () => {
    await cache.set('a', 1);
    await cache.set('b', 2);
    await cache.delete('a');
    expect(await cache.get('a')).toBeUndefined();
    await cache.clearApiCache();
    expect(await cache.get('b')).toBeUndefined();
  });

  it('keeps savegame state separate from the api cache', async () => {
    expect(await cache.saveState('slot', { hp: 5 })).toBe(true);
    await cache.clearApiCache();
    expect(await cache.loadState('slot')).toEqual({ hp: 5 });
    expect(await cache.loadState('missing')).toBeUndefined();
  });

  it('bounds the in-memory mirror (least recently used goes first)', async () => {
    for (let i = 0; i < 450; i++) await cache.set(`m${i}`, i, 0);
    const mem = (cache as unknown as { memory: Map<string, unknown> }).memory;
    expect(mem.size).toBeLessThanOrEqual(400);
    expect(mem.has('m0')).toBe(false);
    expect(mem.has('m449')).toBe(true);
    // evicted from memory, but still readable from IndexedDB
    expect(await cache.get('m0')).toBe(0);
  });
});
