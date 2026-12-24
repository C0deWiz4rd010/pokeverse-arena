import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SHOP_ITEMS } from '../../game/shop/catalog';
import { accentItem, readOwned } from '../../game/shop/owned';
import { appStore } from '../storage/envelope-store';
import { ACCENT_THEMES, ThemeService } from '../theme/theme.service';
import { ShopStore } from './shop.store';

describe('ShopStore', () => {
  const stored = () => readOwned(appStore);

  beforeEach(() => {
    localStorage.clear();
    appStore.write('arena:coins', 420);
  });
  afterEach(() => vi.restoreAllMocks());

  it('buys once: a second try pays nothing', () => {
    const shop = TestBed.inject(ShopStore);
    expect(shop.buy('accent:lagoon')).toBe('bought');
    expect(shop.buy('accent:lagoon')).toBe('owned');
    expect(shop.wallet()).toMatchObject({ total: 420, spent: 150, balance: 270 });
    expect(stored()).toEqual({ 'accent:lagoon': 150 });
  });

  it('wears only a frame that was bought, and takes it off again', () => {
    const shop = TestBed.inject(ShopStore);
    expect(shop.wear('frame:dots')).toBe(false);
    expect(shop.buy('frame:dots')).toBe('bought');
    expect(shop.wornOf('frame')).toBeNull();
    expect(shop.wear('frame:dots')).toBe(true);
    expect(shop.wornOf('frame')).toBe('frame:dots');
    expect(appStore.read('shop:worn', null)).toEqual({ frame: 'frame:dots' });
    expect(shop.takeOff('frame')).toBe(true);
    expect(shop.wornOf('frame')).toBeNull();
    expect(appStore.read('shop:worn', null)).toEqual({});
  });

  it('wears a frame and a battle background at the same time', () => {
    appStore.write('shop:owned', { 'frame:dots': 150, 'backdrop:cave': 400 });
    const shop = TestBed.inject(ShopStore);
    expect(shop.wear('frame:dots')).toBe(true);
    expect(shop.wear('backdrop:cave')).toBe(true);
    expect(appStore.read('shop:worn', null)).toEqual({
      frame: 'frame:dots',
      backdrop: 'backdrop:cave',
    });
    expect(shop.takeOff('frame')).toBe(true);
    expect(shop.wornOf('backdrop')).toBe('backdrop:cave');
  });

  it('follows a frame worn in another tab', () => {
    appStore.write('shop:owned', { 'frame:stars': 400 });
    const shop = TestBed.inject(ShopStore);
    appStore.write('shop:worn', { frame: 'frame:stars' });
    appStore.handleStorageEvent({ key: 'pv:shop:worn' });
    expect(shop.wornOf('frame')).toBe('frame:stars');
  });

  it('lets the theme service wear the colour at once', () => {
    const theme = TestBed.inject(ThemeService);
    TestBed.inject(ShopStore).buy('accent:lagoon');
    theme.setTheme('lagoon');
    expect(theme.themeId()).toBe('lagoon');
  });

  // The other tab writes without this one hearing of it: the dialog may be open for minutes.
  it('sees what another tab bought: no coin is spent twice and no item is lost', () => {
    const shop = TestBed.inject(ShopStore);
    appStore.write('shop:owned', { 'accent:meadow': 150 });
    expect(shop.wallet().balance).toBe(420);
    expect(shop.buy('accent:peach')).toBe('coins');
    expect(shop.buy('accent:meadow')).toBe('owned');
    expect(shop.wallet().balance).toBe(270);
    expect(shop.buy('accent:lagoon')).toBe('bought');
    expect(stored()).toEqual({ 'accent:meadow': 150, 'accent:lagoon': 150 });
    expect(shop.wallet().balance).toBe(120);
  });

  it.each([
    ['arena:coins', 1000],
    ['spire:meta', { bankedCoins: 580 }],
    ['tournaments:stats', { runs: 1, titles: 1, prizes: 580, pickemHits: 0 }],
    ['modes:coins', { total: 580 }],
  ])('follows coins earned in another tab: %s', (key, value) => {
    const shop = TestBed.inject(ShopStore);
    expect(shop.wallet().balance).toBe(420);
    appStore.write(key, value);
    appStore.handleStorageEvent({ key: `pv:${key}` });
    expect(shop.wallet().balance).toBe(1000);
  });

  it('buys nothing when it cannot be saved', () => {
    const shop = TestBed.inject(ShopStore);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    expect(shop.buy('accent:lagoon')).toBe('unsaved');
    expect(shop.owned()).toEqual({});
    expect(shop.wallet().balance).toBe(420);
    expect(TestBed.inject(ThemeService).choices()).toHaveLength(5);
  });

  it('sells exactly the colours that are not free, under the same name', () => {
    const colours = SHOP_ITEMS.filter((i) => i.kind === 'accent');
    expect(colours.map((i) => [i.id, i.name])).toEqual(
      ACCENT_THEMES.filter((t) => t.shop).map((t) => [accentItem(t.id), t.name]),
    );
  });
});
