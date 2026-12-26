import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startSession, step } from '../../game/run/session';
import { readWallet } from '../../game/run/wallet';
import { appStore } from '../storage/envelope-store';
import { applyRestore, buildBackup, parseBackup, resetProgress } from '../storage/backup';
import { asCount } from '../storage/guards';
import { ModesStore } from './modes.store';

const asNumber = (raw: unknown) => asCount(raw) ?? null;

describe('ModesStore', () => {
  const create = () => {
    TestBed.resetTestingModule();
    return TestBed.inject(ModesStore);
  };

  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-23T12:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, 'locks');
  });

  it('saves, resumes and clears a run', () => {
    const store = create();
    expect(store.run('poker', 1, asNumber)).toBeNull();
    const session = step(
      startSession('poker', 's', () => 1),
      (n) => n + 1,
    );
    expect(store.saveRun(session)).toBe(true);
    expect(create().run('poker', 1, asNumber)).toEqual(session);
    store.clearRun('poker');
    expect(store.run('poker', 1, asNumber)).toBeNull();
  });

  it('updates meta progress from the latest stored value', () => {
    const store = create();
    store.updateMeta('safari', 0, asCount, (n) => n + 1);
    appStore.write('modes:safari:meta', 10); // another tab
    expect(store.updateMeta('safari', 0, asCount, (n) => n + 1)).toBe(11);
    expect(store.meta('safari', 0, asCount)).toBe(11);
  });

  it('gives one scored attempt a day and finishes it once', async () => {
    const store = create();
    expect(await store.beginDaily('daybook')).toBe(true);
    expect(await create().beginDaily('daybook')).toBe(false);
    expect(await store.beginDaily('safari')).toBe(true);

    expect(store.finishDaily('daybook', 300, '2026-12-22')).toBe(false);
    expect(store.finishDaily('daybook', 300, '2026-12-23')).toBe(true);
    expect(store.finishDaily('daybook', 400)).toBe(false);
    expect(store.daily('daybook')).toMatchObject({ finished: true, result: 400, streak: 1 });
    expect(store.finishDaily('poker', 1)).toBe(false);

    vi.setSystemTime(new Date('2026-12-24T00:00:01Z'));
    expect(await store.beginDaily('daybook')).toBe(true);
    expect(store.daily('daybook').streak).toBe(2);
  });

  it('books the day of a saved run again only when its record is gone or older', () => {
    const store = create();
    store.rebookDaily('safari', '2026-12-20');
    expect(store.daily('safari')).toMatchObject({ key: '2026-12-20', finished: false, days: 1 });
    expect(store.finishDaily('safari', 5, '2026-12-20')).toBe(true);
    // Neither the finished day nor a day before it opens again.
    store.rebookDaily('safari', '2026-12-20');
    store.rebookDaily('safari', '2026-12-19');
    expect(store.daily('safari')).toMatchObject({ key: '2026-12-20', finished: true });
    store.rebookDaily('safari', '2026-12-21');
    expect(store.daily('safari')).toMatchObject({ key: '2026-12-21', finished: false, streak: 2 });
  });

  it('refuses the attempt while another tab holds the lock', async () => {
    const request = vi.fn((_n: string, _o: unknown, cb: (lock: object | null) => unknown) =>
      Promise.resolve(cb(null)),
    );
    Object.defineProperty(navigator, 'locks', { value: { request }, configurable: true });
    const store = create();
    expect(await store.beginDaily('daybook')).toBe(false);
    expect(store.daily('daybook').key).toBeNull();
    request.mockImplementation((_n, _o, cb) => Promise.resolve(cb({})));
    expect(await store.beginDaily('daybook')).toBe(true);
    request.mockImplementation(() => Promise.reject(new Error('SecurityError')));
    expect(await store.beginDaily('safari')).toBe(true);
  });

  it('shares the cap, pays milestones once and feeds the wallet', () => {
    const store = create();
    expect(store.award('daybook', 100)).toBe(100);
    expect(store.milestone('daybook:perfect', 40)).toBe(40);
    expect(store.award('safari', 100)).toBe(10);
    expect(store.milestone('daybook:perfect', 40)).toBe(0);
    expect(store.coins()).toBe(150);
    expect(readWallet(appStore)).toMatchObject({ modes: 150, total: 150 });
  });

  it('adopts what another tab wrote', () => {
    const store = create();
    const listener = vi.fn();
    const off = store.subscribe(listener);
    appStore.write('modes:coins', { total: 70 });
    appStore.handleStorageEvent({ key: 'pv:modes:coins' });
    expect(store.coins()).toBe(70);
    expect(listener).toHaveBeenCalledTimes(1);
    off();
    appStore.handleStorageEvent({ key: 'pv:modes:daybook:daily' });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('is covered by backup, restore and reset', async () => {
    const store = create();
    await store.beginDaily('daybook');
    store.saveRun(startSession('daybook', 's', () => 1, { day: '2026-12-23' }));
    store.updateMeta('daybook', 0, asCount, () => 3);
    store.award('daybook', 40);
    const parsed = parseBackup(JSON.stringify(buildBackup(localStorage, '3.3.1')));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(Object.keys(parsed.entries).sort()).toEqual([
      'pv:modes:coins',
      'pv:modes:daybook:daily',
      'pv:modes:daybook:meta',
      'pv:modes:daybook:run',
    ]);
    resetProgress(localStorage);
    expect(create().coins()).toBe(0);
    expect(applyRestore(localStorage, parsed.entries)).toEqual({ ok: true });
    const restored = create();
    expect(restored.coins()).toBe(40);
    expect(restored.run('daybook', 1, asNumber)?.state).toBe(1);
    expect(restored.meta('daybook', 0, asCount)).toBe(3);
    expect(restored.daily('daybook').key).toBe('2026-12-23');
  });
});
