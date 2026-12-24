import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { appStore } from '../../core/storage/envelope-store';
import { ShopLinkComponent } from './shop-link';

describe('ShopLinkComponent', () => {
  async function link(): Promise<string | null | undefined> {
    const fixture = TestBed.createComponent(ShopLinkComponent);
    await fixture.whenStable();
    return (fixture.nativeElement as HTMLElement).querySelector('a')?.getAttribute('href');
  }

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });

  it('leads to the shop only when the coins are enough for something', async () => {
    appStore.write('arena:coins', 149);
    expect(await link()).toBeUndefined();
    // The end screen comes right after a payout, which the shop has not heard of.
    appStore.write('arena:coins', 150);
    expect(await link()).toBe('/shop');
  });

  it('stays when another tab spends the coins, so the focus is not lost', async () => {
    appStore.write('arena:coins', 150);
    const fixture = TestBed.createComponent(ShopLinkComponent);
    await fixture.whenStable();
    appStore.write('shop:owned', { 'accent:lagoon': 150 });
    appStore.handleStorageEvent({ key: 'pv:shop:owned' });
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector('a')).not.toBeNull();
  });
});
