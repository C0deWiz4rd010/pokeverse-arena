import { Injectable, Injector, afterNextRender, inject, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { NavigationEnd, Router } from '@angular/router';

/** Path part of a router URL, without query string or fragment. */
function pathOf(url: string): string {
  return url.split(/[?#]/, 1)[0] ?? url;
}

/**
 * Keyboard and screen-reader orientation after client-side navigation. On every route
 * change (not the first load, not query-only changes on the same page) it moves focus to
 * the new page's `<h1>` — or the `#main-content` landmark when the page has none yet —
 * and announces the page title through a polite live region rendered by the shell.
 * Focus is left alone while a modal dialog is open.
 */
@Injectable({ providedIn: 'root' })
export class RouteFocusService {
  private readonly router = inject(Router);
  private readonly title = inject(Title);
  private readonly injector = inject(Injector);

  private readonly _announcement = signal('');
  /** Text for the shell's polite live region. */
  readonly announcement = this._announcement.asReadonly();

  /** Start listening; returns the stop function. */
  start(): () => void {
    let lastPath: string | null = null;
    const sub = this.router.events.subscribe((e) => {
      if (!(e instanceof NavigationEnd)) return;
      const path = pathOf(e.urlAfterRedirects);
      const first = lastPath === null;
      const samePage = path === lastPath;
      lastPath = path;
      if (first || samePage) return;
      afterNextRender(() => this.focusPage(), { injector: this.injector });
    });
    return () => sub.unsubscribe();
  }

  /** Focus the page heading (or the main landmark) and announce the page. */
  focusPage(): void {
    const main = document.getElementById('main-content');
    if (!main) return;
    if (!document.querySelector('[aria-modal="true"]')) {
      const heading = main.querySelector<HTMLElement>('h1');
      if (heading) {
        if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
        heading.focus({ preventScroll: true });
      } else {
        main.focus({ preventScroll: true });
      }
    }
    this.announce(this.title.getTitle());
  }

  /** Re-announces even when the text repeats (the live region only speaks on change). */
  private announce(text: string): void {
    this._announcement.set('');
    queueMicrotask(() => this._announcement.set(text));
  }
}
