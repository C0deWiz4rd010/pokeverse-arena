/** The way into the collector's book and out of it, through the whole page and its address. */
import { Location } from '@angular/common';
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { EMPTY_RIFT_META, type RiftMeta } from '../../../game/rift/meta';
import type { Pause } from '../controls/pause';
import { LOAD_OPTIONS, OptionsMenu, type MenuPage } from '../options/options-menu';
import { RIFT_VIEWS, type RiftViewOptions } from '../render/rift-view';
import { RiftComponent } from '../rift';
import { SilentView } from '../silent-view.testing';
import { RiftBookComponent } from './book-page';

const WAIT = { timeout: 8000, interval: 20 };
const BOOK = 'pv-rift-book';

describe('The way to the collector’s book', () => {
  let fixture: ComponentFixture<RiftComponent>;
  let el: HTMLElement;
  let router: Router;
  let load: (page: MenuPage) => Promise<unknown>;

  beforeEach(async () => {
    localStorage.clear();
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    load = () => Promise.resolve(RiftBookComponent);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        { provide: LOAD_OPTIONS, useValue: (page: MenuPage) => load(page) },
        {
          provide: RIFT_VIEWS,
          useValue: {
            supported: () => true,
            create: (options: RiftViewOptions) => new SilentView(options),
          },
        },
      ],
    });
    router = TestBed.inject(Router);
    // The app does this at its start; the back button of the browser needs it.
    router.setUpLocationChangeListener();
    await router.navigateByUrl('/play');
  });
  afterEach(() => {
    fixture.destroy();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  async function open(url: string, change: Partial<RiftMeta> = { runs: 1 }): Promise<void> {
    const data = { ...EMPTY_RIFT_META, last: 25, ...change };
    localStorage.setItem('pv:modes:rift:meta', JSON.stringify({ v: 1, data }));
    await router.navigateByUrl(url);
    fixture = TestBed.createComponent(RiftComponent);
    el = fixture.nativeElement as HTMLElement;
    document.body.append(el);
    await see('pv-rift-start');
  }
  const see = (selector: string) =>
    vi.waitFor(async () => {
      await fixture.whenStable();
      expect(el.querySelector(selector), selector).not.toBeNull();
    }, WAIT);
  const gone = (selector: string) =>
    vi.waitFor(async () => {
      await fixture.whenStable();
      expect(el.querySelector(selector), selector).toBeNull();
    }, WAIT);
  const at = (url: string) => vi.waitFor(() => expect(router.url).toBe(url), WAIT);
  const button = (inside: string, name: string) =>
    [...el.querySelectorAll<HTMLElement>(`${inside} button`)].find(
      (one) => one.textContent.trim() === name,
    );
  async function press(inside: string, name: string): Promise<HTMLElement> {
    await vi.waitFor(() => {
      expect(button(inside, name), name).toBeDefined();
      expect(button(inside, name)!.getAttribute('aria-disabled')).toBeNull();
    }, WAIT);
    const one = button(inside, name)!;
    one.focus();
    one.click();
    await fixture.whenStable();
    return one;
  }
  const back = () => TestBed.inject(Location).back();
  const pause = () => (fixture.componentInstance as unknown as { pause: Pause }).pause;

  it('leads there from the start page and back to the button, and adds nothing to the history', async () => {
    await open('/rift');
    const door = await press('pv-rift-start', 'Collector’s book');
    await see(BOOK);
    await at('/rift?book=all');
    await press(BOOK, 'Back');
    await gone(BOOK);
    await at('/rift');
    await vi.waitFor(() => expect(document.activeElement).toBe(door), WAIT);
    back();
    await at('/play');
  });

  it('closes with the back button of the browser and with Escape', async () => {
    await open('/rift');
    for (const leave of [
      back,
      () =>
        el
          .querySelector(`${BOOK} [role="dialog"]`)!
          .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
    ]) {
      await press('pv-rift-start', 'Collector’s book');
      await see(BOOK);
      await at('/rift?book=all');
      leave();
      await gone(BOOK);
      await at('/rift');
    }
  });

  it('opens by its address, and out of it the address before stays the one before', async () => {
    await open('/rift?hero=1&book=all', { runs: 0 });
    await see(BOOK);
    await press(BOOK, 'Back');
    await gone(BOOK);
    await at('/rift?hero=1');
    // Nobody has met anything yet, so there is no button for it.
    expect(button('pv-rift-start', 'Collector’s book')).toBeUndefined();
    back();
    await at('/play');
  });

  it('comes from the pause menu, and the fight stands still for all of it', async () => {
    await open('/rift');
    await press('pv-rift-start', 'Start the run');
    await see('pv-rift-hud');
    pause().open();
    await see('pv-rift-pause');
    await press('pv-rift-pause', 'Collector’s book');
    await see(BOOK);
    await at('/rift?book=all');
    back();
    await gone(BOOK);
    expect(pause().state()).toBe('menu');
    await at('/rift');
    // The forward button in the middle of a fight stops it first.
    pause().clear();
    await gone('pv-rift-pause');
    TestBed.inject(Location).forward();
    await see(BOOK);
    expect(pause().state()).toBe('menu');
  });

  it('survives whoever is quicker than the address', async () => {
    await open('/rift');
    const menu = fixture.debugElement.injector.get(OptionsMenu);
    void menu.open('book');
    await vi.waitFor(() => expect(menu.what()).toBe('book'), WAIT);
    menu.close();
    await gone(BOOK);
    await fixture.whenStable();
    await at('/rift');
    await menu.open('book');
    await at('/rift?book=all');
    menu.close();
    await menu.open('book');
    await see(BOOK);
    await at('/rift?book=all');
  });

  it('says so when it could not be fetched, and does not ask again with every page', async () => {
    let asked = 0;
    load = () => {
      asked++;
      return Promise.reject(new Error('offline'));
    };
    await open('/rift?book=all');
    await vi.waitFor(() => expect(el.textContent).toContain('book did not load'), WAIT);
    await at('/rift');
    await press('pv-rift-start', 'Start the run');
    await see('pv-rift-hud');
    expect(asked).toBe(1);
    expect(pause().state()).not.toBe('menu');
  });
});
