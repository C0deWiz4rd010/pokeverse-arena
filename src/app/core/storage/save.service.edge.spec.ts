import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SaveService } from './save.service';
import { ToastService } from '../ui/toast/toast.service';
import { appStore } from './envelope-store';
import { asIdList } from './guards';

describe('SaveService edge cases', () => {
  let svc: SaveService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    svc = TestBed.inject(SaveService);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    Reflect.deleteProperty(navigator, 'storage');
  });

  describe('remove', () => {
    it('deletes a stored value so reads fall back again', () => {
      svc.write('k', 1);
      svc.remove('k');
      expect(localStorage.getItem('pv:k')).toBeNull();
      expect(svc.read('k', 'gone')).toBe('gone');
    });
  });

  it('passes guards through to the store', () => {
    svc.write('ids', [4, 'x']);
    expect(svc.read('ids', [], asIdList)).toEqual([4]);
  });

  describe('requestPersistence', () => {
    const setStorage = (s: unknown): void => {
      Object.defineProperty(navigator, 'storage', { value: s, configurable: true });
    };
    const flush = () => new Promise((r) => setTimeout(r));

    it('is not asked at startup, only after the first successful write — and only once', async () => {
      const persist = vi.fn(() => Promise.resolve(true));
      setStorage({ persisted: () => Promise.resolve(false), persist });
      await flush();
      expect(persist).not.toHaveBeenCalled();
      svc.write('a', 1);
      svc.write('b', 2);
      await flush();
      expect(persist).toHaveBeenCalledTimes(1);
    });

    it('does not re-request when storage is already persisted', async () => {
      const persist = vi.fn();
      setStorage({ persisted: () => Promise.resolve(true), persist });
      svc.write('a', 1);
      await flush();
      expect(persist).not.toHaveBeenCalled();
    });

    it('survives a missing API and a throwing browser', async () => {
      setStorage(undefined);
      expect(() => svc.requestPersistence()).not.toThrow();
      const other = TestBed.runInInjectionContext(() => new SaveService());
      setStorage({
        persisted: () => Promise.reject(new Error('nope')),
        persist: () => Promise.resolve(true),
      });
      other.requestPersistence();
      await flush();
    });
  });

  it('shows an informational toast on the first failed write', () => {
    const toast = TestBed.inject(ToastService);
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => undefined,
    });
    svc.write('k', 1);
    const t = toast.toasts()[0]!;
    expect(t.title).toBe('Progress could not be saved');
    expect(t.kind).toBe('info');
    expect(t.icon).toBe('download');
  });

  it('covers writes from the pure game modules (shared store) as well', () => {
    const toast = TestBed.inject(ToastService);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    appStore.write('spire:meta', { any: 1 });
    expect(toast.toasts()[0]?.title).toBe('Progress could not be saved');
  });

  it('forwards changes made in another tab', () => {
    const fn = vi.fn();
    svc.onExternalChange('fusion:dex', fn);
    appStore.handleStorageEvent({ key: 'pv:fusion:dex' });
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
