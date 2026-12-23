import { beforeEach, describe, expect, it } from 'vitest';
import { appStore } from '../../core/storage/envelope-store';
import { readWallet, walletOf } from './wallet';

describe('wallet', () => {
  beforeEach(() => localStorage.clear());

  it('sums the per-mode earnings into one balance (bad values count as 0)', () => {
    expect(walletOf({ arena: 10, spire: 20, tournaments: 30, modes: 40 }).total).toBe(100);
    expect(walletOf({ arena: -5, spire: Number.NaN, tournaments: 7.9, modes: -1 })).toEqual({
      arena: 0,
      spire: 0,
      tournaments: 7,
      modes: 0,
      total: 7,
      spent: 0,
      balance: 7,
    });
  });

  it('reads every source from storage', () => {
    appStore.write('arena:coins', 120);
    appStore.write('spire:meta', { bankedCoins: 30 });
    appStore.write('tournaments:history', [{ playerWon: true, prize: 50, placement: 1 }]);
    appStore.write('modes:coins', { total: 40 });
    expect(readWallet(appStore)).toEqual({
      arena: 120,
      spire: 30,
      tournaments: 50,
      modes: 40,
      total: 240,
      spent: 0,
      balance: 240,
    });
  });

  it('takes purchases from the balance, never from what was earned', () => {
    appStore.write('arena:coins', 500);
    appStore.write('shop:owned', { 'accent:lagoon': 150, 'accent:peach': 100 });
    expect(readWallet(appStore)).toMatchObject({ total: 500, spent: 250, balance: 250 });
  });

  it('never shows a negative balance', () => {
    appStore.write('arena:coins', 100);
    appStore.write('shop:owned', { 'accent:lagoon': 150 });
    expect(readWallet(appStore)).toMatchObject({ total: 100, spent: 150, balance: 0 });
  });

  it('starts empty', () => {
    expect(readWallet(appStore).total).toBe(0);
  });
});
