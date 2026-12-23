import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OTHER_TABS_WAIT, SaveService } from './save.service';
import { ToastService } from '../ui/toast/toast.service';
import { PAGE_RELOAD } from '../update/page-reload';

describe('SaveService', () => {
  let svc: SaveService;

  beforeEach(() => {
    localStorage.clear();
    svc = TestBed.inject(SaveService);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('round-trips values in a versioned envelope', () => {
    expect(svc.write('k', { a: 1 })).toBe(true);
    expect(JSON.parse(localStorage.getItem('pv:k') as string)).toEqual({ v: 1, data: { a: 1 } });
    expect(svc.read('k', null)).toEqual({ a: 1 });
  });

  it('keeps a backup of unreadable data and returns the fallback', () => {
    localStorage.setItem('pv:k', '{broken');
    expect(svc.read('k', 'fallback')).toBe('fallback');
    expect(localStorage.getItem('pv:k:corrupt')).toBe('{broken');
  });

  it('reports a failed write once instead of losing it silently', () => {
    const toast = TestBed.inject(ToastService);
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => undefined,
    });
    expect(svc.write('k', 1)).toBe(false);
    expect(svc.write('k', 2)).toBe(false);
    expect(toast.toasts().length).toBe(1);
  });

  describe('while another tab replaces the save', () => {
    const reload = vi.fn<() => void>();

    function newTab(): SaveService {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          { provide: PAGE_RELOAD, useValue: reload },
          { provide: OTHER_TABS_WAIT, useValue: 0 },
        ],
      });
      return TestBed.inject(SaveService);
    }
    /** `storage` events fire only in other tabs: what one tab sends is recorded, then replayed. */
    async function sent(run: (tab: SaveService) => Promise<void> | void): Promise<StorageEvent[]> {
      const tab = newTab();
      const set = vi.spyOn(Storage.prototype, 'setItem');
      const done = run(tab);
      await vi.advanceTimersByTimeAsync(0);
      await done;
      const events = set.mock.calls.map(
        ([key, newValue]) => new StorageEvent('storage', { key, newValue }),
      );
      set.mockRestore();
      return events;
    }
    const hear = (events: StorageEvent[]) => events.forEach((e) => window.dispatchEvent(e));
    const hold = () => sent((tab) => tab.holdOthers());

    beforeEach(() => {
      vi.useFakeTimers();
      reload.mockClear();
    });
    afterEach(() => vi.useRealTimers());

    it('writes its last state once, then stops writing', async () => {
      const held = await hold();
      svc = newTab();
      const last = vi.fn(() => svc.write('k', 'last step'));
      svc.onCopy(last);
      hear(held);
      expect(last).toHaveBeenCalledTimes(1);
      expect(svc.read('k', null)).toBe('last step');
      expect(svc.write('k', 'later')).toBe(false);
      expect(reload).not.toHaveBeenCalled();
    });

    it('writes nothing any more when it hears of it late', async () => {
      const held = await hold();
      svc = newTab();
      const last = vi.fn(() => true);
      svc.onCopy(last);
      await vi.advanceTimersByTimeAsync(1000);
      hear(held);
      expect(last).not.toHaveBeenCalled();
      expect(svc.write('k', 'later')).toBe(false);
    });

    it('reloads once the save is replaced, and leaves nothing behind', async () => {
      const replaced = await sent(async (tab) => {
        await tab.holdOthers();
        tab.announceReplaced();
      });
      expect(localStorage.length).toBe(0);
      svc = newTab();
      window.dispatchEvent(new StorageEvent('storage', { key: 'pv:k', newValue: '1' }));
      expect(reload).not.toHaveBeenCalled();
      hear(replaced);
      expect(reload).toHaveBeenCalledTimes(1);
      await vi.runAllTimersAsync();
      expect(svc.write('k', 'old')).toBe(false);
    });

    it('goes on saving when the save was not replaced after all', async () => {
      const held = await hold();
      const released = await sent((tab) => tab.releaseOthers());
      expect(localStorage.length).toBe(0);
      svc = newTab();
      let step = 1;
      svc.onCopy(() => svc.write('k', step));
      hear(held);
      step = 2;
      hear(released);
      expect(svc.read('k', null)).toBe(2);
      expect(svc.write('k', 3)).toBe(true);
      expect(reload).not.toHaveBeenCalled();
    });

    it('goes on saving when the other tab was closed in the middle', async () => {
      const held = await hold();
      svc = newTab();
      hear(held);
      expect(svc.write('k', 1)).toBe(false);
      await vi.runAllTimersAsync();
      expect(svc.write('k', 1)).toBe(true);
    });

    it('is not stopped by another tab while it replaces the save itself', async () => {
      const held = await hold();
      svc = newTab();
      const mine = svc.holdOthers();
      hear(held);
      await vi.runAllTimersAsync();
      await mine;
      expect(svc.write('k', 1)).toBe(true);
    });
  });
});
