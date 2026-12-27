/**
 * Whether the family tree is open. It stands in the address (`?tree=all`), like the books of the
 * Safari and of Dex Poker, so the back button closes it and a reload stays in it.
 */
import { Location } from '@angular/common';
import { computed, inject, type Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, type Params } from '@angular/router';
import { isRecord } from '../../core/storage/guards';

/** The query of the open and of the closed tree. */
export const TREE_OPEN: Params = { tree: 'all' };
const TREE_SHUT: Params = { tree: null };

/** What the link into the tree leaves with its entry in the history: the page lies right before it. */
export const FROM_HATCHERY = { hatcheryTreeFrom: 'page' } as const;

/** The link has the focus again when the tree is closed. */
export const TREE_LINK = '.tree-link';

export function injectTreeOpen(): Signal<boolean> {
  const route = inject(ActivatedRoute);
  const query = toSignal(route.queryParamMap, { initialValue: route.snapshot.queryParamMap });
  return computed(() => query().has('tree'));
}

/** A step back in the history, unless the tree was opened in another way: then it is replaced. */
export function injectTreeExit(): () => void {
  const router = inject(Router);
  const location = inject(Location);
  return () => {
    const state = location.getState();
    const isFromPage =
      isRecord(state) && state['hatcheryTreeFrom'] === FROM_HATCHERY.hatcheryTreeFrom;
    if (isFromPage) return location.back();
    // Closing it, the page moves the focus and what has it into sight; the top would come after it.
    void router.navigate([], {
      queryParams: TREE_SHUT,
      queryParamsHandling: 'merge',
      scroll: 'manual',
      replaceUrl: true,
      // What lies before it stays the same.
      state: isRecord(state) ? state : undefined,
    });
  };
}
