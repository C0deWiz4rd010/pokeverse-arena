import { InjectionToken } from '@angular/core';

/** Fetches the code of the cards, a chunk of its own. A token so that specs can let it fail. */
export const LOAD_CARDS = new InjectionToken<() => Promise<unknown>>('LOAD_CARDS', {
  providedIn: 'root',
  factory: () => () => import('./offer-demo'),
});
