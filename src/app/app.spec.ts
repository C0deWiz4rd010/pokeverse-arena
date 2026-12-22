import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './app';
import { I18nService } from './core/i18n/i18n.service';
import { ConfirmService } from './core/ui/confirm/confirm.service';
import { APP_VERSION } from './core/version';
import { NAV_PAGES } from './core/pages/app-pages';

interface AppInternals {
  paletteOpen: () => boolean;
  menuOpen: () => boolean;
  scrolled: () => boolean;
  showToTop: () => boolean;
}

describe('App shell', () => {
  let fixture: ComponentFixture<App>;
  let el: HTMLElement;
  const internals = (): AppInternals => fixture.componentInstance as unknown as AppInternals;

  beforeEach(async () => {
    localStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await fixture.whenStable();
    el = fixture.nativeElement as HTMLElement;
  });
  afterEach(() => {
    vi.restoreAllMocks();
    // Spec files share one environment: never leak a stubbed requestAnimationFrame / matchMedia.
    vi.unstubAllGlobals();
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
  });

  it('offers a skip link to the main landmark', () => {
    const skip = el.querySelector('a.skip-link')!;
    expect(skip.getAttribute('href')).toBe('#main-content');
    const main = el.querySelector('main')!;
    expect(main.id).toBe('main-content');
    expect(main.getAttribute('tabindex')).toBe('-1');
  });

  it('skip link focuses main without changing the (hash) route', () => {
    document.body.appendChild(el);
    const before = location.hash;
    const skip = el.querySelector('a.skip-link') as HTMLAnchorElement;
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    skip.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect(document.activeElement?.id).toBe('main-content');
    expect(location.hash).toBe(before);
  });

  it('marks the current page in the main nav with aria-current', async () => {
    await TestBed.inject(Router).navigateByUrl('/arena');
    fixture.detectChanges();
    await fixture.whenStable();
    const arena = el.querySelector('nav#site-nav a[href="/arena"]')!;
    expect(arena.getAttribute('aria-current')).toBe('page');
    expect(el.querySelector('nav#site-nav a[href="/pokedex"]')!.hasAttribute('aria-current')).toBe(
      false,
    );
  });

  it('uses distinct icons for Type Lab and Fusion', () => {
    const svg = (href: string) =>
      el.querySelector(`nav#site-nav a[href="${href}"] .nav-icon svg`)!.innerHTML;
    expect(svg('/fusion')).not.toBe(svg('/type-lab'));
  });

  it('keeps the toast region and confirm host live under any overlay', () => {
    expect(el.querySelector('pv-toasts')!.hasAttribute('data-keep-live')).toBe(true);
    expect(el.querySelector('pv-confirm-host')!.hasAttribute('data-keep-live')).toBe(true);
  });

  it('closes the burger menu on Escape and hands focus back to the burger', () => {
    document.body.appendChild(el);
    const burger = el.querySelector('button.burger') as HTMLButtonElement;
    burger.click();
    fixture.detectChanges();
    expect(internals().menuOpen()).toBe(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(internals().menuOpen()).toBe(false);
    expect(document.activeElement).toBe(burger);
  });

  it('closes the burger menu on a press outside the header, not inside it', () => {
    (el.querySelector('button.burger') as HTMLButtonElement).click();
    fixture.detectChanges();
    el.querySelector('header')!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(internals().menuOpen()).toBe(true);
    el.querySelector('main')!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(internals().menuOpen()).toBe(false);
  });

  it('closes the burger menu on any navigation', async () => {
    (el.querySelector('button.burger') as HTMLButtonElement).click();
    fixture.detectChanges();
    await TestBed.inject(Router).navigateByUrl('/spire');
    expect(internals().menuOpen()).toBe(false);
  });

  it('ignores Ctrl+K while a confirmation is pending', () => {
    void TestBed.inject(ConfirmService).ask({ title: 'Sure?' });
    const e = new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, cancelable: true });
    document.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    expect(internals().paletteOpen()).toBe(false);
    TestBed.inject(ConfirmService).answer(false);
  });

  it('renders every destination of the registry in the main nav', () => {
    const links = Array.from(el.querySelectorAll('nav#site-nav a'));
    expect(links.map((a) => a.getAttribute('href'))).toEqual(NAV_PAGES.map((p) => p.path));
    for (const a of links) {
      expect(a.querySelector('.nav-icon')!.getAttribute('aria-hidden')).toBe('true');
    }
    expect(el.querySelector('nav#site-nav')!.getAttribute('aria-label')).toBe('Main');
    // the burger stays in the DOM; CSS shows it only while the header is compact
    expect(el.querySelector('header')!.classList.contains('compact')).toBe(false);
  });

  it('feeds the same destinations to the bottom nav and mounts toasts + install prompt', () => {
    expect(el.querySelector('pv-bottom-nav')).not.toBeNull();
    expect(el.querySelector('pv-toasts')).not.toBeNull();
    expect(el.querySelector('pv-install-prompt')).not.toBeNull();
  });

  it('toggles the mobile menu with correct ARIA state', () => {
    const burger = el.querySelector('button.burger') as HTMLButtonElement;
    expect(burger.getAttribute('aria-controls')).toBe('site-nav');
    expect(burger.getAttribute('aria-expanded')).toBe('false');
    burger.click();
    fixture.detectChanges();
    expect(burger.getAttribute('aria-expanded')).toBe('true');
    expect(el.querySelector('nav#site-nav')!.classList.contains('open')).toBe(true);
    burger.click();
    fixture.detectChanges();
    expect(el.querySelector('nav#site-nav')!.classList.contains('open')).toBe(false);
  });

  it('closes the menu when a nav link is chosen', async () => {
    (el.querySelector('button.burger') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(internals().menuOpen()).toBe(true);
    (el.querySelector('nav#site-nav a') as HTMLElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(internals().menuOpen()).toBe(false);
  });

  it('Ctrl+K toggles the command palette and closes the menu', () => {
    (el.querySelector('button.burger') as HTMLButtonElement).click();
    const press = (init: KeyboardEventInit): KeyboardEvent => {
      const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
      document.dispatchEvent(e);
      return e;
    };
    const first = press({ key: 'k', ctrlKey: true });
    expect(first.defaultPrevented).toBe(true);
    expect(internals().paletteOpen()).toBe(true);
    expect(internals().menuOpen()).toBe(false);
    press({ key: 'K', metaKey: true });
    expect(internals().paletteOpen()).toBe(false);
  });

  it('ignores a plain K or other shortcuts', () => {
    const plain = new KeyboardEvent('keydown', { key: 'k', cancelable: true });
    document.dispatchEvent(plain);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', ctrlKey: true }));
    expect(plain.defaultPrevented).toBe(false);
    expect(internals().paletteOpen()).toBe(false);
  });

  it('opens the palette from the search button', () => {
    const btn = el.querySelector('button.palette-btn') as HTMLButtonElement;
    expect(btn.getAttribute('aria-keyshortcuts')).toBe('Control+K Meta+K');
    btn.click();
    expect(internals().paletteOpen()).toBe(true);
  });

  it('switches the interface language from the header button', async () => {
    const i18n = TestBed.inject(I18nService);
    const btn = el.querySelector('button.lang-btn') as HTMLButtonElement;
    expect(btn.textContent!.trim()).toBe('EN');
    btn.click();
    await vi.waitFor(() => expect(i18n.locale()).toBe('de'));
    fixture.detectChanges();
    expect(btn.textContent!.trim()).toBe('DE');
    expect(document.documentElement.lang).toBe('de');
  });

  it('starts the achievement watcher once, after the first page is up', async () => {
    const { AchievementWatcherService } =
      await import('./features/profile/achievement-watcher.service');
    const start = vi
      .spyOn(TestBed.inject(AchievementWatcherService), 'start')
      .mockImplementation(() => undefined);
    vi.stubGlobal('requestIdleCallback', (run: () => void) => run());
    const router = TestBed.inject(Router);
    expect(start).not.toHaveBeenCalled();
    await router.navigateByUrl('/arena');
    await vi.waitFor(() => expect(start).toHaveBeenCalledTimes(1));
    await router.navigateByUrl('/spire');
    await new Promise((resolve) => setTimeout(resolve));
    expect(start).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it('shows the app version in the footer', () => {
    expect(el.querySelector('footer .version')!.textContent!.trim()).toBe(`v${APP_VERSION}`);
  });

  it('tracks scroll position for the header shadow and back-to-top button', () => {
    const scrollTo = vi.fn();
    vi.stubGlobal('scrollTo', scrollTo);
    // Collect rAF callbacks and run them explicitly after each scroll event. (Running them
    // synchronously would also run Angular's own rAF-scheduled change detection re-entrantly.)
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
    const flushFrames = () => {
      while (frames.length) frames.shift()!(0);
    };
    Object.defineProperty(window, 'scrollY', { value: 100, configurable: true });
    window.dispatchEvent(new Event('scroll'));
    flushFrames();
    fixture.detectChanges();
    expect(internals().scrolled()).toBe(true);
    expect(internals().showToTop()).toBe(false);
    expect(el.querySelector('header.topbar')!.classList.contains('scrolled')).toBe(true);
    expect(el.querySelector('button.to-top')).toBeNull();

    Object.defineProperty(window, 'scrollY', { value: 1200, configurable: true });
    window.dispatchEvent(new Event('scroll'));
    flushFrames();
    fixture.detectChanges();
    const top = el.querySelector('button.to-top') as HTMLButtonElement;
    expect(top.getAttribute('aria-label')).toBe('Back to top');

    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    top.click();
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    top.click();
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'auto' });
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
    window.dispatchEvent(new Event('scroll'));
    flushFrames();
    fixture.detectChanges();
    expect(internals().scrolled()).toBe(false);
    expect(el.querySelector('button.to-top')).toBeNull();
    vi.unstubAllGlobals();
  });

  it('keeps the footer pending until the first route renders', () => {
    const footer = el.querySelector('footer')!;
    expect(footer.classList.contains('pending')).toBe(true);
  });
  it('contains the visible text in the accessible name of the header and footer controls', () => {
    const name = (sel: string) => el.querySelector(sel)!.getAttribute('aria-label')!;
    expect(name('.lang-btn')).toContain('EN');
    expect(name('.palette-btn')).toContain('Search… Ctrl K');
    expect(name('.footer .version')).toContain(`v${APP_VERSION}`);
  });
});
