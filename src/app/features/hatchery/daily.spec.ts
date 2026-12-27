/** The daily card, the questions before the scored run is lost, its result, and what it explains. */
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nService } from '../../core/i18n/i18n.service';
import { appStore } from '../../core/storage/envelope-store';
import { FAMILY, animal, order } from '../../game/modes/hatchery/hatchery.testing';
import { BIG } from '../../game/modes/hatchery/order';
import type { HatcheryState } from '../../game/modes/hatchery/types';
import { MODES_COINS_KEY } from '../../game/modes/rewards';
import { hurry, inRun, loaders, mountPage, save, saveDaily } from './page.testing';

const DAY = '2027-01-15';
const CARD = 'pv-hatchery-daily';
const START = '[data-daily]';

const SON = animal('pikachu', 'm', [], { id: 91, gen: 1 });
const ONE: HatcheryState['delivered'] = [{ order: order('pikachu'), animal: SON, points: 100 }];
const ALL: HatcheryState['delivered'] = [
  ...ONE,
  { order: order('pikachu', [], { no: 2, kind: BIG }), animal: { ...SON, id: 92 }, points: 800 },
];
const daily = (over: Partial<HatcheryState> = {}) =>
  inRun(FAMILY, [], { weeks: 6, nextId: 100, orderNo: 3, ...over });
const closing = (points: number, delivered = ONE) =>
  daily({ week: 7, phase: 'closing', points, delivered });

