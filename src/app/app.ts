import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { APP_VERSION } from './core/version';
import { ThemeService } from './core/theme/theme.service';
import { I18nService } from './core/i18n/i18n.service';
import { SpeciesNamesService } from './core/api/species-names';
import { SaveService } from './core/storage/save.service';
import { UpdateService } from './core/update/update.service';
import { installImageFallback } from './core/ui/image-fallback';
import { IconComponent } from './core/ui/icon/icon';
import type { IconName } from './core/ui/icon/icons.data';
import { ToastsComponent } from './core/ui/toast/toasts';
import { ConfirmHostComponent } from './core/ui/confirm/confirm-host';
import { BottomNavComponent } from './core/ui/bottom-nav/bottom-nav';
import { InstallPromptComponent } from './core/ui/install-prompt/install-prompt';
import { CommandPaletteComponent } from './features/command-palette/command-palette';
import { TranslatePipe } from './core/i18n/translate.pipe';
import { ConfirmService } from './core/ui/confirm/confirm.service';
import { RouteFocusService } from './core/ui/route-focus/route-focus.service';

/** Header nav switches from the burger dropdown to the bottom tab bar below this width. */
const PHONE_QUERY = '(max-width: 767.98px)';

/** Run when the browser has nothing better to do (Safari has no idle callback: shortly after). */
function whenIdle(run: () => void): void {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 4000 });
  else setTimeout(run, 1500);
}

interface NavItem {
  path: string;
  label: string;
  icon: IconName;
}

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    IconComponent,
    ToastsComponent,
    ConfirmHostComponent,
    BottomNavComponent,
    InstallPromptComponent,
    CommandPaletteComponent,
  ],
  templateUrl: './app.html',
  styleUrl: './app.scss',
  host: {
    '(document:keydown)': 'onGlobalKey($event)',
    '(document:pointerdown)': 'onPointerDown($event)',
  },
})
export class App {
  /** Instantiated here so the persisted accent palette applies at startup. */
  protected readonly theme = inject(ThemeService);
  private readonly injector = inject(Injector);
  protected readonly i18n = inject(I18nService);
  private readonly confirm = inject(ConfirmService);
  protected readonly routeFocus = inject(RouteFocusService);
  private readonly topbar = viewChild<ElementRef<HTMLElement>>('topbar');
  private readonly burger = viewChild<ElementRef<HTMLButtonElement>>('burger');

  protected readonly menuOpen = signal(false);
  /** True once the first route has rendered (the footer waits for it to avoid a layout shift). */
  protected readonly routed = signal(false);
  protected readonly paletteOpen = signal(false);
  protected readonly scrolled = signal(false);
  protected readonly showToTop = signal(false);
  protected readonly version = APP_VERSION;

  protected readonly nav: NavItem[] = [
    { path: '/pokedex', label: 'Pokédex', icon: 'book' },
    { path: '/type-lab', label: 'Type Lab', icon: 'flask-conical' },
    { path: '/team-builder', label: 'Team Builder', icon: 'wrench' },
    { path: '/battle', label: 'Battle', icon: 'swords' },
    { path: '/arena', label: 'Arena', icon: 'castle' },
    { path: '/tournaments', label: 'Tournaments', icon: 'trophy' },
    { path: '/spire', label: 'Spire', icon: 'mountain' },
    { path: '/odyssey', label: 'Odyssey', icon: 'map-pin' },
    { path: '/world', label: 'World', icon: 'map' },
    { path: '/fusion', label: 'Fusion', icon: 'dna' },
    { path: '/contest', label: 'Contest', icon: 'sparkles' },
    { path: '/showdown', label: 'Showdown', icon: 'dices' },
    { path: '/adventure', label: 'Adventure', icon: 'scroll-text' },
    { path: '/profile', label: 'Profile', icon: 'crown' },
  ];

