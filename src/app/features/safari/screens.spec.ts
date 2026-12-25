/** Start, trail and result by themselves, in states that are slow to reach through the page. */
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ConfirmService } from '../../core/ui/confirm/confirm.service';
import { appStore } from '../../core/storage/envelope-store';
import { EMPTY_SAFARI_META, SAFARI_META_KEY } from '../../game/modes/safari/meta';
import { BULBASAUR, EASY, PIKACHU, stateOf } from '../../game/modes/safari/safari.testing';
import type { Catch, SafariState } from '../../game/modes/safari/types';
import { loaders, meeting, mountPage, save } from './page.testing';

const BAG: Catch[] = [
  { id: PIKACHU, p: 48, a: 1 },
  { id: EASY, p: 30, a: 1 },
];

describe('the screens of the Safari', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: loaders().providers });
  });
  afterEach(() => document.querySelectorAll('pv-safari').forEach((one) => one.remove()));

  const resumed = async (state: SafariState) => {
    save(state);
    const page = await mountPage();
    await page.press('Resume');
    return page;
  };
  /** The words of all parts, also of those that only the layout keeps apart. */
  const text = (el: Element | null) => {
    const parts: string[] = [];
    const walker = document.createTreeWalker(el!, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) parts.push(walker.currentNode.nodeValue!);
    return parts.join(' ').replace(/\s+/g, ' ').trim();
  };

  it('shows the open run and the record on the travel board', async () => {
    appStore.write(SAFARI_META_KEY, { ...EMPTY_SAFARI_META, runs: 3, stars: 4, best: 712 });
    save(meeting(EASY, { banked: 120, done: BAG, camps: 1 }));
    const { el } = await mountPage();
    expect(text(el.querySelector('.open'))).toMatch(
      /Your expedition in Johto Steps 20 Balls \d+ Safe 120 Resume/,
    );
    expect(text(el.querySelector('.record'))).toMatch(/Stars 4 Most points 712 Expeditions 3/);
  });

  it.each([
    [{ steps: 20 }, 'To camp 2 steps · secures 93'],
    [{ steps: 20, bag: [] }, 'To camp 2 steps · calms things down'],
    [{ steps: 1 }, 'Finish · backpack counts half'],
    [{ steps: 1, bag: [] }, 'End the expedition'],
    [{ steps: 9, balls: 0 }, 'To camp and finish'],
  ])('says on the camp button what it does: %o', async (over, words) => {
    const { key } = await resumed(stateOf({ walks: 4, unrest: 80, balls: 9, bag: BAG, ...over }));
    expect(text(key('l').querySelector('span'))).toBe(words.split(/ (?=\d)/)[0]);
    expect(text(key('l'))).toContain(words);
  });

  it('shows before the first step that the way back costs nothing', async () => {
    const { press, key, el } = await mountPage();
    await press('Johto');
    await press('Set off');
    expect(text(key('l'))).toContain('costs nothing yet');
    key('l').click();
    await new Promise((done) => setTimeout(done, 20));
    expect(el.querySelector('pv-safari-camp')).not.toBeNull();
  });

  it('names a Pokémon, its points and what is known of it', async () => {
    const { el, key } = await resumed(meeting(PIKACHU, { bag: BAG }));
    expect(text(el.querySelector('.plate'))).toMatch(
      /^Pikachu Lv 7 · \d+ points Caught already: half the points$/,
    );
    expect(text(key('1'))).toMatch(/^Ball · \d+%/);
    expect(text(el.querySelector('.worth'))).toContain('2 different species: points times 1.2');
  });

  it('shows the stars, the best catch and what came from which area', async () => {
    const done: Catch[] = [...BAG, { id: BULBASAUR, p: 88, a: 2 }, { id: EASY, p: 15, a: 2 }];
    const { el, press } = await resumed(
      stateOf({ walks: 5, steps: 9, camps: 1, banked: 660, done, unrest: 0, balls: 3 }),
    );
    await press('End the expedition');
    TestBed.inject(ConfirmService).answer(true);
    await new Promise((done) => setTimeout(done, 400));
    const result = el.querySelector('pv-safari-result')!;
    expect(text(result)).toContain('660 points');
    expect(text(result)).toContain('A great trip!');
    expect(text(result)).toMatch(/Best catch Bulbasaur 88 pts/);
    expect(text(result)).toMatch(/Route 1 .*Route 2 /);
    // Nothing was in the backpack, so nothing was halved.
    expect(text(result)).not.toContain('half');
  });

  it('settles a finished run on the next visit and does not offer it again', async () => {
    save(
      stateOf({
        phase: 'end',
        walks: 5,
        steps: 0,
        banked: 46,
        done: BAG,
        last: { t: 'fled', id: EASY, p: 0 },
      }),
    );
    const { el, safari } = await mountPage();
    expect(el.querySelector('.open')).toBeNull();
    expect(safari.open()).toBeNull();
    expect(safari.meta().runs).toBe(1);
  });
});
