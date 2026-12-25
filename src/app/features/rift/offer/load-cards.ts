import { InjectionToken } from '@angular/core';

/**
 * Fetches the code of all pages between two fights, a chunk of its own; `demo` for the cards without a
 * run. A token so that specs can let it fail.
 */
export const LOAD_CARDS = new InjectionToken<(demo: boolean) => Promise<unknown>>('LOAD_CARDS', {
  providedIn: 'root',
  factory: () => (demo) => (demo ? import('./offer-demo') : import('../cards/run-cards')),
});