  constructor() {
    // Instantiated first so its write-failed toast covers the pure game modules from the start.
    inject(SaveService);
    // German Pokémon names load by themselves whenever the UI is German.
    inject(SpeciesNamesService);
    inject(UpdateService).start();
    const destroyRef = inject(DestroyRef);
    const removeImageFallback = installImageFallback();
    destroyRef.onDestroy(removeImageFallback);
    destroyRef.onDestroy(this.routeFocus.start());

    // Any navigation (bottom nav, palette, in-page links, Back) closes the burger menu.
    const sub = inject(Router).events.subscribe((e) => {
      if (!(e instanceof NavigationEnd)) return;
      this.menuOpen.set(false);
      this.watchAchievements();
    });
    destroyRef.onDestroy(() => {
      sub.unsubscribe();
      this.destroyed = true;
    });

    // The burger only exists from md up: shrinking to phone width must not leave the
    // dropdown open without a control to close it.
    if (typeof matchMedia === 'function') {
      const phone = matchMedia(PHONE_QUERY);
      const onChange = (e: MediaQueryListEvent): void => {
        if (e.matches) this.menuOpen.set(false);
      };
      phone.addEventListener?.('change', onChange);
      destroyRef.onDestroy(() => phone.removeEventListener?.('change', onChange));
    }

    // Passive, rAF-throttled scroll tracking: no change detection per scroll event —
    // the signals only change (and render) when a threshold is crossed.
    let pending = false;
    let frame = 0;
    const onScroll = (): void => {
      if (pending) return;
      pending = true;
      frame = requestAnimationFrame(() => {
        pending = false;
        this.syncScroll();
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    destroyRef.onDestroy(() => {
      window.removeEventListener('scroll', onScroll);
      if (pending) cancelAnimationFrame(frame);
    });
  }

  private watching = false;
  private destroyed = false;

  /**
   * Achievements read the progress of every mode, which pulls in the battle engine and more. So
   * the watcher is a chunk of its own, fetched once the first page is up. If that fails (offline),
   * the next navigation tries again; the watcher's first check catches up on anything earned.
   */
  private watchAchievements(): void {
    if (this.watching || this.destroyed) return;
    this.watching = true;
    whenIdle(() => {
      if (this.destroyed) return;
      import('./features/profile/achievement-watcher.service').then(
        (m) => {
          if (!this.destroyed) this.injector.get(m.AchievementWatcherService).start();
        },
        () => (this.watching = false),
      );
    });
  }

  /**
   * ⌘K / Ctrl+K opens the command palette from anywhere — also on top of an open dialog
   * (the overlay stack hands it the focus; closing it returns to the dialog). It is ignored
   * while a confirmation question is pending, which must be answered first.
   * Escape closes the burger menu and returns focus to the burger.
   */
  protected onGlobalKey(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (this.confirm.current()) return;
      this.paletteOpen.update((v) => !v);
      this.menuOpen.set(false);
      return;
    }
    if (event.key === 'Escape' && this.menuOpen()) {
      this.menuOpen.set(false);
      this.burger()?.nativeElement.focus();
    }
  }

  /** A press outside the header closes the burger dropdown. */
  protected onPointerDown(event: Event): void {
    if (!this.menuOpen()) return;
    const header = this.topbar()?.nativeElement;
    if (header && event.target instanceof Node && !header.contains(event.target)) {
      this.menuOpen.set(false);
    }
  }

  /** Skip link: focus the main landmark without touching the (hash-based) URL. */
  protected skipToMain(event: Event): void {
    event.preventDefault();
    document.getElementById('main-content')?.focus();
  }

  private syncScroll(): void {
    const y = window.scrollY;
    this.scrolled.set(y > 8);
    this.showToTop.set(y > 900);
  }

  protected scrollTop(): void {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
  }

  protected openPalette(): void {
    this.paletteOpen.set(true);
    this.menuOpen.set(false);
  }

  protected toggleMenu(): void {
    this.menuOpen.update((v) => !v);
  }

  protected closeMenu(): void {
    this.menuOpen.set(false);
  }
}
