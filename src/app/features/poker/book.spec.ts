/** The combo book: its address, the way back out of it, and what it says of every word. */
import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, Router, Scroll } from '@angular/router';
import type { Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appStore } from '../../core/storage/envelope-store';
import { EMPTY_BOOK, noteCombos } from '../../game/modes/poker/book';
import { EMPTY_META, POKER_META_KEY } from '../../game/modes/poker/meta';
import type { Combo } from '../../game/modes/poker/types';
import { dealt, loaders, mountPage, save } from './page.testing';

const bookWith = (...all: [Combo['feature'], string, number][]) =>
  noteCombos(
    EMPTY_BOOK,
    all.map(([feature, word, size]) => ({ feature, word, size, bonus: 0 })),
  );

describe('the combo book', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: loaders().providers });
  });
  afterEach(() => document.querySelectorAll('pv-poker').forEach((one) => one.remove()));

  const played = (book: string) =>
    appStore.write(POKER_META_KEY, { ...EMPTY_META, runs: 1, rounds: 4, book });
  const opened = async (url: string) => {
    // The app does this at its start; the back button of the browser needs it.
    TestBed.inject(Router).setUpLocationChangeListener();
    await TestBed.inject(Router).navigateByUrl(url);
    const page = await mountPage();
    const twice = async () => {
      await page.settle();
      await page.settle();
    };
    return {
      ...page,
      follow: async (selector: string) => {
        page.one(selector).click();
        await twice();
      },
      back: async () => {
        TestBed.inject(Location).back();
        await twice();
      },
      url: () => TestBed.inject(Router).url,
    };
  };

  it('opens from the start page and closes to it, with the focus on what was opened', async () => {
    played(bookWith(['color', 'red', 5], ['type', 'fire', 3]));
    const { follow, focus, url, text } = await opened('/poker');
    expect(text('.album')).toBe('Combo book 2 of 55 combos');
    await follow('.album');
    expect(url()).toBe('/poker?book=all');
    expect(focus().textContent).toBe('Combo book');
    await follow('.back');
    expect(url()).toBe('/poker');
    expect(focus().classList).toContain('album');
  });

  it('adds nothing to the history on the way out, however it was opened', async () => {
    played(EMPTY_BOOK);
    await TestBed.inject(Router).navigateByUrl('/play');
    const page = await opened('/poker');
    await page.follow('.album');
    await page.follow('.back');
    await page.back();
    expect(page.url()).toBe('/play');
    page.el.remove();
    page.fixture.destroy();
    const direct = await opened('/poker?book=all');
    await direct.follow('.back');
    expect(direct.url()).toBe('/poker');
    expect(direct.focus().classList).toContain('album');
    await direct.back();
    expect(direct.url()).toBe('/play');
  });

  it('says for all 55 words how big the biggest combo was, never by the color alone', async () => {
    played(bookWith(['color', 'red', 5], ['type', 'fire', 3], ['egg', 'water2', 4]));
    const { el, text } = await opened('/poker?book=all');
    expect(text('.cover .sum')).toBe('3 of 55 combos 1 with 5 cards');
    const heads = [...el.querySelectorAll('pv-poker-book h3')].map((one) =>
      one.textContent.replace(/\s+/g, ' ').trim(),
    );
    expect(heads).toEqual(['Color 1 of 10', 'Type 1 of 18', 'Shape 0 of 14', 'Egg group 1 of 13']);
    const items = [...el.querySelectorAll('pv-poker-book li')];
    expect(items).toHaveLength(55);
    const found = items.filter((one) => !one.matches('.blank'));
    expect(found.map((one) => one.textContent.replace(/\s+/g, ' ').trim())).toEqual([
      'Red 5 cards',
      'Fire 3 cards',
      expect.stringMatching(/ 4 cards$/),
    ]);
    for (const one of items) {
      if (one.matches('.blank')) expect(one.textContent).toContain('Not yet');
    }
  });

  it('survives a damaged save, and is then empty', async () => {
    played('5'.repeat(20));
    const { text } = await opened('/poker?book=all');
    expect(text('.cover .sum')).toBe('0 of 55 combos 0 with 5 cards');
  });

  it('counts the combos of the open run at once, and leaves the run alone', async () => {
    const state = dealt({ book: bookWith(['shape', 'wings', 4]) });
    save(state);
    const { follow, poker, text, el, press, type, settle } = await opened('/poker');
    expect(text('.album')).toBe('Combo book 1 of 55 combos');
    await press('.open .btn');
    expect(el.querySelector('pv-poker-table')).not.toBeNull();
    await TestBed.inject(Router).navigateByUrl('/poker?book=all');
    await settle();
    expect(el.querySelector('pv-poker-table')).toBeNull();
    expect(text('.cover .sum')).toContain('1 of 55 combos');
    await type('1');
    await type('p');
    expect(poker.state()).toEqual(state);
    await follow('.back');
    expect(el.querySelector('pv-poker-table')).not.toBeNull();
  });

  it('is not offered before the first combo', async () => {
    const { one, focus, follow, url } = await opened('/poker');
    expect(one('.album')).toBeNull();
    // Opened by its address all the same: out of it the focus has to go somewhere.
    await TestBed.inject(Router).navigateByUrl('/poker?book=all');
    await vi.waitFor(() => expect(one('.back')).not.toBeNull());
    await follow('.back');
    expect(url()).toBe('/poker');
    expect(focus().id).toBe('poker-which');
  });

  it('brings its link back into sight when the router scrolls to the top after it', async () => {
    played(EMPTY_BOOK);
    const page = await opened('/poker?book=all');
    await page.follow('.back');
    const link = page.focus();
    vi.spyOn(link, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, innerHeight, 100, 50));
    const show = (link.scrollIntoView = vi.fn());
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
});
