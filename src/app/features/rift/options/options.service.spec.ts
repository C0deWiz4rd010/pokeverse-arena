import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HapticsService } from '../../../core/haptics/haptics.service';
import { DEFAULT_OPTIONS } from './options';
import { RiftOptionsService } from './options.service';

const KEY = 'pv:rift:options';

describe('RiftOptionsService', () => {
  const reducedMotion = signal(false);
  const enabled = signal(true);
  let supported: boolean;

  /** As on the next visit. */
  function visit(): RiftOptionsService {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [{ provide: HapticsService, useValue: { supported, enabled, reducedMotion } }],
    });
    return TestBed.inject(RiftOptionsService);
  }

  beforeEach(() => {
    localStorage.clear();
    reducedMotion.set(false);
    enabled.set(true);
    supported = true;
  });
  afterEach(() => localStorage.clear());

  it('keeps a choice for the next visit, under a key of its own', () => {
    visit().set({ damagePct: 40, swap: true });
    expect(JSON.parse(localStorage.getItem(KEY)!)).toMatchObject({
      v: 1,
      data: { damagePct: 40, swap: true, auto: null },
    });
    const again = visit();
    expect(again.all()).toEqual({ ...DEFAULT_OPTIONS, damagePct: 40, swap: true });
    expect(again.help()).toEqual({ tempo: 100, warnPct: 100, damagePct: 40 });
  });

  it('repairs a damaged value field by field', () => {
    localStorage.setItem(KEY, JSON.stringify({ v: 1, data: { tempo: 3, warnPct: 130 } }));
    expect(visit().all()).toEqual({ ...DEFAULT_OPTIONS, warnPct: 130 });
    localStorage.setItem(KEY, '{"v":1,"da');
    expect(visit().all()).toEqual(DEFAULT_OPTIONS);
  });

  it('follows the device until somebody chooses', () => {
    const options = visit();
    expect([options.calm(), options.buzz()]).toEqual([false, true]);
    reducedMotion.set(true);
    enabled.set(false);
    expect([options.calm(), options.buzz()]).toEqual([true, false]);
    options.set({ calm: false, buzz: true });
    expect([options.calm(), options.buzz()]).toEqual([false, true]);
    options.reset();
    expect([options.calm(), options.buzz()]).toEqual([true, false]);
    expect(options.all()).toEqual(DEFAULT_OPTIONS);
  });

  it('forgets with a reset what you see there, but not that you know the game', () => {
    const options = visit();
    options.set({ tempo: 70, taught: true });
    options.reset();
    expect(options.all()).toEqual({ ...DEFAULT_OPTIONS, taught: true });
  });

  it('never vibrates on a device that cannot', () => {
    supported = false;
    const options = visit();
    options.set({ buzz: true });
    expect(options.buzz()).toBe(false);
  });

  it('takes over what another window has changed', () => {
    const options = visit();
    const value = JSON.stringify({ v: 1, data: { ...DEFAULT_OPTIONS, tempo: 70 } });
    localStorage.setItem(KEY, value);
    window.dispatchEvent(
      new StorageEvent('storage', { key: KEY, newValue: value, storageArea: localStorage }),
    );
    expect(options.help().tempo).toBe(70);
  });
});
