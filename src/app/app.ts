import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { APP_VERSION } from './core/version';
import { ThemeService } from './core/theme/theme.service';
import { I18nService } from './core/i18n/i18n.service';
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
import { AchievementWatcherService } from './features/profile/achievement-watcher.service';
import { TranslatePipe } from './core/i18n/translate.pipe';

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
    '(window:scroll)': 'onScroll()',
  },
})
export class App {
  /** Instantiated here so the persisted accent palette applies at startup. */
  protected readonly theme = inject(ThemeService);
  private readonly achievements = inject(AchievementWatcherService);
  protected readonly i18n = inject(I18nService);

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
    { path: '/fusion', label: 'Fusion', icon: 'flask-conical' },
    { path: '/contest', label: 'Contest', icon: 'sparkles' },
    { path: '/showdown', label: 'Showdown', icon: 'dices' },
    { path: '/adventure', label: 'Adventure', icon: 'scroll-text' },
    { path: '/profile', label: 'Profile', icon: 'crown' },
  ];

  constructor() {
    // Instantiated first so its write-failed toast covers the pure game modules from the start.
    inject(SaveService);
    this.achievements.start();
    inject(UpdateService).start();
    const removeImageFallback = installImageFallback();
    inject(DestroyRef).onDestroy(removeImageFallback);
  }

  /** ⌘K / Ctrl+K opens the command palette from anywhere. */
  protected onGlobalKey(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      this.paletteOpen.update((v) => !v);
      this.menuOpen.set(false);
    }
  }

  protected onScroll(): void {
    this.scrolled.set(window.scrollY > 8);
    this.showToTop.set(window.scrollY > 900);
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
