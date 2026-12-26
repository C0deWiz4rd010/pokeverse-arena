/** The Safari book: its three levels in the address, and what is caught, complete or still a shadow. */
import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, Router, Scroll } from '@angular/router';
import type { Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appStore } from '../../core/storage/envelope-store';
import { speciesOf } from '../../game/modes/safari/areas';
import { EMPTY_SAFARI_META, SAFARI_META_KEY } from '../../game/modes/safari/meta';
import { BULBASAUR, EASY, SHIPPED, stateOf } from '../../game/modes/safari/safari.testing';
import type { SafariMeta } from '../../game/modes/safari/types';
import { bookPlaceOf } from './book-place';
import { loaders, mountPage, save } from './page.testing';

const [kanto] = SHIPPED;
const [first, second] = kanto!.areas;
const FIRST = speciesOf(first!);

describe('the Safari book', () => {
  let stubs: ReturnType<typeof loaders>;
  beforeEach(() => {
    localStorage.clear();
    stubs = loaders();
    TestBed.configureTestingModule({ providers: stubs.providers });
  });
  afterEach(() => document.querySelectorAll('pv-safari').forEach((one) => one.remove()));

  const caught = (over: Partial<SafariMeta>) =>
    appStore.write(SAFARI_META_KEY, { ...EMPTY_SAFARI_META, runs: 1, ...over });
  const words = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const opened = async (url = '/') => {
    // The app does this at its start; the back button of the browser needs it.
    TestBed.inject(Router).setUpLocationChangeListener();
    await TestBed.inject(Router).navigateByUrl(url);
    const page = await mountPage();
    return {
      ...page,
      follow: async (selector: string) => {
        page.el.querySelector<HTMLElement>(selector)!.click();
        await page.settle();
        await page.settle();
      },
      url: () => TestBed.inject(Router).url,
    };
  };

  it('leafs from the cover to an area and back, with the focus on what was opened', async () => {
    caught({ book: { [first!.id]: FIRST.slice(0, 2) } });
    const { el, follow, focus, url } = await opened('/safari');
    await follow('.album');
    expect(url()).toBe('/safari?book=all');
    expect(words(focus())).toBe('Safari book');
    expect(el.querySelectorAll('[data-book]')).toHaveLength(8);
    await follow('[data-book="kanto"]');
    expect(words(focus())).toBe('Kanto');
    await follow(`[data-area="${first!.id}"]`);
    expect(url()).toBe(`/safari?book=kanto&area=${first!.id}`);
    expect(words(focus())).toBe(first!.en);
    await follow('.back');
    expect(focus().dataset['area']).toBe(String(first!.id));
    await follow('.back');
    expect(focus().dataset['book']).toBe('kanto');
    await follow('.back');
    expect(url()).toBe('/safari');
    expect(focus().classList).toContain('album');
  });

  const back = async (page: Awaited<ReturnType<typeof opened>>) => {
    TestBed.inject(Location).back();
    await page.settle();
    await page.settle();
  };

  it('goes back in the history with its own button, instead of adding to it', async () => {
    caught({ book: { [first!.id]: FIRST.slice(0, 2) } });
    await TestBed.inject(Router).navigateByUrl('/play');
    const page = await opened('/safari');
    for (const link of ['.album', '[data-book="kanto"]', `[data-area="${first!.id}"]`]) {
      await page.follow(link);
    }
    for (let i = 0; i < 3; i++) await page.follow('.back');
    expect(page.url()).toBe('/safari');
    await back(page);
    expect(page.url()).toBe('/play');
  });

  it('shows the entry it went back to, also when the router scrolls to the top after it', async () => {
    caught({ book: { [first!.id]: FIRST.slice(0, 2) } });
    const page = await opened('/safari?book=kanto');
    await page.follow(`[data-area="${first!.id}"]`);
    await page.follow('.back');
    const entry = page.focus();
    expect(entry.dataset['area']).toBe(String(first!.id));
    vi.spyOn(entry, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, innerHeight, 100, 50));
    const show = (entry.scrollIntoView = vi.fn());
    // Only the running app scrolls, so the event comes from here.
    const scrolled = async (to: [number, number] | null) => {
      const end = new NavigationEnd(9, page.url(), page.url());
      (TestBed.inject(Router).events as Subject<unknown>).next(new Scroll(end, to, null));
      await page.settle();
    };
    await scrolled([0, 700]);
    expect(show).not.toHaveBeenCalled();
    await scrolled(null);
    expect(show).toHaveBeenCalledOnce();
  });

  it('leads out of a page that was opened by its address without adding to the history', async () => {
    await TestBed.inject(Router).navigateByUrl('/play');
    const page = await opened(`/safari?book=kanto&area=${first!.id}`);
    await page.follow('.back');
    expect(page.url()).toBe('/safari?book=kanto');
    await page.follow('.back');
    await page.follow('.back');
    expect(page.url()).toBe('/safari');
    await back(page);
    expect(page.url()).toBe('/play');
  });

  it('opens from the start page also when the only expedition was given up', async () => {
    caught({ runs: 0, book: { [first!.id]: FIRST.slice(0, 1) } });
    const { follow, focus } = await opened('/safari');
    await follow('.album');
    await follow('.back');
    expect(focus().classList).toContain('album');
  });

  it('completes an area that was filled while its file was missing', async () => {
    caught({ book: { [first!.id]: FIRST } });
    const { el, safari } = await opened('/safari?book=kanto');
    expect(words(el.querySelector('pv-safari-book-region header'))).toContain(
      '1 of 68 areas complete',
    );
    expect(safari.meta().complete).toEqual([first!.id]);
    expect(appStore.read(SAFARI_META_KEY, null, (v) => v as SafariMeta)!.complete).toEqual([
      first!.id,
    ]);
  });

  it('shows what is caught by name, and the rest as shadows without a name', async () => {
    caught({ book: { [first!.id]: [FIRST[1]!] } });
    const { el, safari } = await opened(`/safari?book=kanto&area=${first!.id}`);
    expect(safari.run()).toBeNull();
    const items = [...el.querySelectorAll('pv-safari-book-area li')];
    expect(items).toHaveLength(FIRST.length);
    expect(items.filter((one) => one.matches('.caught'))).toHaveLength(1);
    expect(items[1]!.querySelector('a')!.getAttribute('href')).toBe(`/pokemon/${FIRST[1]}`);
    expect(words(items[0]!)).toMatch(/^\?\s?Not caught here yet/);
    expect(words(el.querySelector('pv-safari-book-area header'))).toContain(
      `1 of ${FIRST.length} species`,
    );
    expect(el.querySelector('.stamp')).toBeNull();
  });

  it('puts the areas with a catch first and marks a complete one', async () => {
    caught({
      book: { [first!.id]: FIRST, [second!.id]: speciesOf(second!).slice(0, 1) },
      complete: [first!.id],
    });
    const { el, follow } = await opened('/safari?book=kanto');
    expect(el.querySelectorAll('.started li')).toHaveLength(2);
    expect(el.querySelectorAll('.blank li')).toHaveLength(66);
    expect(words(el.querySelector('.complete .count'))).toBe(
      `Complete · ${FIRST.length} of ${FIRST.length}`,
    );
    expect(words(el.querySelector('pv-safari-book-region header'))).toContain(
      '1 of 68 areas complete',
    );
    await follow(`[data-area="${first!.id}"]`);
    expect(words(el.querySelector('.stamp'))).toBe('Complete: you found them all!');
  });

  it('says when a region needs the internet, and gets it on the next try', async () => {
    stubs.region.mockRejectedValueOnce(new Error('offline'));
    const { el, press, focus, button } = await opened('/safari?book=galar');
    expect(words(el.querySelector('.lost'))).toContain('This region needs the internet once.');
    expect(words(focus())).toBe('Galar');
    button('Try again').focus();
    await press('Try again');
    expect(el.querySelectorAll('.blank li')).toHaveLength(62);
    expect(words(focus())).toBe('Galar');
  });

  it('keeps the focus when the next try fails too', async () => {
    stubs.region.mockRejectedValue(new Error('offline'));
    const { el, press, focus, button } = await opened('/safari?book=galar');
    button('Try again').focus();
    await press('Try again');
    expect(el.querySelector('.lost')).not.toBeNull();
    expect(words(focus())).toBe('Galar');
  });

  it('does not wait for ever when only the names of the species are missing', async () => {
    stubs.traits.mockRejectedValue(new Error('offline'));
    const { el } = await opened('/safari?book=galar');
    expect(el.querySelector('.lost')).not.toBeNull();
  });

  it('opens from the result, and closes to it again', async () => {
    save(
      stateOf({
        phase: 'end',
        walks: 5,
        steps: 0,
        banked: 46,
        done: [{ id: BULBASAUR, p: 88, a: 1 }],
        last: { t: 'caught', id: BULBASAUR, p: 88 },
      }),
    );
    const page = await opened('/safari');
    const { el, press, follow, focus, url } = page;
    await press('Show the result');
    await follow('.place a');
    expect(url()).toBe('/safari?book=johto&area=1');
    expect(el.querySelector('pv-safari-book-area')).not.toBeNull();
    await back(page);
    expect(focus()).toBe(el.querySelector('.place a'));
    // Also after leafing up to the cover, and without leaving anything behind in the history.
    await follow('.place a');
    for (let i = 0; i < 3; i++) await follow('.back');
    expect(url()).toBe('/safari');
    expect(focus()).toBe(el.querySelector('.place a'));
  });

  it('lies over an open expedition without touching it', async () => {
    const state = stateOf({ walks: 3, steps: 20, unrest: 60, bag: [{ id: EASY, p: 30, a: 1 }] });
    save(state);
    const { el, press, safari, type, follow } = await opened('/safari');
    await press('Resume');
    await TestBed.inject(Router).navigateByUrl('/safari?book=all');
    await new Promise((done) => setTimeout(done, 20));
    expect(el.querySelector('pv-safari-trail')).toBeNull();
    await type('3');
    expect(safari.state()).toEqual(state);
    await follow('.back');
    expect(el.querySelector('pv-safari-trail')).not.toBeNull();
  });

  it('does not trust the address', () => {
    expect(bookPlaceOf(null, '285')).toBeNull();
    expect(bookPlaceOf('all', null)).toEqual({ region: null, area: null });
    expect(bookPlaceOf('paldea', '285')).toEqual({ region: null, area: null });
    expect(bookPlaceOf('kanto', '285')).toEqual({ region: 'kanto', area: 285 });
    for (const area of ['x', '-1', '0', '1e3', '9999999', '']) {
      expect(bookPlaceOf('kanto', area)).toEqual({ region: 'kanto', area: null });
    }
  });
});
