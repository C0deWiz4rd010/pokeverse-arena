import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nService } from '../../core/i18n/i18n.service';
import { ShortcutsService } from '../../core/ui/keyboard';
import { ConfirmService } from '../../core/ui/confirm/confirm.service';
import {
  SHIPPED,
  EASY,
  MEWTWO,
  PIKACHU,
  TINY,
  stateOf,
} from '../../game/modes/safari/safari.testing';
import type { Catch, SafariState } from '../../game/modes/safari/types';
import { hear, loaders, meeting, mountPage, save, seedThrows } from './page.testing';
import { REGION_LOOK } from './region-look';

const BAG: Catch[] = [{ id: PIKACHU, p: 48, a: 1 }];

describe('SafariComponent', () => {
  let stubs: ReturnType<typeof loaders>;
  beforeEach(() => {
    localStorage.clear();
    stubs = loaders();
    TestBed.configureTestingModule({ providers: stubs.providers });
  });
  afterEach(() => {
    document.querySelectorAll('pv-safari, [id^="root"]').forEach((one) => one.remove());
    Reflect.deleteProperty(navigator, 'getGamepads');
    vi.restoreAllMocks();
  });

  /** The page with this run continued. */
  const resumed = async (state: SafariState, seed?: string) => {
    save(state, seed);
    const page = await mountPage();
    await page.press('Resume');
    return page;
  };

  it('shows on every tile a Pokémon that lives there', () => {
    for (const { id, areas } of SHIPPED) {
      const all = areas.flatMap(({ ways }) =>
        Object.values(ways)
          .flat()
          .map(([mon]) => mon),
      );
      expect(all, id).toContain(REGION_LOOK[id][0]);
    }
  });

  it('goes from the travel board to camp and on the way, with the focus where it is needed', async () => {
    const { el, press, focus, act, safari, live } = await mountPage();
    expect(el.querySelectorAll('h1')).toHaveLength(1);
    expect(el.querySelectorAll('[data-region]')).toHaveLength(8);
    await press('Johto');
    expect(el.querySelectorAll('pv-safari-camp .area')).toHaveLength(3);
    expect(focus().tagName).toBe('H2');
    await press('Set off');
    expect(focus().dataset['key']).toBe('3');
    expect(safari.state()!.walks).toBe(0);
    await act('3');
    expect(safari.state()!.walks).toBe(1);
    expect(focus().dataset['key']).toBe('1');
    expect(live()).toMatch(/^Wild .+, level \d+\. Catch chance \d+ percent, \d+ points\./);
  });

  it('chooses area and way at camp with one press', async () => {
    const { el, press, safari, settle } = await mountPage();
    await press('Johto');
    const at = safari.areas()!.findIndex(({ id }) => id === 2) as 0 | 1 | 2;
    const card = el.querySelectorAll('pv-safari-camp .area')[at]!;
    [...card.querySelectorAll<HTMLElement>('[role=radio]')]
      .find((one) => one.textContent!.includes('Surf'))!
      .click();
    await settle();
    expect(safari.state()).toMatchObject({ at, way: 'surf', walks: 0 });
    expect(el.querySelector('.go')!.textContent).toContain('Route 2 · Surf');
  });

  it('never walks away when Ball is pressed again and again, also after a catch', async () => {
    const start = meeting(EASY);
    const { key, settle, wait, safari, focus, live } = await resumed(
      start,
      seedThrows(start, 'missed', 'caught'),
    );
    expect(focus()).toBe(key('1'));
    for (let i = 0; i < 5; i++) {
      focus().click();
      focus().click(); // too quick: ignored
      await settle();
      await wait();
      expect(focus()).toBe(key('1'));
    }
    expect(safari.state()).toMatchObject({ walks: 1, balls: 18, phase: 'trail', meet: null });
    expect(safari.state()!.bag).toHaveLength(1);
    expect(key('1').getAttribute('aria-disabled')).toBe('true');
    expect(key('1').disabled).toBe(false);
    expect(live()).toBe('Nobody here. Go on!');
  });

  it('saves a throw before the ball has told anything, so a reload shows the same', async () => {
    const start = meeting(EASY);
    const { el, key, settle, wait, safari } = await resumed(start, seedThrows(start, 'caught'));
    key('1').click();
    await settle();
    expect(el.querySelector('.thrown')).not.toBeNull();
    expect(el.querySelector('.said')).toBeNull();
    expect(key('1').getAttribute('aria-disabled')).toBe('true');
    const stored = JSON.parse(localStorage.getItem('pv:modes:safari:run')!).data.state;
    expect(stored.last.t).toBe('caught');
    await wait();
    expect(el.querySelector('.said')!.textContent).toContain('You caught Pidgey!');
    expect(safari.state()).toEqual(stored);
  });

  it('gives the focus to Ball after a bait and says the new chance', async () => {
    const { act, key, focus, live, safari } = await resumed(meeting(MEWTWO));
    await act('2');
    expect(safari.state()!.meet!.baited).toBe(true);
    expect(focus()).toBe(key('1'));
    expect(live()).toMatch(/^The bait is out\. Catch chance \d+ percent, risk [\d.]+ percent\.$/);
    key('2').click();
    expect(safari.state()!.bait).toBe(3);
  });

  it.each([
    [2, /^Mewtwo broke free\. 1 ball left\. Final stretch: 1 ball left\./],
    [1, /^Mewtwo broke free\. That was your last ball\.$/],
  ])('says after a miss with %i balls what is left', async (balls, words) => {
    const start = meeting(MEWTWO, { balls, bag: BAG });
    const { act, live, key, focus, safari } = await resumed(start, seedThrows(start, 'missed'));
    await act('1');
    expect(live()).toMatch(words);
    expect(focus()).toBe(key('1'));
    expect(key('3').getAttribute('aria-disabled')).toBe(balls === 1 ? 'true' : null);
    if (balls > 1) return;
    // The only way on leads home, without a question.
    expect(key('l').classList).toContain('btn-primary');
    key('l').click();
    await vi.waitFor(() => expect(safari.state()!.phase).toBe('end'));
    expect(safari.state()!.banked).toBe(52);
  });

  it('says why nothing happens with 0 balls', async () => {
    const { key, live, settle } = await resumed(
      stateOf({ walks: 3, balls: 0, unrest: 60, steps: 9, bag: BAG }),
    );
    for (const name of ['1', '2', '3']) {
      expect(key(name).getAttribute('aria-disabled')).toBe('true');
      key(name).click();
      await settle();
      expect(live()).toBe('You have no balls left.');
    }
  });

  it('asks before a backpack counts half, and closes the question when another tab moves on', async () => {
    const state = stateOf({ walks: 5, steps: 1, unrest: 60, bag: BAG });
    const { key, settle, safari, live, focus } = await resumed(state);
    const { current, answer } = (() => {
      const confirm = TestBed.inject(ConfirmService);
      return { current: confirm.current, answer: (yes: boolean) => confirm.answer(yes) };
    })();
    expect(key('l').textContent).toContain('Finish · backpack counts half');
    key('l').click();
    await settle();
    expect(current()!.text).toBe('Not enough steps for camp: your backpack counts half.');
    save({ ...state, rev: state.rev + 1, balls: 7 });
    hear();
    await settle();
    expect(current()).toBeNull();
    expect(live()).toBe('Updated from another tab.');
    expect(safari.state()).toMatchObject({ balls: 7, phase: 'trail' });
    key('l').click();
    await settle();
    answer(true);
    await vi.waitFor(() => expect(focus().closest('pv-safari-result')).not.toBeNull());
    expect(safari.state()).toMatchObject({ phase: 'end', banked: 26 });
    expect(live()).toBe('Expedition over: 26 points, 0 of 3 stars.');
  });

  it('moves the focus to the camp after going there', async () => {
    const { el, focus, live } = await resumed(
      stateOf({ walks: 3, steps: 20, unrest: 60, bag: BAG }),
    );
    el.querySelector<HTMLElement>('[data-key="l"]')!.click();
    await vi.waitFor(() => expect(focus().closest('pv-safari-camp')).not.toBeNull());
    expect(live()).toMatch(/^Safe at camp: 52 points, 1 species\./);
    expect(el.querySelector('.end')).not.toBeNull();
  });

  it('plays by keys, unless they are switched off', async () => {
    const { type, wait, safari, press, key } = await mountPage();
    await press('Johto');
    await type('3');
    expect(safari.state()!.walks).toBe(0);
    await press('Set off');
    expect(key('3').getAttribute('aria-keyshortcuts')).toBe('3');
    await type('3');
    await wait();
    expect(safari.state()!.walks).toBe(1);
    await type('1');
    await wait();
    expect(safari.state()!.balls).toBe(19);
    TestBed.inject(ShortcutsService).setEnabled(false);
    const { rev } = safari.state()!;
    await type('3');
    expect(safari.state()!.rev).toBe(rev);
    TestBed.inject(ShortcutsService).setEnabled(true);
  });

  it('plays with a gamepad: A presses, B goes on, X puts out bait, Y goes to camp', async () => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
    Object.defineProperty(navigator, 'getGamepads', {
      value: () => [{ connected: true, axes: [0, 0], buttons }],
      configurable: true,
    });
    const { safari, wait, settle, el, focus } = await resumed(meeting(MEWTWO, { bag: BAG }));
    const tap = async (i: number) => {
      const down = (pressed: boolean) => (buttons[i] = { pressed, value: +pressed });
      const frames = () => new Promise((done) => setTimeout(done, 60));
      down(true);
      await frames();
      down(false);
      await frames();
      await settle();
      if (el.querySelector('pv-safari-trail')) await wait();
    };
    await tap(2);
    expect(safari.state()!.meet!.baited).toBe(true);
    await tap(0);
    expect(safari.state()!.balls).toBe(19);
    await tap(3);
    await vi.waitFor(() => expect(focus().closest('pv-safari-camp')).not.toBeNull());
    expect(safari.state()!.camps).toBe(1);
    // The focus is on the heading, and one push of the D-pad leads past all areas to the button.
    await tap(13);
    expect(focus().classList).toContain('go');
    await tap(0);
    expect(el.querySelector('pv-safari-trail')).not.toBeNull();
    // Y goes back, for nothing has been walked, and off again.
    await tap(3);
    expect(el.querySelector('pv-safari-camp')).not.toBeNull();
    await tap(3);
    expect(el.querySelector('pv-safari-trail')).not.toBeNull();
    await tap(1);
    expect(safari.state()!.walks).toBe(2);
  });

  it('starts nothing without the data of a region and says which one', async () => {
    stubs.region.mockRejectedValueOnce(new Error('offline'));
    const { el, press, safari, live } = await mountPage();
    await press('Hoenn');
    // On the tile itself: a note above the tiles can be out of sight.
    const words = 'This region needs the internet once.';
    expect(el.querySelector('[data-region="hoenn"]')!.textContent).toContain(words);
    expect(live()).toBe(`Hoenn: ${words}`);
    expect(safari.run()).toBeNull();
  });

  it('shows in the picture why a press did nothing, until something happens', async () => {
    const { el, press, key, settle, act, live } = await mountPage();
    await press('Johto');
    await press('Set off');
    expect(el.querySelector('.often')!.textContent).toBe('Common here');
    expect(key('3').classList).toContain('btn-primary');
    expect(key('1').classList).not.toContain('btn-primary');
    key('1').click();
    await settle();
    expect(el.querySelector('.said')!.textContent).toBe('Nobody here. Go on!');
    expect(live()).toBe('Nobody here. Go on!');
    await act('3');
    expect(el.querySelector('.said')).toBeNull();
    expect(key('1').classList).toContain('btn-primary');
    expect(key('3').classList).not.toContain('btn-primary');
  });

  it('does not repeat on the trail what the camp has told', async () => {
    const { el, press } = await resumed(
      stateOf({ walks: 5, steps: 9, scares: 1, last: { t: 'scare', id: 0, p: 146 } }),
    );
    expect(el.querySelector('.said')!.textContent).toContain('lose your backpack (146 points)');
    await press('Set off');
    expect(el.querySelector('.said')).toBeNull();
  });

  it('takes a held Enter for one press, whatever button has the focus by then', async () => {
    const { key, press } = await mountPage();
    /** Whether the browser would click the button. */
    const enter = (target: Element, repeat: boolean) =>
      target.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', repeat, bubbles: true, cancelable: true }),
      );
    await press('Johto');
    await press('Set off');
    for (const name of ['1', '3', 'l']) {
      expect(enter(key(name), false)).toBe(true);
      expect(enter(key(name), true)).toBe(false);
    }
    // Links and text fields keep their own ways.
    expect(enter(document.body, true)).toBe(true);
  });

  it('tells who is there when a run goes on', async () => {
    const { live, focus, key } = await resumed(
      meeting(MEWTWO, { balls: 3, last: { t: 'missed', id: MEWTWO, p: 0 } }),
    );
    expect(focus()).toBe(key('1'));
    expect(live()).toMatch(
      /^Mewtwo broke free\. 3 balls left\. Wild Mewtwo, level 7\. .+ Final stretch: 3 balls left\.$/,
    );
  });

  it('keeps the focus where a run cannot be shown, and asks there about half a backpack', async () => {
    stubs.region.mockRejectedValue(new Error('offline'));
    const { el, press, focus, settle, safari } = await resumed(
      stateOf({ walks: 5, steps: 1, unrest: 60, bag: BAG }),
    );
    expect(focus().textContent).toContain('needs the internet once');
    await press('End the expedition');
    const confirm = TestBed.inject(ConfirmService);
    expect(confirm.current()!.text).toBe('Not enough steps for camp: your backpack counts half.');
    confirm.answer(false);
    await settle();
    await press('Try again');
    expect(focus().textContent).toContain('needs the internet once');
    stubs.region.mockResolvedValue(TINY);
    await press('Try again');
    expect(el.querySelector('pv-safari-trail')).not.toBeNull();
    expect(focus().dataset['key']).toBe('3');
    expect(safari.state()!.phase).toBe('trail');
  });

  it('shows after a reload how the last throw of a run ended', async () => {
    const start = meeting(EASY, { steps: 0, banked: 640, camps: 1 });
    const seed = seedThrows(start, 'caught');
    const first = await resumed(start, seed);
    first.key('1').click();
    await first.settle();
    first.fixture.destroy();
    const { el, press, focus, live } = await mountPage();
    const card = el.querySelector('.over')!.textContent;
    expect(card).toContain('You caught Pidgey!');
    expect(card).toMatch(/656\s+points/);
    await press('Show the result');
    expect(focus().closest('pv-safari-result')).not.toBeNull();
    expect(live()).toMatch(/^You caught Pidgey! .+ Expedition over: 656 points, 2 of 3 stars\.$/);
  });

  it('does not continue a run that a start is about to replace', async () => {
    save(meeting(EASY));
    const { press, button, settle, safari, focus, el } = await mountPage();
    let arrive!: () => void;
    stubs.region.mockImplementationOnce(
      () => new Promise((done) => (arrive = () => done(SHIPPED[0]!))),
    );
    await press('Kanto');
    TestBed.inject(ConfirmService).answer(true);
    await settle();
    expect((button('Resume') as HTMLButtonElement).disabled).toBe(true);
    // Another tab plays on meanwhile: the question was about an older state.
    save(meeting(EASY, { rev: 5, balls: 11 }));
    hear();
    arrive();
    await settle();
    expect(safari.state()).toMatchObject({ region: 'johto', balls: 11 });
    expect(focus().closest('.note')).not.toBeNull();
    expect(el.querySelector('.note')!.textContent).toContain('open in another tab');
  });

  it('names a region in German on every screen', async () => {
    const i18n = TestBed.inject(I18nService);
    await i18n.set('de');
    try {
      const { el, press, settle, fixture } = await mountPage();
      const words = () => el.textContent;
      expect(el.querySelector('[data-region="unova"]')!.textContent).toContain('Einall');
      await press('Einall');
      expect(el.querySelector('pv-safari-camp h2')!.textContent).toContain('Dein Lager in Einall');
      expect(words()).not.toContain('Unova');
      const run = JSON.parse(localStorage.getItem('pv:modes:safari:run')!).data;
      fixture.destroy();
      save({ ...run.state, rev: 9, walks: 1, steps: 9 }, run.seed);
      const later = await mountPage();
      expect(later.el.querySelector('.open')!.textContent).toContain('Deine Expedition in Einall');
      await later.press('Fortsetzen');
      await later.press('Expedition beenden');
      TestBed.inject(ConfirmService).answer(true);
      await settle();
      const result = later.el.querySelector('pv-safari-result')!.textContent;
      expect(result).toContain('Noch mal nach Einall');
      expect(result).not.toContain('Unova');
    } finally {
      await i18n.set('en');
    }
  });

  it('asks before a new expedition replaces the open one', async () => {
    save(meeting(EASY));
    const { press, safari, settle } = await mountPage();
    const confirm = TestBed.inject(ConfirmService);
    await press('Kanto');
    expect(confirm.current()!.title).toBe('Start a new expedition?');
    confirm.answer(false);
    await settle();
    expect(safari.state()!.region).toBe('johto');
    await press('Kanto');
    confirm.answer(true);
    await settle();
    expect(safari.state()!.region).toBe('kanto');
  });

  it('lets a run end whose area is gone from the data, with all points', async () => {
    const { el, press, safari, settle, focus } = await resumed(
      stateOf({ areas: [1, 2, 99], walks: 3, steps: 20, unrest: 60, bag: BAG }),
    );
    expect(focus().textContent).toContain('no longer exists');
    await press('End the expedition');
    await settle();

    expect(safari.state()).toMatchObject({ phase: 'end', banked: 52 });
    expect(el.querySelector('pv-safari-result')!.textContent).toContain('Your best expedition');
  });
});
