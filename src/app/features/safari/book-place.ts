/**
 * Where the Safari book is open. It stands in the address (`?book=all`, `?book=kanto`,
 * `?book=kanto&area=285`), so the back button leafs back and a reload stays on the page.
 */
import { computed, inject, type Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, type Params } from '@angular/router';
import { isRecord } from '../../core/storage/guards';
import { SAFARI_REGIONS } from '../../game/modes/safari/areas';
import type { RegionId } from '../../game/modes/safari/types';

export interface BookPlace {
  /** Null = the overview of all regions. */
  readonly region: RegionId | null;
  /** Null = the list of areas. The file of the region decides whether it exists. */
  readonly area: number | null;
}

/** The address is not trustworthy: an unknown region opens the overview. */
export function bookPlaceOf(book: string | null, area: string | null): BookPlace | null {
  if (book === null) return null;
  const region = SAFARI_REGIONS.find((id) => id === book) ?? null;
  return { region, area: region && area && /^[1-9]\d{0,5}$/.test(area) ? Number(area) : null };
}

/** The query of a place; `null` takes a parameter away. */
export const bookParams = (place: BookPlace | null): Params => ({
  book: place && (place.region ?? 'all'),
  area: place?.area ?? null,
});

/** One word for a place, or for the closed book. */
const wordOf = (place: BookPlace | null): string =>
  place ? [place.region ?? 'all', place.area ?? ''].join(' ') : 'closed';

/**
 * What a link into the book leaves with its entry in the history: which place lies right before it.
 * So the button in the page can really go back there, and adds nothing to the history.
 */
export const openedFrom = (place: BookPlace | null) => ({ safariBookFrom: wordOf(place) });

/** Whether the entry with this state was opened from `place`. */
export const isOpenedFrom = (state: unknown, place: BookPlace | null): boolean =>
  isRecord(state) && state['safariBookFrom'] === wordOf(place);

/** The open place, or null while the book is closed. */
export function injectBookPlace(): Signal<BookPlace | null> {
  const route = inject(ActivatedRoute);
  const query = toSignal(route.queryParamMap, { initialValue: route.snapshot.queryParamMap });
  return computed(() => bookPlaceOf(query().get('book'), query().get('area')), {
    equal: (a, b) => a === b || (!!a && !!b && a.region === b.region && a.area === b.area),
  });
}
