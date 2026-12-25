/**
 * One word for a moment that nobody should miss: a perfect dodge, or something that has just saved
 * you. The picture shows a ring of light for it, and this says what it was.
 */
import { signal } from '@angular/core';
import { EV } from '../../../game/rift/events';
import { TICK_RATE } from '../../../game/rift/fixed';
import { EVENT_SIZE, type World } from '../../../game/rift/world';

export const WORD_TICKS = TICK_RATE;

interface Word {
  /** English, for the `t` pipe. */
  readonly text: string;
  readonly icon: 'sparkles' | 'shield-check' | 'heart';
  readonly weight: number;
}

const WORDS: ReadonlyMap<number, Word> = new Map<number, Word>([
  [EV.perfect, { text: 'Perfect!', icon: 'sparkles', weight: 1 }],
  [EV.sash, { text: 'Focus Sash!', icon: 'shield-check', weight: 2 }],
  [EV.revive, { text: 'Back on your feet!', icon: 'heart', weight: 3 }],
]);

export class WordFeed {
  private readonly shown = signal<Word | null>(null);
  readonly word = this.shown.asReadonly();
  private left = 0;

  /** After every tick, because the next one forgets its events. */
  ticked({ ev, evN }: World): void {
    if (this.left > 0 && --this.left === 0) this.shown.set(null);
    for (let n = 0; n < evN; n++) {
      const word = WORDS.get(ev[n * EVENT_SIZE]!);
      // What saved you is not covered by a dodge right after it.
      if (word && word.weight >= (this.shown()?.weight ?? 0)) this.show(word);
    }
  }

  clear(): void {
    this.left = 0;
    this.shown.set(null);
  }

  private show(word: Word): void {
    this.shown.set(word);
    this.left = WORD_TICKS;
  }
}
