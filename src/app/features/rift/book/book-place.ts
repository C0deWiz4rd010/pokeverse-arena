/**
 * The collector's book stands in the address (`?book=all`, as in the Safari and in Dex Poker), so the
 * back button closes it and a reload stays in it. Many things close a page of the menu, so the address
 * follows the menu; only an address that nobody has asked for here leads.
 */
import { Location } from '@angular/common';
import { DestroyRef, effect, inject, untracked } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { isRecord } from '../../../core/storage/guards';
import type { OptionsMenu } from '../options/options-menu';

/**
 * What opening the book leaves with its entry in the history: the page of the game lies right before
 * it. So closing it can really go back there, and adds nothing to the history.
 */
const FROM = 'riftBookFrom';

/**
 * Only while the page is being created. `ready`: whether there is a page now that the book can lie
 * over; `before` is called ahead of a book that comes with the address and not from a button.
 */
export function keepBookInAddress(
  menu: OptionsMenu,
  ready: () => boolean,
  before: () => void,
): void {
  const router = inject(Router);
  const location = inject(Location);
  /** A change of the address is on its way that was made here. */
  let own = false;
  const isOpen = () => untracked(menu.what) === 'book';
  const isAsked = () => 'book' in router.parseUrl(router.url).queryParams;

  const go = (book: string | null, state: Record<string, unknown>) =>
    void router.navigate([], {
      queryParams: { book },
      queryParamsHandling: 'merge',
      replaceUrl: !book,
      state,
    });

  /** The address gets what the menu has. */
  function tell(): void {
    if (own || isOpen() === isAsked()) return;
    own = true;
    if (isOpen()) return go('all', { [FROM]: 'game' });
    const state = location.getState();
    if (isRecord(state) && state[FROM] === 'game') return location.back();
    // Opened by its address: what lies before it in the history stays the same.
    go(null, isRecord(state) ? state : {});
  }

  /** The menu gets what the address has. */
  async function follow(): Promise<void> {
    if (own || isOpen() === isAsked()) return;
    if (isOpen()) return menu.close();
    if (!untracked(ready)) return;
    before();
    await menu.open('book');
    // It could not be fetched. Else the next page would ask for it again.
    tell();
  }

  let was = false;
  effect(() => {
    const is = menu.what() === 'book';
    if (is !== was) tell();
    was = is;
  });
  effect(() => {
    if (ready()) void follow();
  });
  const sub = router.events.subscribe((event) => {
    if (!(event instanceof NavigationEnd)) return;
    if (!own) return void follow();
    own = false;
    // Whoever is quick has opened or closed it again in the meantime.
    tell();
  });
  inject(DestroyRef).onDestroy(() => sub.unsubscribe());
}
