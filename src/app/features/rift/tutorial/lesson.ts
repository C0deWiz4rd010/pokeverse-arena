/** What the page and the words of the tutorial need to know of it; its course is a chunk of its own. */
import type { Signal } from '@angular/core';

/** In this order; the card is chosen on a page of its own, after the room. */
export const LESSON_STEPS = ['walk', 'attack', 'dodge', 'second', 'card'] as const;
export type LessonStep = (typeof LESSON_STEPS)[number];

/** What came of the last warned area, if it was not a dodge. */
export type LessonNote = 'walked' | 'hit' | null;

export interface Lesson {
  readonly step: Signal<LessonStep>;
  readonly note: Signal<LessonNote>;
}
