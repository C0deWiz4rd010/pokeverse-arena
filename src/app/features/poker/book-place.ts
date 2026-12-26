/**
 * Whether the combo book is open. It stands in the address (`?book=all`, as in the Safari), so the
 * back button closes it and a reload stays in it.
 */
import { computed, inject, type Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, type Params } from '@angular/router';
import { isRecord } from '../../core/storage/guards';

/** The query of the open and of the closed book. */
export const BOOK_OPEN: Params = { book: 'all' };
export const BOOK_SHUT: Params = { book: null };

/**
 * What the link into the book leaves with its entry in the history: the page of the game lies right
 * before it. So the button in the book can really go back there, and adds nothing to the history.
 */
export const FROM_GAME = { pokerBookFrom: 'game' } as const;

export const isFromGame = (state: unknown): boolean =>
  isRecord(state) && state['pokerBookFrom'] === FROM_GAME.pokerBookFrom;

export function injectBookOpen(): Signal<boolean> {
  const route = inject(ActivatedRoute);
  const query = toSignal(route.queryParamMap, { initialValue: route.snapshot.queryParamMap });
  return computed(() => query().has('book'));
}
