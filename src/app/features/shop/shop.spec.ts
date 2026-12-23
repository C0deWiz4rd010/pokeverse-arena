import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DE } from '../../core/i18n/de.bundle';
import { appStore } from '../../core/storage/envelope-store';
import { ThemeService } from '../../core/theme/theme.service';
import { ConfirmService } from '../../core/ui/confirm/confirm.service';
import { ToastService } from '../../core/ui/toast/toast.service';
import { SHOP_ITEMS } from '../../game/shop/catalog';
import { ShopComponent } from './shop';

describe('ShopComponent', () => {
  let fixture: ComponentFixture<ShopComponent>;
  const el = () => fixture.nativeElement as HTMLElement;
  const text = (e: Element | null) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const card = (id: string) => el().querySelector(`[data-item="accent:${id}"]`)!;
  const cardText = (id: string) =>
    [...card(id).querySelectorAll('h3, p, button')].map(text).join(' ');
  const button = (id: string) => card(id).querySelector('button')!;
  const themeId = () => TestBed.inject(ThemeService).themeId();
  const toasts = () =>
    TestBed.inject(ToastService)
      .toasts()
      .map((t) => t.title);

  async function mount(): Promise<void> {
    fixture = TestBed.createComponent(ShopComponent);
    document.body.append(el());
    await fixture.whenStable();
  }
  async function answer(yes: boolean): Promise<void> {
    TestBed.inject(ConfirmService).answer(yes);
    await fixture.whenStable();
  }

  beforeEach(() => {
    localStorage.clear();
    appStore.write('arena:coins', 420);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    fixture.destroy();
    el().remove();
  });

  it('says in words what each colour costs, what is missing and what is worn', async () => {
    appStore.write('shop:owned', { 'accent:lagoon': 10, 'accent:meadow': 10 });
    TestBed.inject(ThemeService).setTheme('meadow');
    await mount();
    expect(text(el().querySelector('.balance'))).toBe('You have 400 coins');
    expect(text(el().querySelector('.count'))).toBe('2 of 5');
    expect(['lagoon', 'meadow', 'peach', 'moonlight'].map(cardText)).toEqual([
      'Lagoon Yours Wear',
      'Meadow Worn Take off',
      'Peach 400 coins Buy',
      'Moonlight 900 coins 500 coins missing',
    ]);
    expect(card('moonlight').querySelector('button')).toBeNull();
  });

  it('asks before it buys, wears the colour at once and keeps the focus on the card', async () => {
    await mount();
    button('lagoon').click();
    expect(TestBed.inject(ConfirmService).current()).toMatchObject({
      title: 'Buy {0}?',
      params: ['Lagoon', '150', '270'],
    });
    expect(appStore.read('shop:owned', null)).toBeNull();
    await answer(true);
    expect(appStore.read('shop:owned', null)).toEqual({ 'accent:lagoon': 150 });
    expect(cardText('lagoon')).toBe('Lagoon Worn Take off');
    expect(text(el().querySelector('.balance'))).toBe('You have 270 coins');
    expect(cardText('peach')).toBe('Peach 400 coins 130 coins missing');
    expect(themeId()).toBe('lagoon');
    expect(toasts()).toEqual(['Lagoon is yours now!']);
    expect(document.activeElement).toBe(button('lagoon'));
  });

  it('buys nothing after "Cancel"', async () => {
    await mount();
    button('lagoon').click();
    await answer(false);
    expect(appStore.read('shop:owned', null)).toBeNull();
    expect(cardText('lagoon')).toBe('Lagoon 150 coins Buy');
    expect(toasts()).toEqual([]);
  });

  it('takes a colour off and puts it on again with the same button', async () => {
    appStore.write('shop:owned', { 'accent:lagoon': 150 });
    TestBed.inject(ThemeService).setTheme('lagoon');
    await mount();
    const act = button('lagoon');
    act.click();
    await fixture.whenStable();
    expect(themeId()).toBe('aurora');
    expect(button('lagoon')).toBe(act);
    act.click();
    await fixture.whenStable();
    expect(themeId()).toBe('lagoon');
  });

  it('explains it when another tab spent the coins meanwhile, and does not lose the focus', async () => {
    await mount();
    button('peach').click();
    appStore.write('shop:owned', { 'accent:lagoon': 150 });
    await answer(true);
    expect(appStore.read('shop:owned', null)).toEqual({ 'accent:lagoon': 150 });
    expect(toasts()).toEqual(['You do not have enough coins. Nothing was bought.']);
    expect(cardText('peach')).toBe('Peach 400 coins 130 coins missing');
    expect(document.activeElement).toBe(card('peach').querySelector('h3'));
    expect(themeId()).toBe('aurora');
  });

  it('says so when it cannot be saved', async () => {
    await mount();
    button('lagoon').click();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    await answer(true);
    expect(toasts()).toContain('Could not be saved. Nothing was bought.');
    expect(cardText('lagoon')).toBe('Lagoon 150 coins Buy');
    expect(themeId()).toBe('aurora');
  });

  // The names reach the pipe as data, so the i18n check does not see them.
  it('names every item in German', () => {
    for (const { name } of SHOP_ITEMS) expect(DE[name], name).toBeTruthy();
  });
});
