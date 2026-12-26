import { AfterViewInit, Directive, ElementRef, OnDestroy, inject, output } from '@angular/core';
import { OverlayService, type OverlayRef } from './overlay.service';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Accessible modal behaviour for any overlay panel: moves focus inside on open,
 * keeps Tab/Shift+Tab cycling within the panel, closes on Escape (`pvModalClose`),
 * makes the page behind inert (no focus, no screen-reader access) and locks body scroll,
 * then hands focus back to whatever opened it. Put it on the element that carries
 * `role="dialog"`; mark the preferred first control with `data-autofocus`.
 *
 * Stacking is owned by {@link OverlayService}: only the top-most open modal makes the
 * rest inert and reacts to Escape/Tab, so a modal opened over another one (e.g. the
 * command palette over the Pokédex quick view) never deadlocks the page.
 */
@Directive({
  selector: '[pvModal]',
  host: {
    '[attr.aria-modal]': '"true"',
    '(keydown)': 'onKeydown($event)',
  },
})
export class ModalDirective implements AfterViewInit, OnDestroy {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly overlays = inject(OverlayService);
  /** Captured at creation — before anything inside the panel can steal focus from the trigger. */
  private readonly opener: HTMLElement | null =
    document.activeElement instanceof HTMLElement && document.activeElement !== document.body
      ? document.activeElement
      : null;
  private layer: OverlayRef | null = null;

  /** Fired when the user presses Escape inside the panel. */
  readonly pvModalClose = output<void>();

  ngAfterViewInit(): void {
    const el = this.host.nativeElement;
    this.layer = this.overlays.open(el);
    // Don't steal focus from a control that already grabbed it (e.g. a search input).
    if (el.contains(document.activeElement) && document.activeElement !== el) return;
    const target = el.querySelector<HTMLElement>('[data-autofocus]') ?? this.focusable()[0];
    if (target) target.focus(this.ring());
    else {
      el.setAttribute('tabindex', '-1');
      el.focus(this.ring());
    }
  }

  ngOnDestroy(): void {
    this.layer?.release();
    this.layer = null;
    const opener = this.opener;
    const panel = this.host.nativeElement;
    // Wait a tick so the closing click/key finishes before focus moves back — unless
    // something else (e.g. the page heading after a navigation) has taken focus since.
    if (opener && opener.isConnected) {
      setTimeout(() => {
        const active = document.activeElement;
        const lost = !active || active === document.body || !active.isConnected;
        if (lost || panel.contains(active)) opener.focus({ preventScroll: true, ...this.ring() });
      });
    }
  }

  protected onKeydown(event: KeyboardEvent): void {
    // A modal nested in this one's DOM handles its own keys; never close both at once.
    if (this.layer && !this.layer.isTop()) return;
    if (event.key === 'Escape') {
      this.pvModalClose.emit();
      return;
    }
    if (event.key !== 'Tab') return;
    const items = this.focusable();
    if (!items.length) {
      event.preventDefault();
      return;
    }
    const first = items[0]!;
    const last = items[items.length - 1]!;
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !this.host.nativeElement.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !this.host.nativeElement.contains(active))) {
      event.preventDefault();
      first.focus();
    }
  }

  private ring(): FocusOptions {
    return this.overlays.byPad() ? { focusVisible: true } : {};
  }

  private focusable(): HTMLElement[] {
    return Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      // skip anything display:none / visibility:hidden (older engines lack checkVisibility → keep)
      (el) => el.checkVisibility?.({ visibilityProperty: true }) ?? true,
    );
  }
}
