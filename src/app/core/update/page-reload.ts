import { InjectionToken } from '@angular/core';

/** Reloads the page. A token so specs (and jsdom, where `location` is unforgeable) can replace it. */
export const PAGE_RELOAD = new InjectionToken<() => void>('PAGE_RELOAD', {
  providedIn: 'root',
  factory: () => () => location.reload(),
});
