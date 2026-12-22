import { ModalDirective } from '../modal/modal';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import {
  NavigationEnd,
  NavigationStart,
  Router,
  RouterLink,
  RouterLinkActive,
} from '@angular/router';
import { IconComponent } from '../icon/icon';
import type { IconName } from '../icon/icons.data';
import { HapticsService } from '../../haptics/haptics.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { NAV_GROUPS, type NavGroupId } from '../../pages/app-pages';

export interface BottomNavItem {
  path: string;
  label: string;
  icon: IconName;
  /** Heading the sheet lists it under (none: listed without one). */
  group?: NavGroupId;
}

/** Routes with their own tab slot; every other nav destination lives in the More sheet. */
const TAB_PATHS: readonly string[] = ['/', '/pokedex', '/battle', '/adventure'];
/** The bar is hidden from this width up (see bottom-nav.scss) — the sheet must close then. */
const DESKTOP_QUERY = '(min-width: 768px)';

/** Path part of a router URL, without query string or fragment. */
function pathOf(url: string): string {
  return url.split(/[?#]/, 1)[0] ?? url;
}

/**
 * Thumb-reachable bottom tab-bar for phones (hidden at `md`+ where the header
 * nav takes over). Four primary destinations plus a raised center action and a
 * "More" button that reveals every remaining route in a bottom sheet.
 */
@Component({
  selector: 'pv-bottom-nav',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, RouterLink, RouterLinkActive, IconComponent, ModalDirective],
  template: `
    <nav class="bnav glass" [attr.aria-label]="'Primary' | t">
      <a
        class="bslot"
        routerLink="/"
        routerLinkActive="active"
        ariaCurrentWhenActive="page"
        [routerLinkActiveOptions]="{ exact: true }"
        (click)="tap()"
      >
        <pv-icon name="home" [size]="22" />
        <span>{{ 'Home' | t }}</span>
      </a>
      <a
        class="bslot"
        routerLink="/pokedex"
        routerLinkActive="active"
        ariaCurrentWhenActive="page"
        (click)="tap()"
      >
        <pv-icon name="book" [size]="22" />
        <span>{{ 'Dex' | t }}</span>
      </a>
      <a
        class="bslot center"
        routerLink="/battle"
        routerLinkActive="active"
        ariaCurrentWhenActive="page"
        (click)="tap()"
        [attr.aria-label]="'Battle' | t"
      >
        <span class="orb"><pv-icon name="swords" [size]="24" /></span>
      </a>
      <a
        class="bslot"
        routerLink="/adventure"
        routerLinkActive="active"
        ariaCurrentWhenActive="page"
        (click)="tap()"
      >
        <pv-icon name="scroll-text" [size]="22" />
        <span>{{ 'Quest' | t }}</span>
      </a>
      <!-- Lit up (and described) while the current page is one that only the sheet lists. -->
      <button
        class="bslot more"
        type="button"
        (click)="openSheet()"
        aria-haspopup="dialog"
        [class.active]="moreActive()"
        [attr.aria-expanded]="sheet()"
        [attr.aria-controls]="sheet() ? 'pv-more-sheet' : null"
        [attr.aria-label]="moreActive() ? ('More (current section)' | t) : ('More' | t)"
      >
        <pv-icon name="grid" [size]="22" />
        <span>{{ 'More' | t }}</span>
      </button>
    </nav>

    @if (sheet()) {
      <div class="sheet-scrim" role="presentation" data-keep-live (click)="closeSheet()"></div>
      <div
        id="pv-more-sheet"
        class="sheet glass"
        role="dialog"
        [attr.aria-label]="'All sections' | t"
        pvModal
        (pvModalClose)="closeSheet()"
      >
        <div class="sheet-grip" aria-hidden="true"></div>
        @for (section of sections(); track section.id) {
          @if (section.label) {
            <h2 class="sheet-heading" [id]="'pv-more-' + section.id">{{ section.label | t }}</h2>
          }
          <ul
            class="sheet-grid"
            [attr.aria-labelledby]="section.label ? 'pv-more-' + section.id : null"
          >
            @for (item of section.items; track item.path) {
              <li>
                <a
                  class="sheet-item"
                  [routerLink]="item.path"
                  routerLinkActive="active"
                  ariaCurrentWhenActive="page"
                  (click)="pick()"
                >
                  <span class="sheet-icon"><pv-icon [name]="item.icon" [size]="22" /></span>
                  <span>{{ item.label | t }}</span>
                </a>
              </li>
            }
          </ul>
        }
      </div>
    }
  `,
  styleUrl: './bottom-nav.scss',
})
export class BottomNavComponent {
  /** Full destination list (the sheet shows every one). */
  readonly items = input.required<BottomNavItem[]>();

  private readonly haptics = inject(HapticsService);
  private readonly router = inject(Router);
  protected readonly sheet = signal(false);
  private readonly path = signal(pathOf(this.router.url));

  /** The sheet's content: the navigation groups with their headings. */
  protected readonly sections = computed(() => {
    const items = this.items();
    const groups: { id: string; label: string; items: BottomNavItem[] }[] = NAV_GROUPS.map((g) => ({
      id: g.id,
      label: g.label,
      items: items.filter((i) => i.group === g.id),
    }));
    const rest = { id: 'other', label: '', items: items.filter((i) => !i.group) };
    return [...groups, rest].filter((s) => s.items.length > 0);
  });

  /** The current page is a sheet-only destination (Arena, Spire, Profile …). */
  protected readonly moreActive = computed(() => {
    const path = this.path();
    if (TAB_PATHS.includes(path)) return false;
    return this.items().some(
      (i) => !TAB_PATHS.includes(i.path) && (path === i.path || path.startsWith(i.path + '/')),
    );
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    const sub = this.router.events.subscribe((e) => {
      // Browser Back / any navigation started elsewhere closes the sheet.
      if (e instanceof NavigationStart) this.sheet.set(false);
      else if (e instanceof NavigationEnd) this.path.set(pathOf(e.urlAfterRedirects));
    });
    destroyRef.onDestroy(() => sub.unsubscribe());

    // The bar is display:none from 768px up; a sheet left open there would keep the page
    // inert and scroll-locked with no visible way out (e.g. after rotating a tablet).
    if (typeof matchMedia === 'function') {
      const desktop = matchMedia(DESKTOP_QUERY);
      const onChange = (e: MediaQueryListEvent): void => {
        if (e.matches) this.sheet.set(false);
      };
      desktop.addEventListener?.('change', onChange);
      destroyRef.onDestroy(() => desktop.removeEventListener?.('change', onChange));
    }
  }

  protected tap(): void {
    this.haptics.fire('select');
  }

  protected openSheet(): void {
    this.haptics.fire('tap');
    this.sheet.set(true);
  }

  protected closeSheet(): void {
    this.sheet.set(false);
  }

  protected pick(): void {
    this.haptics.fire('select');
    this.sheet.set(false);
  }
}
