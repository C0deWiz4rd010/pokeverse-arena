import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { dailyKey } from '../../game/daily/daily';
import { ArenaProgressStore } from './arena-progress.store';

describe('ArenaProgressStore', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  const create = () => TestBed.inject(ArenaProgressStore);

  it('awards a badge once and persists it', () => {
    const store = create();
    store.awardBadge('fire');
    store.awardBadge('fire');
    expect(store.hasBadge('fire')).toBe(true);
    expect(store.badges().size).toBe(1);

    TestBed.resetTestingModule();
    expect(create().hasBadge('fire')).toBe(true);
  });

  it('accumulates coins and ignores non-positive amounts', () => {
    const store = create();
    store.addCoins(50);
    store.addCoins(0);
    store.addCoins(-10);
    expect(store.coins()).toBe(50);
    TestBed.resetTestingModule();
    expect(create().coins()).toBe(50);
  });

  it('keeps only the best star rating per gym', () => {
    const store = create();
    store.recordStars('water', 2);
    store.recordStars('water', 1);
    expect(store.starsFor('water')).toBe(2);
    store.recordStars('water', 3);
    expect(store.starsFor('water')).toBe(3);
  });

  it('crowns the champion and resets badges, stars and the crown (coins stay)', () => {
    const store = create();
    store.awardBadge('grass');
    store.recordStars('grass', 3);
    store.crown();
    store.addCoins(20);
    expect(store.isChampion()).toBe(true);

    store.reset();
    expect(store.badges().size).toBe(0);
    expect(store.isChampion()).toBe(false);
    expect(store.stars()).toEqual({});
    expect(store.coins()).toBe(20);
  });

  describe('rematch pay and the device clock', () => {
    const late = dailyKey(new Date('2026-05-01T23:59:59Z'));
    const early = dailyKey(new Date('2026-05-02T00:00:01Z'));
    const cleared = () => {
      const store = create();
      expect(store.claimGymPayout('fire', late)).toBe('first');
      store.awardBadge('fire');
      return store;
    };

    it('opens a new day at midnight UTC', () => {
      const store = cleared();
      expect(store.claimGymPayout('fire', late)).toBe('rematch');
      expect(store.claimGymPayout('fire', late)).toBe('none');
      expect(store.claimGymPayout('fire', early)).toBe('rematch');
    });

    it('pays once per date when the clock is switched to and fro', () => {
      const store = cleared();
      store.claimGymPayout('fire', late);
      store.claimGymPayout('fire', early);
      for (const day of [late, early, late, '2026-04-30', early]) {
        expect(store.claimGymPayout('fire', day)).toBe('none');
      }
    });

    it('pays again after a wrong later date, and a first win always', () => {
      const store = cleared();
      store.claimGymPayout('fire', '2026-05-11');
      expect(store.claimGymPayout('fire', early)).toBe('rematch');
      expect(store.claimGymPayout('water', '2026-04-30')).toBe('first');
    });

    it('reads what an older version saved', () => {
      localStorage.setItem('arena:badges', '["fire","water","grass"]');
      localStorage.setItem(
        'pv:arena:gym-paid',
        JSON.stringify({ v: 1, data: { fire: early, water: '' } }),
      );
      const store = create();
      expect(store.claimGymPayout('fire', late)).toBe('none');
      expect(store.claimGymPayout('water', late)).toBe('rematch');
      expect(store.claimGymPayout('grass', late)).toBe('rematch');
    });
  });

  it('survives corrupt stored data', () => {
    localStorage.setItem('pv:arena:badges', '{not json');
    localStorage.setItem('pv:arena:stars', '[[');
    localStorage.setItem('pv:arena:coins', 'abc');
    const store = create();
    expect(store.badges().size).toBe(0);
    expect(store.stars()).toEqual({});
    expect(store.coins()).toBe(0);
  });

  it('imports progress an older version stored under the raw arena:* keys', () => {
    localStorage.setItem('arena:badges', '["fire","bogus"]');
    localStorage.setItem('arena:champion', '1');
    localStorage.setItem('arena:coins', '75');
    localStorage.setItem('arena:stars', '{"fire":2}');
    const store = create();
    expect([...store.badges()]).toEqual(['fire']);
    expect(store.isChampion()).toBe(true);
    expect(store.coins()).toBe(75);
    expect(store.starsFor('fire')).toBe(2);
    expect(localStorage.getItem('arena:badges')).toBeNull();
    expect(localStorage.getItem('pv:arena:badges')).not.toBeNull();
  });

  describe('another tab', () => {
    const otherTab = (key: string, data: unknown): void => {
      localStorage.setItem(`pv:${key}`, JSON.stringify({ v: 1, data }));
    };
    const announce = (key: string): void => {
      window.dispatchEvent(new StorageEvent('storage', { key: `pv:${key}` }));
    };

    it('is picked up through the storage event', () => {
      const store = create();
      otherTab('arena:coins', 90);
      announce('arena:coins');
      otherTab('arena:badges', ['fire']);
      announce('arena:badges');
      otherTab('arena:champion', true);
      announce('arena:champion');
      otherTab('arena:stars', { fire: 3 });
      announce('arena:stars');
      expect(store.coins()).toBe(90);
      expect(store.hasBadge('fire')).toBe(true);
      expect(store.isChampion()).toBe(true);
      expect(store.starsFor('fire')).toBe(3);
    });

    it('is never overwritten, even before the event arrives', () => {
      const store = create();
      otherTab('arena:coins', 90);
      otherTab('arena:badges', ['fire']);
      otherTab('arena:stars', { fire: 3 });
      store.addCoins(10);
      store.awardBadge('water');
      store.recordStars('water', 2);
      expect(store.coins()).toBe(100);
      expect([...store.badges()].sort()).toEqual(['fire', 'water']);
      expect(store.stars()).toEqual({ fire: 3, water: 2 });
    });
  });

  it('keeps progress in memory when storage cannot be written', () => {
    const store = create();
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    store.addCoins(10);
    store.addCoins(10);
    store.awardBadge('fire');
    store.awardBadge('water');
    spy.mockRestore();
    expect(store.coins()).toBe(20);
    expect(store.badges().size).toBe(2);
  });
});
