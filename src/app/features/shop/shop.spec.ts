import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DE } from '../../core/i18n/de.bundle';
import { appStore } from '../../core/storage/envelope-store';
import { ThemeService } from '../../core/theme/theme.service';
import { ConfirmService } from '../../core/ui/confirm/confirm.service';
import { ToastService } from '../../core/ui/toast/toast.service';
import { HeavyAssetPolicy } from '../../core/update/heavy-assets';
import { SHOP_ITEMS } from '../../game/shop/catalog';
import { ShopComponent } from './shop';

describe('ShopComponent', () => {
  let fixture: ComponentFixture<ShopComponent>;
  const el = () => fixture.nativeElement as HTMLElement;
  const text = (e: Element | null) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const card = (id: string) => el().querySelector(`[data-item="accent:${id}"]`)!;
  const cardText = (id: string) =>
    [...card(id).querySelectorAll('h3, p, button')].map(text).join(' ');
  const button = (id: string) => card(id).querySelector<HTMLButtonElement>('.act')!;
  const tryButton = (id: string) => card(id).querySelector<HTMLButtonElement>('.try')!;
  const accent = () => document.documentElement.style.getPropertyValue('--accent');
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
    document.documentElement.removeAttribute('style');
    appStore.write('arena:coins', 420);
    // jsdom has none: the small scenes on the cards never come into view.
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe = () => undefined;
        unobserve = () => undefined;
        disconnect = () => undefined;
      },
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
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
      'Peach 400 coins Try it on Buy',
      'Moonlight 900 coins 500 coins missing Try it on',
    ]);
    expect(button('moonlight')).toBeNull();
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
    expect(cardText('peach')).toBe('Peach 400 coins 130 coins missing Try it on');
    expect(themeId()).toBe('lagoon');
    expect(toasts()).toEqual(['Lagoon is yours now!']);
    expect(document.activeElement).toBe(button('lagoon'));
  });

  it('buys nothing after "Cancel"', async () => {
    await mount();
    button('lagoon').click();
    await answer(false);
    expect(appStore.read('shop:owned', null)).toBeNull();
    expect(cardText('lagoon')).toBe('Lagoon 150 coins Try it on Buy');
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
    expect(cardText('peach')).toBe('Peach 400 coins 130 coins missing Try it on');
    expect(document.activeElement).toBe(card('peach').querySelector('h3'));
    expect(themeId()).toBe('aurora');
  });

  it('keeps the focus on the card when a purchase in another tab takes its button away', async () => {
    const buyElsewhere = async (owned: Record<string, number>): Promise<void> => {
      appStore.write('shop:owned', owned);
      appStore.handleStorageEvent({ key: 'pv:shop:owned' });
      await fixture.whenStable();
    };
    await mount();
    tryButton('peach').focus();
    tryButton('peach').click();
    await fixture.whenStable();
    await buyElsewhere({ 'accent:peach': 100 });
    expect(cardText('peach')).toBe('Peach Yours Wear');
    expect(document.activeElement).toBe(button('peach'));
    // The coins are gone, and with them the button to buy it.
    button('lagoon').focus();
    await buyElsewhere({ 'accent:peach': 400 });
    expect(button('lagoon')).toBeNull();
    expect(document.activeElement).toBe(card('lagoon').querySelector('h3'));
    // A button that stays keeps the focus.
    tryButton('orchid').focus();
    await buyElsewhere({ 'accent:peach': 410 });
    expect(document.activeElement).toBe(tryButton('orchid'));
  });

  it('says so when it cannot be saved', async () => {
    await mount();
    button('lagoon').click();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    await answer(true);
    expect(toasts()).toContain('Could not be saved. Nothing was bought.');
    expect(cardText('lagoon')).toBe('Lagoon 150 coins Try it on Buy');
    expect(themeId()).toBe('aurora');
  });

  it('shows a colour on trial without saving it, one at a time', async () => {
    await mount();
    tryButton('moonlight').click();
    await fixture.whenStable();
    expect(accent()).toBe('#d7def5');
    expect(themeId()).toBe('aurora');
    expect(text(tryButton('moonlight'))).toBe('Stop trying');
    tryButton('peach').click();
    await fixture.whenStable();
    expect(accent()).toBe('#ffb59e');
    expect(text(tryButton('moonlight'))).toBe('Try it on');
    tryButton('peach').click();
    expect(accent()).toBe('');
    expect(localStorage.getItem('pv:theme:accent')).toBeNull();
  });

  it('takes the trial off when the page is left', async () => {
    appStore.write('shop:owned', { 'accent:meadow': 150 });
    TestBed.inject(ThemeService).setTheme('meadow');
    await mount();
    tryButton('lagoon').click();
    expect(accent()).toBe('#4fe3d0');
    fixture.destroy();
    expect(accent()).toBe('#b9e86b');
  });

  it('keeps the trial after "Cancel" and ends it with the purchase', async () => {
    await mount();
    tryButton('lagoon').click();
    button('lagoon').click();
    await answer(false);
    expect(accent()).toBe('#4fe3d0');
    button('lagoon').click();
    await answer(true);
    expect(themeId()).toBe('lagoon');
    expect(TestBed.inject(ThemeService).previewId()).toBeNull();
    expect(tryButton('lagoon')).toBeNull();
  });

  const frame = (id: string) => el().querySelector(`[data-item="frame:${id}"]`)!;
  const frameButton = (id: string, kind: 'act' | 'try') =>
    frame(id).querySelector<HTMLButtonElement>(`.${kind}`)!;
  const sample = () => el().querySelector<HTMLElement>('.sample .card')!;
  const sampleFrame = () => sample().style.getPropertyValue('--frame-ornaments');
  const sampleText = () => [...sample().children].map(text).join(' ');

  it('tries a frame on at the sample card, in the colour on screen, without saving', async () => {
    await mount();
    expect(sampleText()).toBe('Your trainer card No frame');
    expect(sampleFrame()).toBe('');
    // Without a picture the border of the frame would show in forced colours.
    expect(sample().classList).not.toContain('framed');
    frameButton('crystal', 'try').click();
    await fixture.whenStable();
    expect(sampleText()).toBe('Your trainer card Crystal edge');
    expect(sampleFrame()).toContain('%236ce0ff');
    tryButton('peach').click();
    await fixture.whenStable();
    expect(sampleFrame()).toContain('%23ffb59e');
    frameButton('crystal', 'try').click();
    await fixture.whenStable();
    expect(sampleFrame()).toBe('');
    expect(localStorage.getItem('pv:shop:worn')).toBeNull();
  });

  it('sells a frame, puts it on at once and takes it off with the same button', async () => {
    await mount();
    frameButton('double', 'try').click();
    frameButton('double', 'act').click();
    await answer(true);
    expect(appStore.read('shop:owned', null)).toEqual({ 'frame:double': 150 });
    expect(appStore.read('shop:worn', null)).toEqual({ frame: 'frame:double' });
    expect(sampleText()).toBe('Your trainer card Double line');
    expect(toasts()).toEqual(['Double line is yours now!']);
    const act = frameButton('double', 'act');
    expect(document.activeElement).toBe(act);
    expect(text(act)).toBe('Take off');
    act.click();
    await fixture.whenStable();
    expect(sampleText()).toBe('Your trainer card No frame');
    expect(text(act)).toBe('Wear');
    expect(themeId()).toBe('aurora');
  });

  it('ends the try of another frame with the purchase', async () => {
    await mount();
    frameButton('crystal', 'try').click();
    await fixture.whenStable();
    frameButton('double', 'act').click();
    await answer(false);
    expect(sampleText()).toBe('Your trainer card Crystal edge');
    frameButton('double', 'act').click();
    await answer(true);
    expect(sampleText()).toBe('Your trainer card Double line');
    expect(text(frameButton('crystal', 'try'))).toBe('Try it on');
  });

  const background = (id: string, kind: 'act' | 'try') =>
    el().querySelector<HTMLButtonElement>(`[data-item="backdrop:${id}"] .${kind}`)!;
  const stage = () => el().querySelector<HTMLElement>('.stage')!;
  const stageText = () => [...stage().querySelectorAll('strong, .plate span')].map(text).join(' ');
  const scenery = async () => {
    await fixture.whenStable();
    return stage().querySelector('pv-battle-backdrop')?.getAttribute('data-scenery') ?? null;
  };

  it('tries a battle background on without saving it, also one that is too expensive', async () => {
    await mount();
    expect(stageText()).toBe('Your battlefield No background');
    expect(await scenery()).toBeNull();
    background('league', 'try').click();
    await vi.waitFor(async () => expect(await scenery()).toBe('league'));
    expect(stageText()).toBe('Your battlefield League hall');
    background('league', 'try').click();
    expect(await scenery()).toBeNull();
    expect(localStorage.getItem('pv:shop:worn')).toBeNull();
  });

  it('scrolls the pressed button out from under the sample when a try starts', async () => {
    const shown: Element[] = [];
    // jsdom has no scrollIntoView.
    Element.prototype.scrollIntoView = function (this: Element) {
      shown.push(this);
    };
    try {
      await mount();
      background('forest', 'try').click();
      await fixture.whenStable();
      expect(shown).toEqual([background('forest', 'try')]);
      // The sample leaves again, so nothing has to move.
      background('forest', 'try').click();
      await fixture.whenStable();
      expect(shown).toHaveLength(1);
      frameButton('dots', 'try').click();
      await fixture.whenStable();
      expect(shown[1]).toBe(frameButton('dots', 'try'));
    } finally {
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    }
  });

  it('sells a battle background and puts it on next to the frame', async () => {
    appStore.write('shop:owned', { 'frame:dots': 0 });
    appStore.write('shop:worn', { frame: 'frame:dots' });
    await mount();
    background('beach', 'act').click();
    await answer(true);
    const worn = { frame: 'frame:dots', backdrop: 'backdrop:beach' };
    expect(appStore.read('shop:worn', null)).toEqual(worn);
    expect(stageText()).toBe('Your battlefield Beach');
    expect(themeId()).toBe('aurora');
    const act = background('beach', 'act');
    expect(document.activeElement).toBe(act);
    act.click();
    await fixture.whenStable();
    expect(stageText()).toBe('Your battlefield No background');
    expect(appStore.read('shop:worn', null)).toEqual({ frame: 'frame:dots' });
  });

  it('loads no scenes on Data Saver and says that battles stay plain', async () => {
    vi.spyOn(TestBed.inject(HeavyAssetPolicy), 'decorPictures').mockReturnValue(false);
    await mount();
    background('beach', 'try').click();
    expect(await scenery()).toBeNull();
    expect(el().querySelector('.scene')).toBeNull();
    expect(text(el())).toContain('backgrounds stay off here and in battles.');
  });

  it('tells how to get coins, closed at first', async () => {
    await mount();
    const earn = el().querySelector('details')!;
    expect(earn.open).toBe(false);
    expect(text(earn.querySelector('summary'))).toBe('How do I get coins?');
    for (const line of earn.querySelectorAll('li')) expect(DE[text(line)]).toBeTruthy();
    expect(earn.querySelectorAll('li')).toHaveLength(6);
  });

  // The names reach the pipe as data, so the i18n check does not see them.
  it('names every item in German', () => {
    for (const { name } of SHOP_ITEMS) expect(DE[name], name).toBeTruthy();
  });
});