describe('the daily card of the Hatchery', () => {
  let stubs: ReturnType<typeof loaders>;
  beforeEach(() => {
    localStorage.clear();
    stubs = loaders();
    hurry();
    TestBed.configureTestingModule({ providers: stubs.providers });
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${DAY}T21:30:00Z`) });
  });
  afterEach(() => {
    vi.useRealTimers();
    TestBed.resetTestingModule();
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });
  const paid = (today: number) =>
    appStore.write(MODES_COINS_KEY, { total: today, day: DAY, today, milestones: {} });

  const lines = () =>
    [...document.querySelectorAll('pv-payout-line p')].map((line) => line.textContent.trim());

  it('names the coins, the streak and the time that is left, and starts the run', async () => {
    const { text, press, hatchery, focus, live, one } = await mountPage();
    expect(text(CARD)).toMatch(/^Daily Hatchery Streak 0 New in 2 h 30 min Six weeks with six/);
    expect(text(CARD)).toContain('10 more for each star and 10 for the big order.');
    expect(text(`${CARD} .most`)).toBe('Up to 80 coins today');
    expect(text(START)).toBe('Start the Daily Hatchery');
    // Free runs stay what they were.
    expect(text('[data-new]')).toBe('New run');
    await press(START);
    expect(hatchery.run()!.day).toBe(DAY);
    expect(one('pv-hatchery-pick')).toBeNull();
    expect(focus().id).toBe('hatchery-week');
    expect(live()).toMatch(/^Week 1 of 6\. 100 Taler\. 0 points\. Your first week! Choose two/);
  });

  it.each([
    [0, 'Up to 80 coins today', false],
    [70, 'Up to 80 coins today', false],
    [71, 'Up to 79 coins today', true],
    [149, 'Up to 1 coin today', true],
    [150, 'Daily coin limit reached.', false],
  ])('says how many coins are left with %i paid, and why', async (today, words, isShared) => {
    paid(today);
    const { text } = await mountPage();
    expect(text(`${CARD} .most`)).toBe(words);
    expect(text(CARD).includes('All modes together pay 150 coins a day.')).toBe(isShared);
  });

  it('continues the open run by itself, without a second card for it', async () => {
    saveDaily(DAY, daily({ week: 3, points: 100, delivered: ONE }));
    const { text, press, one, focus } = await mountPage();
    expect(one('[data-resume]')).toBeNull();
    expect(text('#hatchery-start')).toBe('Twelve weeks in the Hatchery');
    expect(text(CARD)).toMatch(/Streak 1 .+ Week 3 of 6 · 100 points Resume$/);
    await press(START);
    expect(text('#hatchery-week')).toMatch(/^Week 3 of 6/);
    expect(focus().id).toBe('hatchery-week');
  });

  it('shows the coins at the end, tells them, and then only how it went', async () => {
    paid(130);
    saveDaily(DAY, closing(1000, ALL));
    const { press, text, live, one, focus } = await mountPage();
    await press(START);
    await press('[data-week]');
    expect(lines()).toEqual(['+20 coins', 'Daily coin limit reached.']);
    expect(text('pv-hatchery-end .which')).toBe('Daily Hatchery');
    expect(text('pv-hatchery-end')).toContain('Your reputation from all runs: 1000 points.');
    expect(live()).toBe('1000 points. 3 of 3 stars. +20 coins. Daily coin limit reached.');
    await press('[data-pad-back]');
    expect(focus().id).toBe('hatchery-start');
    expect(text(CARD)).toMatch(/1000 points · 3 of 3 stars\s*★★★ Show the result$/);
    expect(one('.last')).toBeNull();
    expect(one(`${CARD} .most`)).toBeNull();
    await press(START);
    expect(one('pv-hatchery-end')).not.toBeNull();
    // And from here on to a free run.
    await press('pv-hatchery-end .btn-primary');
    expect(one('pv-hatchery-pick')).not.toBeNull();
  });

  it('says in sight and for the ears that the coins could not be saved, and pays them later', async () => {
    saveDaily(DAY, closing(1000, ALL));
    const { press, text, live, wait } = await mountPage();
    await press(START);
    const write = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
      if (key === `pv:${MODES_COINS_KEY}`) throw new Error('quota');
      write(key, value);
    });
    await press('[data-week]');
    const why = "Your browser can't save right now. You get your coins once it works again.";
    expect(lines().join(' ')).toBe(why);
    expect(live()).toContain(why);
    expect(text('pv-hatchery-end')).not.toMatch(/reputation|best run/);
    spy.mockRestore();
    document.dispatchEvent(new Event('visibilitychange'));
    await wait();
    expect(lines()).toEqual(['+80 coins']);
    expect(text('pv-hatchery-end')).toContain('Your reputation from all runs: 1000 points.');
  });

  it('says why there are no coins when nobody got anything', async () => {
    saveDaily(DAY, closing(0, []));
    const { press, text, live } = await mountPage();
    await press(START);
    await press('[data-week]');
    const why = 'No coins this time: you need at least one delivery for them.';
    expect(text('.unpaid')).toBe(why);
    expect(live()).toContain(why);
  });

  it('asks before giving up, and says that this brings no coins', async () => {
    saveDaily(DAY, daily({ week: 2, points: 100, delivered: ONE }));
    const { press, text, one, question, wait, hatchery } = await mountPage();
    await press(START);
    await press('#tab-orders');
    await press('.give-up');
    expect(question()).toContain('Your points stay as its result, but you get no coins.');
    one('[role="alertdialog"] .confirm').click();
    await wait();
    expect(text('.unpaid')).toBe('A run you give up brings no coins.');
    expect(text('pv-hatchery-end')).toContain('do not count for your reputation');
    expect(text('pv-hatchery-end')).not.toContain('+');
    expect(hatchery.daily()).toMatchObject({ state: 'done', points: 100 });
  });

  it('says nothing of coins after a free run', async () => {
    save(inRun(FAMILY, [], { week: 13, phase: 'closing', points: 950, money: 0 }));
    const { press, text, live, one } = await mountPage();
    await press('[data-resume]');
    await press('[data-week]');
    expect(text('pv-hatchery-end')).not.toMatch(/coin|daily/i);
    expect(live()).not.toMatch(/coin/i);
    expect(one('.which')).toBeNull();
  });

  it('asks before a free run takes the place of the scored one', async () => {
    saveDaily(DAY, daily({ week: 3 }));
    const { press, text, hatchery } = await mountPage();
    await press('[data-new]');
    expect(text('[role=dialog]')).toContain('Your Daily Hatchery ends then and earns no coins.');
    expect(hatchery.daily().state).toBe('running');
    await press('[data-replace]');
    expect(hatchery.run()!.day).toBeUndefined();
    expect(hatchery.daily().state).toBe('done');
  });

  it('asks before it takes the place of an open free run', async () => {
    save(inRun(FAMILY, [], { week: 5 }));
    const { press, text, hatchery } = await mountPage();
    await press(START);
    expect(text('[role=dialog]')).toContain('Your open run in week 5 ends then.');
    expect(hatchery.daily().state).toBe('open');
    await press('[data-replace]');
    expect(hatchery.run()!.day).toBe(DAY);
  });

  it('says of an older one that it can still be paid', async () => {
    saveDaily('2027-01-14', daily({ week: 3 }));
    const { text, press } = await mountPage();
    expect(text('.overdue')).toContain('from an earlier day. Finish it for its coins.');
    expect(text(START)).toBe('Start the Daily Hatchery');
    await press(START);
    // Not the one that was just asked for.
    expect(text('[role=dialog]')).toContain('from an earlier day ends then and earns no coins.');
    expect(text('[role=dialog] .btn-primary')).toBe('Resume');
  });

  it.each([
    [
      'is reached',
      150,
      daily({ week: 3 }),
      /coin limit for today\. Finish it on another day to get/,
    ],
    ['has one coin left', 149, daily({ week: 3 }), /day\. Finish it for its coins\.$/],
    ['has room, but nobody got anything', 0, closing(0, []), /No coins this time: you need at/],
  ])('promises coins of an older one only if they can come: the limit %s', async (...row) => {
    const [, today, run, words] = row;
    paid(today);
    saveDaily('2027-01-14', run);
    const { text } = await mountPage();
    expect(text('.overdue')).toMatch(words);
    expect(/Finish it for its coins/.test(text('.overdue'))).toBe(today === 149);
  });

  it('still promises them on the closing day while something is ready', async () => {
    const orders = [order('pikachu')];
    const over = { week: 7, phase: 'closing', orders, stable: [...FAMILY, SON] } as const;
    saveDaily('2027-01-14', daily(over));
    const { text } = await mountPage();
    expect(text('.overdue')).toContain('Finish it for its coins.');
  });

  it('says on its card when the data need the internet', async () => {
    stubs.breeding.mockRejectedValue(new Error('offline'));
    const { press, text, one, focus, hatchery } = await mountPage();
    await press(START);
    expect(text(`${CARD} .lost`)).toBe('The Hatchery needs the internet once.');
    expect(one('.note')).toBeNull();
    expect(focus()).toBe(one(START));
    expect(hatchery.daily().state).toBe('open');
  });

  it('becomes the card of the next day when the page stays open', async () => {
    saveDaily(DAY, daily({ week: 3 }));
    vi.useRealTimers();
    vi.useFakeTimers({
      toFake: ['Date', 'setInterval', 'clearInterval'],
      now: new Date(`${DAY}T23:59:50Z`),
    });
    const { hatchery, settle, text, one } = await mountPage();
    vi.advanceTimersByTime(15_000);
    await settle();
    expect(hatchery.today()).toBe('2027-01-16');
    expect(text(START)).toBe('Start the Daily Hatchery');
    expect(one('[data-resume]')).not.toBeNull();
    expect(one('.overdue')).not.toBeNull();
  });

  describe('explains the pace of six weeks', () => {
    const SLOW = 'The first order is often ready only in week 4. Eggs take their time.';
    const FEW = 'Clients only come while their wish can surely still come true in time.';
    const wish = order('eevee', ['wish'], { due: 6 });

    const NOW =
      'Put a pair that fits into the nest now, or ask for a tip. An egg takes at least a week.';
    const EGG = { ...animal('eevee', 'm', [], { id: 60, gen: 1 }), from: [133, 133], left: 3 };
    const eggs = [{ ...EGG, sure: false }] as unknown as HatcheryState['eggs'];

    it.each([
      ['an egg is there', { eggs }],
      ['a pair is in the nest', { places: [1, 2, null] as const }],
    ])('says that the first order takes its time while %s', async (_, over) => {
      saveDaily(DAY, daily({ week: 2, orders: [wish], ...over }));
      const { press, text } = await mountPage();
      await press(START);
      await press('#tab-orders');
      expect(text('pv-hatchery-orders .rule')).toContain(SLOW);
      expect(text('pv-hatchery-orders .rule')).not.toContain(NOW);
    });

    it.each([1, 2])('says what to do after week %i without an egg, not to wait', async (week) => {
      saveDaily(DAY, daily({ week, orders: [wish] }));
      const { press, text, one, wait } = await mountPage();
      await press(START);
      await press('[data-week]');
      one('[role="alertdialog"] .confirm').click();
      await wait();
      expect(text('[data-line="none"]')).toContain('No new egg');
      expect(text('[data-line="nest"]')).toBe(NOW);
      expect(one('[data-line="patience"]')).toBeNull();
      await press('[role="dialog"] [data-autofocus]');
      await press('#tab-orders');
      expect(text('pv-hatchery-orders .rule')).toContain(NOW);
      expect(text('pv-hatchery-orders .rule')).not.toContain(SLOW);
    });

    it('asks for patience in the report of a week that has brought an egg', async () => {
      const places = [3, 4, null] as const;
      const stable = [...FAMILY, animal('pikachu', 'm', [], { id: 4 })];
      saveDaily(DAY, daily({ week: 1, stable, places }));
      const { press, text, one } = await mountPage();
      await press(START);
      await press('[data-week]');
      expect(text('pv-hatchery-week-report')).toContain('A new egg');
      expect(text('[data-line="patience"]')).toBe(SLOW);
      expect(one('[data-line="nest"]')).toBeNull();
    });

    it.each([
      ['in week 4', { week: 4 }],
      ['after a delivery', { week: 3, delivered: ONE }],
      ['in a free run', { week: 2, weeks: 12 as const }],
    ])('but not %s', async (_, over) => {
      save(daily({ orders: [wish], ...over }));
      const { press, text } = await mountPage();
      await press('[data-resume]');
      await press('#tab-orders');
      expect(text('pv-hatchery-orders .rule')).not.toContain(SLOW);
      expect(text('pv-hatchery-orders .rule')).not.toContain(NOW);
    });

    it('says why the place of a client stays empty, in the report and with the orders', async () => {
      // Nobody can have a child here any more.
      saveDaily(DAY, daily({ week: 4, stable: [FAMILY[1]] }));
      const { press, text, one, wait } = await mountPage();
      await press(START);
      await press('[data-week]');
      one('[role="alertdialog"] .confirm').click();
      await wait();
      expect(text('[data-line="nobody"]')).toBe(`No new client this week. ${FEW}`);
      await press('[role="dialog"] [data-autofocus]');
      await press('#tab-orders');
      expect(text('.room')).toBe(`There is room for one more client. ${FEW}`);
    });

    it('says nothing of the kind on the closing day', async () => {
      saveDaily(DAY, closing(300));
      const { press, one } = await mountPage();
      await press(START);
      expect(one('.room')).toBeNull();
    });
  });

  it('speaks German', async () => {
    const i18n = TestBed.inject(I18nService);
    await i18n.set('de');
    try {
      const { text } = await mountPage();
      expect(text(CARD)).toMatch(/^Tages-Brutstätte Serie 0 Neu in 2 Std\. 30 Min\./);
      expect(text(CARD)).toContain('Heute noch bis zu 80 Münzen');
      expect(text(START)).toBe('Tages-Brutstätte starten');
    } finally {
      await i18n.set('en');
    }
  });
});
