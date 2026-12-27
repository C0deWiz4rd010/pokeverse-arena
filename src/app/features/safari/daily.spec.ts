/** The daily card, the questions before the scored run is lost, and the coins on the result. */
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nService } from '../../core/i18n/i18n.service';
import { appStore } from '../../core/storage/envelope-store';
import { ConfirmService } from '../../core/ui/confirm/confirm.service';
import { MODES_COINS_KEY } from '../../game/modes/rewards';
import { EASY, stateOf } from '../../game/modes/safari/safari.testing';
import { loaders, meeting, mountPage, save, saveDaily, seedThrows } from './page.testing';

const DAY = '2027-01-15';
const camped = (banked: number) => stateOf({ walks: 9, steps: 9, camps: 1, banked });

describe('the daily card of the Safari', () => {
  let stubs: ReturnType<typeof loaders>;
  beforeEach(() => {
    localStorage.clear();
    stubs = loaders();
    TestBed.configureTestingModule({ providers: stubs.providers });
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${DAY}T21:30:00Z`) });
  });
  afterEach(() => {
    vi.useRealTimers();
    document.querySelectorAll('pv-safari').forEach((one) => one.remove());
  });

  const mounted = async () => {
    const page = await mountPage();
    const card = () => page.el.querySelector('pv-safari-daily');
    const words = (of: Element | null = card()) => of!.textContent.replace(/\s+/g, ' ').trim();
    const answer = async (yes: boolean) => {
      TestBed.inject(ConfirmService).answer(yes);
      await page.settle();
    };
    return { ...page, card, words, answer, asked: () => TestBed.inject(ConfirmService).current() };
  };

  it('names region, streak and the time that is left, and starts the run', async () => {
    const { words, press, safari, el, focus } = await mounted();
    const name = safari.daily().region.replace(/^./, (first) => first.toUpperCase());
    expect(words()).toContain(`Daily Safari ${name}`);
    expect(words()).toContain('Streak 0');
    expect(words()).toContain('New in 2 h 30 min');
    expect(words()).toContain('40 coins, 10 more for each star.');
    await press('Start the Daily Safari');
    expect(el.querySelector('pv-safari-camp')).not.toBeNull();
    expect(focus().tagName).toBe('H2');
    expect(safari.run()!.day).toBe(DAY);
  });

  it('continues the open run by itself, without a second card for it', async () => {
    saveDaily(DAY, meeting(EASY, { banked: 120 }));
    const { el, words, press } = await mounted();
    expect(el.querySelector('.open')).toBeNull();
    expect(words()).toMatch(/Streak 1 .+ Steps 20 Balls 20 Safe 120 Resume$/);
    await press('Resume');
    expect(el.querySelector('pv-safari-trail')).not.toBeNull();
  });

  it('shows the coins at the end, tells them, and then only how it went', async () => {
    appStore.write(MODES_COINS_KEY, { total: 130, day: DAY, today: 130, milestones: {} });
    saveDaily(DAY, camped(700));
    const { el, press, answer, words, live, card } = await mounted();
    await press('Resume');
    await press('End the expedition');
    await answer(true);
    await vi.waitFor(() => expect(el.querySelector('pv-safari-result')).not.toBeNull());
    expect(words(el.querySelector('pv-payout-line'))).toBe('+20 coinsDaily coin limit reached.');
    expect(words(el.querySelector('.region'))).toBe('Daily Safari · Johto');
    expect(live()).toBe(
      'Expedition over: 700 points, 2 of 3 stars. +20 coins. Daily coin limit reached. Rank 2 is open!',
    );
    await press('Another region');
    expect(words()).toMatch(/700 points · 2 of 3 stars★★☆ Show the result$/);
    expect(card()!.querySelector('.btn-primary')).toBeNull();
    expect(el.querySelector('.over')).toBeNull();
    await press('Show the result');
    expect(el.querySelector('pv-safari-result')).not.toBeNull();
  });

  it('says why a run without points brings no coins', async () => {
    saveDaily(DAY, stateOf({ walks: 9, steps: 9 }));
    const { el, press, answer, live } = await mounted();
    await press('Resume');
    await press('Set off');
    expect(el.textContent).not.toContain('No points, no coins');
    await press('To camp');
    await press('End the expedition');
    await answer(true);
    await vi.waitFor(() => expect(el.querySelector('pv-safari-result')).not.toBeNull());
    expect(el.querySelector('pv-safari-result')!.textContent).toContain(
      'No points, no coins this time.',
    );
    expect(live()).toBe('Expedition over: 0 points, 0 of 3 stars. No points, no coins this time.');
  });

  it('says nothing of coins after a free run without points', async () => {
    save(stateOf({ walks: 9, steps: 9 }));
    const { el, press, answer, live } = await mounted();
    await press('Resume');
    await press('End the expedition');
    await answer(true);
    await vi.waitFor(() => expect(el.querySelector('pv-safari-result')).not.toBeNull());
    expect(el.textContent).not.toContain('no coins');
    expect(live()).toBe('Expedition over: 0 points, 0 of 3 stars.');
  });

  it('offers no result and asks nothing when only the recorded run misses its end', async () => {
    saveDaily(DAY, camped(500));
    const real = localStorage.setItem.bind(localStorage);
    const refused = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
      if (key === 'pv:modes:safari:run') throw new Error('quota');
      real(key, value);
    });
    const first = await mounted();
    await first.press('Resume');
    await first.press('End the expedition');
    await first.answer(true);
    first.fixture.destroy();
    refused.mockRestore();
    const { words, press, asked, el } = await mounted();
    expect(words()).toMatch(/500 points · 1 of 3 stars★☆☆$/);
    expect(el.querySelector('.open')).toBeNull();
    await press('Kanto');
    expect(asked()).toBeNull();
    expect(el.querySelector('pv-safari-camp')).not.toBeNull();
  });

  it('shows only the result once the day is done, not how the last throw ended', async () => {
    const start = meeting(EASY, { steps: 0, banked: 640, camps: 1 });
    saveDaily(DAY, start);
    // Any seed will do for the save, and the luck hangs on it.
    save(start, seedThrows(start, 'caught'), DAY);
    const first = await mounted();
    await first.press('Resume');
    first.key('1').click();
    await first.settle();
    first.fixture.destroy();
    const { words, press, live } = await mounted();
    expect(words()).toMatch(/656 points · 2 of 3 stars★★☆ Show the result$/);
    // Whoever wants to know finds it there.
    await press('Show the result');
    expect(live()).toMatch(/^You caught Pidgey! 30 points\. Expedition over: 656 points/);
  });

  it('asks before a free run takes the place of the scored one', async () => {
    saveDaily(DAY, camped(500));
    const { press, asked, answer, safari } = await mounted();
    await press('Kanto');
    expect(asked()).toMatchObject({
      title: 'Give up the Daily Safari?',
      text: "It earns no coins and you can't start it again.",
    });
    await answer(false);
    expect(safari.daily().state).toBe('running');
    await press('Hoenn');
    await answer(true);
    expect(safari.state()!.region).toBe('hoenn');
    expect(safari.daily()).toMatchObject({ state: 'done', points: 500 });
  });

  it('says of an older one that it can still be paid', async () => {
    saveDaily('2027-01-14', camped(500));
    const { el, press, asked, answer } = await mounted();
    expect(el.querySelector('.open')!.textContent).toContain('From an earlier day.');
    await press('Start the Daily Safari');
    expect(asked()!.title).toBe('Give up your older Daily Safari?');
    await answer(false);
  });

  it.each([
    [149, 'Finish it for its coins.'],
    [150, 'You have reached the coin limit for today. Finish it on another day to get its coins.'],
  ])('with %i coins paid today it says of an older one: %s', async (today, words) => {
    appStore.write(MODES_COINS_KEY, { total: today, day: DAY, today, milestones: {} });
    saveDaily('2027-01-14', camped(500));
    const page = await mounted();
    const line = page.words(page.el.querySelector('.overdue'));
    expect(line).toBe(`From an earlier day. ${words}`);
  });

  it('says on the card when the region needs the internet', async () => {
    stubs.region.mockRejectedValueOnce(new Error('offline'));
    const { press, words, safari, live, el } = await mounted();
    await press('Start the Daily Safari');
    expect(words()).toContain('This region needs the internet once.');
    expect(live()).toContain('This region needs the internet once.');
    expect(el.querySelector('.regions .lost')).toBeNull();
    expect(safari.daily().state).toBe('open');
  });

  it('becomes the card of the next day when the page stays open', async () => {
    vi.useRealTimers();
    vi.useFakeTimers({
      toFake: ['Date', 'setInterval', 'clearInterval'],
      now: new Date(`${DAY}T23:59:50Z`),
    });
    saveDaily(DAY, camped(500));
    const { safari, settle, el } = await mounted();
    const { region } = safari.daily();
    vi.advanceTimersByTime(15_000);
    await settle();
    expect(safari.today()).toBe('2027-01-16');
    expect(safari.daily()).toMatchObject({ state: 'open' });
    expect(safari.daily().region).not.toBe(region);
    expect(el.querySelector('.open')).not.toBeNull();
  });

  it('speaks German', async () => {
    const i18n = TestBed.inject(I18nService);
    await i18n.set('de');
    try {
      const { words } = await mounted();
      expect(words()).toContain('Tagessafari Sinnoh');
      expect(words()).toContain('Tagessafari starten');
      expect(words()).toContain('Neu in 2 Std. 30 Min.');
    } finally {
      await i18n.set('en');
    }
  });
});
