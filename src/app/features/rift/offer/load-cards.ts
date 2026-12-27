import { InjectionToken } from '@angular/core';

/**
 * All pages between two fights, the result, the cards without a run, and those of the tutorial: each a
 * chunk of its own.
 */
export type CardsPart = 'cards' | 'result' | 'offer' | 'lesson';

/** `boss`: its bar and the large words about it. */
const PARTS: Readonly<Record<CardsPart | 'boss', () => Promise<unknown>>> = {
  cards: () => import('../cards/run-cards'),
  result: () => import('../end/end'),
  offer: () => import('./offer-demo'),
  // With the words in its room: without them nobody would know what to do there.
  lesson: () => Promise.all([import('../tutorial/coach'), import('../tutorial/lesson-cards')]),
  boss: () => Promise.all([import('../boss-bar'), import('../boss-call')]),
};

/** Fetches the code of a part. A token so that specs can let it fail. */
export const LOAD_CARDS = new InjectionToken<(part: keyof typeof PARTS) => Promise<unknown>>(
  'LOAD_CARDS',
  { providedIn: 'root', factory: () => (part) => PARTS[part]() },
);
