import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import {
  NavigationEnd,
  NavigationStart,
  Router,
  RouterLink,
  RouterLinkActive,
} from '@angular/router';
import { TranslatePipe } from '../../i18n/translate.pipe';
import { NAV_SECTIONS, type NavSection } from '../../pages/app-pages';
import { IconComponent } from '../icon/icon';

/** How long a hover-opened list stays after the pointer has left (it may be on its way back). */
export const HOVER_CLOSE_MS = 250;
/** Only real mice open on hover; touch and pen use the click. */
const HOVER_QUERY = '(hover: hover) and (pointer: fine)';

/** Path part of a router URL, without query string or fragment. */
function pathOf(url: string): string {
  return url.split(/[?#]/, 1)[0] ?? url;
}

/**
 * The header navigation from `md` up: one item per group of the page registry. A group with
 * several pages is a disclosure (a button and its list of links, not an ARIA menu); a group
 * with one page is a plain link. Where the row does not fit its header (narrow window, large
 * text, long translations) it turns `compact`: the shell shows the burger, and `open` shows
 * every group as a headed list.
 */
@Component({
  selector: 'pv-site-nav',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, RouterLink, RouterLinkActive, IconComponent],
  templateUrl: './site-nav.html',
  styleUrl: './site-nav.scss',
  host: {
    '(document:keydown.escape)': 'onEscape($event)',
    '(document:pointerdown)': 'onOutsidePress($event)',
  },
})
export class SiteNavComponent {
  /** The burger panel is open (only meaningful while compact). */
  readonly open = input(false);
  /** A link was chosen. */
  readonly navigated = output();
  readonly compactChange = output<boolean>();

  protected readonly sections = NAV_SECTIONS;
  protected readonly compact = signal(false);
  /** Id of the one group whose list is showing. */
  protected readonly expanded = signal<string | null>(null);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly router = inject(Router);
  private readonly ghost = viewChild.required<ElementRef<HTMLElement>>('ghost');
  private readonly path = signal(pathOf(this.router.url));
  /** The open list came from hovering: leaving closes it, a click keeps it. */
  private hovered = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    const destroyRef = inject(DestroyRef);
    const sub = this.router.events.subscribe((e) => {
      if (e instanceof NavigationStart) this.close();
      else if (e instanceof NavigationEnd) this.path.set(pathOf(e.urlAfterRedirects));
    });
    destroyRef.onDestroy(() => {
      sub.unsubscribe();
      this.cancelClose();
    });

    // The ghost row has the groups' natural width in the current language and text size.
    afterNextRender(() => {
      const header = this.host.nativeElement.parentElement;
      if (!header || typeof ResizeObserver !== 'function') return;
      const observer = new ResizeObserver(() => this.measure(header));
      observer.observe(header);
      observer.observe(this.ghost().nativeElement);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  /** Does the row of groups fit next to everything else in the header? */
  private measure(header: HTMLElement): void {
    const style = getComputedStyle(header);
    const px = (value: string): number => parseFloat(value) || 0;
    const others = Array.from(header.children).filter(
      (el): el is HTMLElement => el !== this.host.nativeElement && !el.classList.contains('burger'),
    );
    const needed =
      others.reduce((sum, el) => sum + el.offsetWidth, this.ghost().nativeElement.offsetWidth) +
      others.length * px(style.columnGap);
    const compact = needed > header.clientWidth - px(style.paddingLeft) - px(style.paddingRight);
    if (compact === this.compact()) return;
    this.close();
    this.compact.set(compact);
    this.compactChange.emit(compact);
  }

  protected isCurrent(section: NavSection): boolean {
    const path = this.path();
    return section.pages.some((p) => path === p.path || path.startsWith(p.path + '/'));
  }

  /** Click, Enter or Space on a group button. */
  protected toggle(id: string): void {
    this.cancelClose();
    if (this.expanded() === id && !this.hovered) {
      this.close();
      return;
    }
    this.hovered = false;
    this.expanded.set(id);
  }

  protected onPointerEnter(event: PointerEvent, id: string): void {
    if (this.compact() || event.pointerType !== 'mouse') return;
    if (typeof matchMedia !== 'function' || !matchMedia(HOVER_QUERY).matches) return;
    this.cancelClose();
    if (this.expanded() === id) return;
    this.hovered = true;
    this.expanded.set(id);
  }

  protected onPointerLeave(event: PointerEvent, id: string): void {
    if (event.pointerType !== 'mouse' || !this.hovered || this.expanded() !== id) return;
    const group = event.currentTarget as HTMLElement;
    this.cancelClose();
    this.timer = setTimeout(() => {
      if (!group.contains(document.activeElement)) this.close();
    }, HOVER_CLOSE_MS);
  }

  /** Arrow keys move from the button into its list and along it. */
  protected onKeydown(event: KeyboardEvent, id: string): void {
    if (this.compact() || event.altKey || event.ctrlKey || event.metaKey) return;
    const group = event.currentTarget as HTMLElement;
    const links = Array.from(group.querySelectorAll<HTMLAnchorElement>('a.page'));
    const from = links.indexOf(event.target as HTMLAnchorElement);
    let to: number;
    if (from < 0) {
      if (event.key !== 'ArrowDown') return;
      to = 0;
    } else if (event.key === 'ArrowDown') to = (from + 1) % links.length;
    else if (event.key === 'ArrowUp') to = from - 1;
    else if (event.key === 'Home') to = 0;
    else if (event.key === 'End') to = links.length - 1;
    else return;
    event.preventDefault();
    this.cancelClose();
    this.hovered = false;
    this.expanded.set(id);
    // The list may only be shown by the next render.
    afterNextRender(
      () => (to < 0 ? group.querySelector<HTMLElement>('.trigger') : links[to])?.focus(),
      { injector: this.injector },
    );
  }

  /** Focus moving elsewhere closes the list. (No new target: outside press covers that.) */
  protected onFocusOut(event: FocusEvent, id: string): void {
    const group = event.currentTarget as HTMLElement;
    const to = event.relatedTarget;
    if (this.expanded() === id && to instanceof Node && !group.contains(to)) this.close();
  }

  protected onEscape(event: Event): void {
    const group = this.openGroup();
    if (!group || event.defaultPrevented) return;
    const active = document.activeElement;
    this.close();
    // A hover-opened list must not pull focus away from a field elsewhere on the page.
    if (group.contains(active) || active === document.body) {
      group.querySelector<HTMLElement>('.trigger')?.focus();
    }
  }

  protected onOutsidePress(event: Event): void {
    const group = this.openGroup();
    if (group && event.target instanceof Node && !group.contains(event.target)) this.close();
  }

  protected pick(path: string): void {
    const group = this.openGroup();
    this.close();
    // Choosing the current page navigates nowhere: keep the focus off the now hidden link.
    if (group && path === this.path()) group.querySelector<HTMLElement>('.trigger')?.focus();
    this.navigated.emit();
  }

  private openGroup(): HTMLElement | null {
    const id = this.expanded();
    return id ? this.host.nativeElement.querySelector<HTMLElement>(`[data-group="${id}"]`) : null;
  }

  private close(): void {
    this.cancelClose();
    this.hovered = false;
    this.expanded.set(null);
  }

  private cancelClose(): void {
    clearTimeout(this.timer);
  }
}
