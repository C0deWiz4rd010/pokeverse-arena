import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetProgress } from '../storage/backup';
import { DayPayStore } from './day-pay.store';

describe('DayPayStore', () => {
  const create = () => {
    TestBed.resetTestingModule();
    return TestBed.inject(DayPayStore);
  };

  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-23T12:00:00Z'));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('remembers the best result of the day over a reload', () => {
    const store = create();
    expect(store.paidToday('spire')).toBe(0);
    expect(store.claim('spire', 145)).toBe(145);
    const again = create();
    expect(again.claim('spire', 300)).toBe(155);
    expect(again.claim('spire', 200)).toBe(0);
    expect(again.paidToday('spire')).toBe(300);
  });

  it('pays again on the next day', () => {
    const store = create();
    store.claim('spire', 145);
    vi.setSystemTime(new Date('2026-12-24T00:01:00Z'));
    expect(store.paidToday('spire')).toBe(0);
    expect(store.claim('spire', 145)).toBe(145);
  });

  it('sees what another tab was paid', () => {
    const store = create();
    store.claim('spire', 100);
    localStorage.setItem(
      'pv:wallet:day',
      JSON.stringify({ v: 1, data: { day: '2026-12-23', paid: { spire: 250 } } }),
    );
    expect(store.claim('spire', 260)).toBe(10);
  });

  it('does not pay twice while storage is full', () => {
    const store = create();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    expect(store.claim('spire', 100)).toBe(100);
    expect(store.claim('spire', 100)).toBe(0);
    vi.restoreAllMocks();
    expect(store.claim('spire', 130)).toBe(30);
    expect(create().paidToday('spire')).toBe(130);
  });

  it('starts empty after a damaged value and after a reset', () => {
    localStorage.setItem('pv:wallet:day', '{"v":1,"data":7}');
    expect(create().claim('spire', 40)).toBe(40);
    resetProgress(localStorage);
    expect(create().paidToday('spire')).toBe(0);
  });
});
