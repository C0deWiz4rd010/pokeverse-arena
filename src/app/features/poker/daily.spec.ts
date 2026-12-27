/** The daily card, the question before the scored run is lost, and the coins on the result. */
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nService } from '../../core/i18n/i18n.service';
import { appStore } from '../../core/storage/envelope-store';
import { dailySeed } from '../../game/modes/poker/daily';
import { dailyDeck } from '../../game/modes/poker/decks';
import { EMPTY_META, POKER_META_KEY } from '../../game/modes/poker/meta';
import { ROUNDS } from '../../game/modes/poker/targets';
import { MODES_COINS_KEY } from '../../game/modes/rewards';
import { dealt, loaders, lost, mountPage, nearly, save, saveDaily } from './page.testing';

const DAY = '2027-01-15';
const DECK = dailyDeck(DAY);
/** The next hand of one card loses the round after these. */
const losing = (won: number) => dealt({ deckId: DECK, hands: 1, round: won + 1 }, dailySeed(DAY));

describe('the daily card of Dex Poker', () => {
  let stubs: ReturnType<typeof loaders>;
  beforeEach(() => {
    localStorage.clear();
    stubs = loaders();
    TestBed.configureTestingModule({ providers: stubs.providers });
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${DAY}T21:30:00Z`) });
  });
  afterEach(() => {
    vi.useRealTimers();
    document.querySelectorAll('pv-poker').forEach((one) => one.remove());
  });

  const CARD = 'pv-poker-daily';
  const START = `${CARD} .btn-primary`;
  /** Play one card, which ends the run, and wait for the result. */
  const end = async ({ press, act }: Awaited<ReturnType<typeof mountPage>>) => {
    await press('[data-card="1"]');
    await act('.play');
  };

  it('names deck, boss, coins, streak and the time that is left, and starts the run', async () => {
    const { text, press, poker, el, focus, live } = await mountPage();
    expect(text(CARD)).toMatch(/^Daily Dex Poker Deck \w+ Streak 0 New in 2 h 30 min Final boss: /);
    expect(text(CARD)).toContain('30 coins from 5 rounds, 60 from 10, 100 for all 15.');
    expect(text(CARD)).toContain('Up to 100 coins today');
    await press(START);
    expect(el.querySelector('pv-poker-table')).not.toBeNull();
    expect(poker.run()!.day).toBe(DAY);
    expect(focus().tagName).toBe('H2');
    expect(live()).toMatch(/^Round 1 of 15\. Target 700\./);
  });

  it.each([
    [130, 'Up to 20 coins today'],
    [149, 'Up to 1 coin today'],
    [150, 'Daily coin limit reached.'],
  ])('says how many coins are left with %i paid', async (today, words) => {
    appStore.write(MODES_COINS_KEY, { total: today, day: DAY, today, milestones: {} });
    expect((await mountPage()).text(`${CARD} .most`)).toBe(words);
  });

  it.each([
    [0, false],
    [50, false],
    [51, true],
    [149, true],
    [150, false],
  ])('says why it can bring fewer coins than it names (%i paid)', async (today, isSaid) => {
    appStore.write(MODES_COINS_KEY, { total: today, day: DAY, today, milestones: {} });
    const { text } = await mountPage();
    expect(text(CARD).includes('All modes together pay 150 coins a day.')).toBe(isSaid);
  });

  it('says in sight and for the ears that the coins could not be saved', async () => {
    saveDaily(DAY, nearly({ deckId: DECK, round: ROUNDS }));
    const page = await mountPage();
    await page.press(START);
    const write = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
      if (key === `pv:${MODES_COINS_KEY}`) throw new Error('quota');
      write(key, value);
    });
    await end(page);
    spy.mockRestore();
    const why = "Your browser can't save right now. You get your coins once it works again.";
    expect(page.text('pv-payout-line')).toBe(why);
    expect(page.live()).toContain(`You beat all 15 rounds! ${why}`);
  });

  it('continues the open run by itself, without a second card for it', async () => {
    saveDaily(DAY, dealt({ deckId: DECK, round: 7 }));
    const { el, text, press } = await mountPage();
    expect(el.querySelector('.open')).toBeNull();
    expect(text(CARD)).toMatch(/Streak 1 .+ Round 7 of 15 Resume$/);
    await press(START);
    expect(el.querySelector('pv-poker-table')).not.toBeNull();
  });

  it('shows the coins and what is new at the end, tells both, and then only how it went', async () => {
    appStore.write(MODES_COINS_KEY, { total: 130, day: DAY, today: 130, milestones: {} });
    saveDaily(DAY, nearly({ deckId: DECK, round: ROUNDS }));
    const page = await mountPage();
    const { el, press, wait, text, live, one } = page;
    await press(START);
    await end(page);
    expect(text('pv-payout-line')).toBe('+20 coins Daily coin limit reached.');
    expect(text('pv-poker-result .deck')).toMatch(/^Daily Dex Poker · Deck /);
    expect(live()).toMatch(
      /You beat all 15 rounds! \+20 coins\. Daily coin limit reached\. Now open for you: .+\.$/,
    );
    await press('.actions button');
    await wait();
    expect(text(CARD)).toMatch(/15 of 15 rounds won Show the result$/);
    expect(one(START)).toBeNull();
    expect(el.querySelector('.over')).toBeNull();
    await press(`${CARD} .btn`);
    expect(el.querySelector('pv-poker-result')).not.toBeNull();
  });

  it.each([
    [2, 'No coins this time: you need 5 rounds for them.'],
    [5, ''],
  ])('says why there are no coins (%i rounds)', async (won, why) => {
    saveDaily(DAY, losing(won));
    const page = await mountPage();
    await page.press(START);
    await end(page);
    expect(page.text('pv-poker-result').includes('No coins this time')).toBe(!!why);
    expect(page.live()).toContain(why || '+30 coins.');
  });

  it('says after giving up that this brings no coins', async () => {
    saveDaily(DAY, dealt({ deckId: DECK, round: 9 }));
    const page = await mountPage();
    await page.press(START);
    await page.poker.dispatch({ t: 'quit' });
    await page.settle();
    expect(page.text('pv-poker-result')).toContain('A run you give up brings no coins.');
    expect(page.text(`pv-poker-result`)).not.toContain('+30');
  });

  it('says nothing of coins after a free run', async () => {
    save(dealt({ hands: 1 }));
    const page = await mountPage();
    await page.press('.open .btn');
    await end(page);
    expect(page.text('pv-poker-result')).not.toMatch(/coin/i);
    expect(page.live()).not.toMatch(/coin/i);
  });

  /** What the button puts on the clipboard. */
  const shared = async (page: Awaited<ReturnType<typeof mountPage>>) => {
    const writeText = vi.fn((_text: string) => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    await page.press('.share');
    return writeText.mock.calls[0]![0];
  };

  it('shares the result as squares, without a word of the cards or the player', async () => {
    saveDaily(DAY, losing(6));
    const page = await mountPage();
    await page.press(START);
    await end(page);
    expect((await shared(page)).split('\n')).toEqual([
      `PokéVerse Dex Poker · ${DAY}`,
      'Round 7 of 15',
      '🟩🟩🟩🟩🟩',
      '🟩🟥⬜⬜⬜',
      '⬜⬜⬜⬜⬜',
      'Same deck for every trainer — PokéVerse Arena',
    ]);
  });

  it('shares it in German, with the streak of today', async () => {
    const yesterday = '2027-01-14';
    saveDaily(yesterday, lost({ deckId: dailyDeck(yesterday), round: 2 }, dailySeed(yesterday)));
    saveDaily(DAY, losing(0));
    const i18n = TestBed.inject(I18nService);
    await i18n.set('de');
    try {
      const page = await mountPage();
      await page.press(START);
      await end(page);
      const text = await shared(page);
      expect(text).toContain('Runde 1 von 15\n🟥⬜⬜⬜⬜\n');
      expect(text).toContain('\n🔥 2-Tage-Serie\nDasselbe Deck für alle – PokéVerse Arena');
      expect(text).not.toContain(DAY);
    } finally {
      await i18n.set('en');
    }
  });

  it('has nothing to share after a free run', async () => {
    save(lost());
    const page = await mountPage();
    await page.press('.over .btn');
    expect(page.el.querySelector('pv-poker-result')).not.toBeNull();
    expect(page.one('.share')).toBeNull();
  });

  it('stays the same for everybody: stake 1, whatever is open or was chosen', async () => {
    const eight = { meadow: 8, tide: 8, ember: 8, grove: 8, sky: 8, dusk: 8 };
    appStore.write(POKER_META_KEY, { ...EMPTY_META, rounds: 400, stake: eight, pick: eight });
    const page = await mountPage();
    await page.press(START);
    expect(page.one('[role=dialog]')).toBeNull();
    expect(page.poker.state()).toMatchObject({ deckId: DECK, stake: 1 });
  });

  it('offers the deck of the day again only to those who have opened it', async () => {
    // A day whose deck a beginner does not have.
    let day = DAY;
    while (['meadow', 'tide'].includes(dailyDeck(day)))
      day = new Date(Date.parse(day) + 86_400_000).toISOString().slice(0, 10);
    vi.setSystemTime(new Date(`${day}T12:00:00Z`));
    saveDaily(day, lost({ deckId: dailyDeck(day), round: 3 }, dailySeed(day)));
    const first = await mountPage();
    await first.press(`${CARD} .btn`);
    expect(first.one('.again')).toBeNull();
    expect(first.text('.actions .btn-primary')).toBe('Another deck');
    first.el.remove();
    first.fixture.destroy();
    appStore.write(POKER_META_KEY, { ...EMPTY_META, rounds: 400, settled: dailySeed(day) });
    const later = await mountPage();
    await later.press(`${CARD} .btn`);
    await later.press('.again');
    expect(later.poker.run()!.day).toBeUndefined();
    expect(later.poker.state()).toMatchObject({ deckId: dailyDeck(day), cleared: 0 });
  });

  it('asks before a free run takes the place of the scored one', async () => {
    saveDaily(DAY, dealt({ deckId: DECK, round: 7 }));
    const { press, say, text, poker } = await mountPage();
    await press('[data-deck="tide"]');
    expect(text('[role=dialog]')).toContain('Your Daily Dex Poker ends here and earns no coins.');
    await say('New run');
    expect(poker.state()).toMatchObject({ deckId: 'tide', round: 1 });
    expect(poker.daily()).toMatchObject({ state: 'done', rounds: 6 });
  });

  it('asks before it takes the place of an open free run', async () => {
    save(dealt({ round: 5 }));
    const { press, say, text, poker } = await mountPage();
    await press(START);
    expect(text('[role=dialog]')).toContain('The open one ends here. Rounds won still count.');
    expect(poker.daily().state).toBe('open');
    await say('New run');
    expect(poker.run()!.day).toBe(DAY);
  });

  it('says of an older one that it can still be paid', async () => {
    saveDaily('2027-01-14', dealt({ deckId: DECK, round: 7 }));
    const { text, press, one } = await mountPage();
    expect(text('.open')).toContain('from an earlier day. Finish it for its coins.');
    expect(text(CARD)).toContain('Start the Daily Dex Poker');
    await press(START);
    // Not the one that was just asked for.
    expect(text('[role=dialog]')).toContain(
      'Your Daily Dex Poker from an earlier day ends here and earns no coins.',
    );
    expect(one('[role=dialog] .btn-primary').textContent).toContain('Resume');
  });

  it.each([
    [149, 'Finish it for its coins.'],
    [150, 'You have reached the coin limit for today. Finish it on another day to get its coins.'],
  ])('with %i coins paid today it says of an older one: %s', async (today, words) => {
    appStore.write(MODES_COINS_KEY, { total: today, day: DAY, today, milestones: {} });
    saveDaily('2027-01-14', dealt({ deckId: DECK, round: 7 }));
    const { text } = await mountPage();
    expect(text('.overdue')).toBe(`Your Daily Dex Poker from an earlier day. ${words}`);
  });

  it('says on the card when the cards need the internet', async () => {
    stubs.traits.mockRejectedValue(new Error('offline'));
    const { press, text, el, poker, focus, one } = await mountPage();
    await press(START);
    expect(text(`${CARD} .lost`)).toBe('The cards need the internet once.');
    expect(el.querySelector('.which .lost')).toBeNull();
    expect(focus()).toBe(one(START));
    expect(poker.daily().state).toBe('open');
  });

  it('ignores the second half of a double tap on "Another deck"', async () => {
    save(lost({ round: 3 }));
    const { press, wait, poker, el } = await mountPage();
    const { seed } = poker.run()!;
    await press('.open .btn');
    await press('.actions button');
    expect(el.querySelector('.which')).not.toBeNull();
    await press('[data-deck="tide"]');
    await press(START);
    expect(poker.run()!.seed).toBe(seed);
    await wait();
    await press('[data-deck="tide"]');
    expect(poker.run()!.seed).not.toBe(seed);
  });

  it('becomes the card of the next day when the page stays open', async () => {
    vi.useRealTimers();
    vi.useFakeTimers({
      toFake: ['Date', 'setInterval', 'clearInterval'],
      now: new Date(`${DAY}T23:59:50Z`),
    });
    saveDaily(DAY, dealt({ deckId: DECK, round: 7 }));
    const { poker, settle, el } = await mountPage();
    vi.advanceTimersByTime(15_000);
    await settle();
    expect(poker.today()).toBe('2027-01-16');
    expect(poker.daily()).toMatchObject({ state: 'open', deckId: dailyDeck('2027-01-16') });
    expect(el.querySelector('.open')).not.toBeNull();
  });

  it('speaks German', async () => {
    const i18n = TestBed.inject(I18nService);
    await i18n.set('de');
    try {
      const { text } = await mountPage();
      expect(text(CARD)).toMatch(/^Tages-Poker Deck \S+ Serie 0 Neu in 2 Std\. 30 Min\./);
      expect(text(CARD)).toContain('Heute noch bis zu 100 Münzen');
      expect(text(CARD)).toMatch(/Tages-Poker starten$/);
    } finally {
      await i18n.set('en');
    }
  });
});
