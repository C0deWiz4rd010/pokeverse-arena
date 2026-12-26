import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nService } from '../../core/i18n/i18n.service';
import { ConfirmService } from '../../core/ui/confirm/confirm.service';
import { ShortcutsService } from '../../core/ui/keyboard';
import { dailyKey } from '../../game/daily/daily';
import { bossesFor } from '../../game/modes/poker/bosses';
import { TRAITS } from '../../game/modes/poker/cards.testing';
import { POKER_NAMES } from '../../game/modes/poker/names';
import { targetOf } from '../../game/modes/poker/targets';
import type { BossId, CharmId, PokerState } from '../../game/modes/poker/types';
import { HINTS } from './hints';
import {
  SEED,
  bestOf,
  dealt,
  hear,
  inShop,
  loaders,
  mountPage,
  nearly,
  save,
  savedMeta,
  seedWith,
} from './page.testing';

/** Heard and read until it was done once, see hints.spec.ts. */
const STAR = HINTS.star;
const FIVE: CharmId[] = ['quick-claw', 'scope-lens', 'lucky-egg', 'amulet-coin', 'prism-scale'];

describe('PokerComponent', () => {
  let stubs: ReturnType<typeof loaders>;
  beforeEach(() => {
    localStorage.clear();
    stubs = loaders();
    TestBed.configureTestingModule({ providers: stubs.providers });
  });
  afterEach(() => {
    document.querySelectorAll('pv-poker, [id^="root"]').forEach((one) => one.remove());
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  /** The page with this run continued. */
  const resumed = async (state: PokerState, seed?: string, day?: string) => {
    save(state, seed, day);
    const page = await mountPage();
    await page.press('.open .btn');
    return page;
  };

  /* ------------------------------------------------------------- the start page */

  it('offers two decks at first, says what the others need, and deals the chosen one', async () => {
    const { el, press, live, focus, poker, text } = await mountPage();
    expect(el.querySelectorAll('h1')).toHaveLength(1);
    expect(el.querySelectorAll('[data-deck]')).toHaveLength(6);
    expect(el.querySelectorAll('[data-deck][aria-disabled]')).toHaveLength(4);
    await press('[data-deck="ember"]');
    expect(poker.run()).toBeNull();
    expect(text('[data-deck="ember"]')).toContain('Win 10 more rounds to open this.');
    expect(live()).toBe('Ember: Win 10 more rounds to open this.');
    await press('[data-deck="tide"]');
    expect(poker.state()!.deckId).toBe('tide');
    expect(focus().tagName).toBe('H2');
    expect(live()).toBe(`Round 1 of 15. Target 700. ${STAR}`);
  });

  it('explains the rules with an example that the rules have counted', async () => {
    const { text } = await mountPage();
    expect(text('figcaption')).toBe(
      '93 chips × 2.1 combo = 195. 3 cards Blue +60%, 3 cards Water +50%',
    );
    expect(text('.how')).toContain('Your two best groups count together.');
    expect(text('.how')).toContain('Every swap you save brings 1 Mark for the shop.');
  });

  it.each([
    [undefined, 'The open one ends here. Rounds won still count.'],
    [dailyKey(), 'Your Daily Dex Poker ends here and earns no coins.'],
    ['2026-12-20', 'Your Daily Dex Poker from an earlier day ends here and earns no coins.'],
  ])('asks before an open run ends (day %s); going on is the main button', async (day, words) => {
    save(dealt({ round: 5 }), SEED, day);
    const { press, one, say, focus, poker, type, el } = await mountPage();
    const tile = one('[data-deck="tide"]');
    tile.focus();
    await press('[data-deck="tide"]');
    expect(one('[role=dialog]').textContent).toContain(words);
    expect(focus().textContent).toContain('Resume');
    await type('Escape');
    expect(document.querySelector('[role=dialog]')).toBeNull();
    expect(focus()).toBe(tile);
    expect(poker.run()!.seed).toBe(SEED);

    await press('[data-deck="tide"]');
    await press('[role=dialog] .btn-primary');
    expect(el.querySelector('pv-poker-table')).not.toBeNull();
    expect(poker.state()!.round).toBe(5);

    await type('i');
    await press('[role=dialog] header button');
    el.remove();
    const again = await mountPage();
    await again.press('[data-deck="tide"]');
    await say('New run');
    expect(again.poker.state()).toMatchObject({ deckId: 'tide', round: 1, pool: 4 });
    expect(savedMeta()).toMatchObject({ rounds: 4, runs: 0 });
  });

  it('says it when the cards cannot be had, and tries again', async () => {
    stubs.traits.mockRejectedValue(new Error('offline'));
    const start = await mountPage();
    await start.press('[data-deck="meadow"]');
    expect(start.text('.lost')).toBe('The cards need the internet once.');
    expect(start.focus().dataset['deck']).toBe('meadow');
    start.el.remove();

    const { text, press, focus, el } = await resumed(dealt());
    expect(text('.notice p')).toBe('The cards need the internet once.');
    expect(focus()).toBe(el.querySelector('.notice p'));
    stubs.traits.mockResolvedValue(TRAITS);
    await press('.notice .btn-primary');
    expect(el.querySelectorAll('[data-card]')).toHaveLength(8);
    expect(focus().tagName).toBe('H2');
  });

  it('plays on in English when the German names are missing', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
    await TestBed.inject(I18nService).set('de');
    const { el, text } = await resumed(dealt());
    expect(el.querySelectorAll('[data-card]')).toHaveLength(8);
    expect(text('.play')).toMatch(/^Spielen noch 4/);
    expect(el.querySelector('[data-card] .name')!.textContent).toMatch(/^[A-Z]/);
  });

  /* ------------------------------------------------------------- choosing */

  it('chooses cards, puts them back, and shows what they would bring', async () => {
    const { press, picked, text, live } = await resumed(dealt());
    expect(text('.preview')).toBe(`Still 700 points ${STAR}`);
    await press('[data-card="3"]');
    await press('[data-card="1"]');
    expect(picked()).toEqual([1, 3]);
    expect(text('.preview')).toMatch(/^\d+ chips × 1\.0 combo = \d+ \d+ points No combo yet/);
    await vi.waitFor(() => expect(live()).toMatch(/^\d+ chips × 1\.0 combo = \d+$/));
    await press('[data-card="3"]');
    expect(picked()).toEqual([1]);
  });

  it('refuses a sixth card where the player looks, and keeps the five', async () => {
    const { press, picked, text, live, one } = await resumed(dealt());
    for (const n of [1, 2, 3, 4, 5, 6]) await press(`[data-card="${n}"]`);
    expect(picked()).toEqual([1, 2, 3, 4, 5]);
    expect(text('.preview')).toBe('A hand has 5 cards at most.');
    expect(live()).toBe('A hand has 5 cards at most.');
    expect(one('.preview .refused')).not.toBeNull();
    await press('[data-card="5"]');
    expect(text('.preview')).toContain('chips');
  });

  it('chooses a group with one press and puts it back with the next', async () => {
    const { press, picked, one, el } = await resumed(dealt());
    const letter = one('[data-group="A"]');
    const members = [...el.querySelectorAll<HTMLElement>('[data-card]')]
      .filter((card) =>
        [...card.querySelectorAll('.tag')].some((tag) => tag.textContent!.trim() === 'A'),
      )
      .map((card) => Number(card.dataset['card']));
    expect(Number(letter.querySelector('.count')!.textContent)).toBe(members.length);
    await press('[data-group="A"]');
    expect(picked().every((n) => members.includes(n))).toBe(true);
    expect(picked()).toHaveLength(Math.min(5, members.length));
    expect(letter.getAttribute('aria-pressed')).toBe('true');
    await press('[data-group="A"]');
    expect(picked()).toEqual([]);
  });

  it('finds the best hand with the star', async () => {
    const state = dealt();
    const { press, picked } = await resumed(state);
    await press('[data-key="b"]');
    expect(picked()).toEqual(bestOf(state).map((i) => i + 1));
  });

  it('says why Play and Swap do nothing', async () => {
    const { press, text, poker } = await resumed(
      dealt({ round: 3, swaps: 1 }, seedWith('sticky', 3)),
      seedWith('sticky', 3),
    );
    await press('[data-key="p"]');
    expect(text('.preview')).toBe('First pick 1 to 5 cards, or tap the star.');
    await press('[data-key="t"]');
    expect(text('.preview')).toBe('First pick the cards you want to swap.');
    for (const n of [1, 2, 3, 4]) await press(`[data-card="${n}"]`);
    await press('[data-key="t"]');
    expect(text('.preview')).toBe('You can swap up to 3 cards at once.');
    expect(poker.state()!.rev).toBe(0);
  });

  /* ------------------------------------------------------------- playing */

  it('plays a hand once, tells what it brought and goes to the first new card', async () => {
    const { press, one, wait, picked, text, focus, poker, live } = await resumed(dealt());
    await press('[data-card="4"]');
    await press('[data-card="6"]');
    one('[data-key="p"]').click();
    one('[data-key="p"]').click();
    await wait();
    const { hands, score, last } = poker.state()!;
    expect(hands).toBe(3);
    expect(focus().dataset['card']).toBe('4');
    expect(picked()).toEqual([]);
    const words = `${last!.points} points. Still ${700 - score} to go, 3 hands left.`;
    expect(text('.preview')).toBe(words);
    expect(live()).toBe(words);
  });

  it('counts the points up behind the save, and stops for the next choice', async () => {
    const { press, one, poker, text } = await resumed(dealt());
    await press('[data-card="4"]');
    one('[data-key="p"]').click();
    await vi.waitFor(() => expect(document.querySelector('.burst')).not.toBeNull());
    expect(poker.state()!.score).toBeGreaterThan(0);
    await press('[data-card="1"]');
    expect(document.querySelector('.burst')).toBeNull();
    expect(text('.points')).toContain(`${poker.state()!.score} / 700`);
  });

  it('swaps cards and tells how many swaps are left', async () => {
    const { press, act, text, focus, poker } = await resumed(dealt());
    await press('[data-card="2"]');
    await press('[data-card="7"]');
    await act('[data-key="t"]');
    expect(poker.state()).toMatchObject({ swaps: 2, hands: 4 });
    expect(text('.preview')).toBe(
      '2 new cards. You can swap 2 more times. Every swap you save brings 1 Mark.',
    );
    expect(focus().dataset['card']).toBe('2');
    for (const left of [1, 0]) {
      await press('[data-card="1"]');
      await act('[data-key="t"]');
      expect(poker.state()!.swaps).toBe(left);
    }
    expect(text('.preview')).toBe('1 new card. That was your last swap.');
    await press('[data-card="1"]');
    await press('[data-key="t"]');
    expect(text('.preview')).toBe('You have no swaps left in this round.');
  });

  it('promises nothing for a saved swap in the last round, which pays nothing', async () => {
    const { press, act, text, type, one } = await resumed(dealt({ round: 15 }));
    await press('[data-card="2"]');
    await act('[data-key="t"]');
    expect(text('.preview')).toBe('1 new card. You can swap 2 more times.');
    await type('i');
    expect(one('[role=dialog]').textContent).not.toContain('Unused hands');
  });

  it('holds the hand that wins the round until it is counted, then opens the shop', async () => {
    const { press, one, el, poker, focus, live, wait, text } = await resumed(nearly());
    await press('[data-card="1"]');
    expect(text('.preview')).toContain('That wins the round!');
    one('[data-key="p"]').click();
    await vi.waitFor(() => expect(poker.state()!.phase).toBe('shop'));
    expect(el.querySelector('pv-poker-table')).not.toBeNull();
    // The second half of a double tap does not skip it.
    one('[data-key="p"]').click();
    expect(el.querySelector('pv-poker-table')).not.toBeNull();
    await wait();
    expect(el.querySelector('pv-poker-shop')).not.toBeNull();
    expect(focus().tagName).toBe('H2');
    expect(live()).toMatch(
      /^\d+ points\. Round won! You get \d+ Marks\. Buy the card that says "Fits your deck"\.$/,
    );
  });

  it('goes on at once when the count is skipped, and the press does nothing else', async () => {
    const { press, one, el, settle, poker } = await resumed(nearly());
    await press('[data-card="1"]');
    one('[data-key="p"]').click();
    await vi.waitFor(() => expect(poker.state()!.phase).toBe('shop'));
    await new Promise((resolve) => setTimeout(resolve, 350));
    one('[data-key="i"]').click();
    await settle();
    expect(el.querySelector('pv-poker-shop')).not.toBeNull();
    expect(document.querySelector('[role=dialog]')).toBeNull();
  });

  it('waits for nothing with reduced motion', async () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener() {},
      removeEventListener() {},
    }));
    const { press, el } = await resumed(nearly());
    await press('[data-card="1"]');
    await press('[data-key="p"]');
    expect(el.querySelector('pv-poker-shop')).not.toBeNull();
  });

  /* ------------------------------------------------------------- line 2 of the info row */

  const ROUND_OF: Partial<Record<BossId, number>> = { sticky: 3 };
  it.each([
    ['fog', "Colors don't count"],
    ['jumble', "Types don't count"],
    ['mirrors', 'Only color and type count'],
    ['ceiling', '1 m and taller: −25% chips'],
    ['nest', 'Evolved: −25% chips'],
    ['short', 'Only 3 hands'],
    ['echo', 'Same feature again: half'],
    ['tunnel', 'Best bonus full, others half'],
    ['sticky', 'At most 1 swap'],
    ['sleepy', 'Harmless without a charm'],
  ] as const)('says in the round of %s: %s', async (boss, words) => {
    const round = ROUND_OF[boss] ?? 6;
    const seed = seedWith(boss, round);
    const { text, live } = await resumed(dealt({ round }, seed), seed);
    expect(text('.about')).toBe(words);
    expect(live()).toContain(`${POKER_NAMES.boss[boss]}: ${words}.`);
  });

  it.each([
    ['the feature the Echo is about', 'echo', { prev: 'color', streak: 1 }, 'Last Color: now half'],
    ['the charm that sleeps', 'sleepy', { charms: FIVE }, 'Asleep: Quick Claw'],
  ] as const)('names %s', async (_, boss, over, words) => {
    const seed = seedWith(boss, 6);
    const { text } = await resumed(dealt({ round: 6, ...over }, seed), seed);
    expect(text('.about')).toBe(words);
  });

  it('else says what counts, what the Metronome waits for, or which boss comes', async () => {
    const bosses = bossesFor(SEED, 'meadow').map((id) => POKER_NAMES.boss[id]);
    for (const [over, words] of [
      [{ round: 2 }, 'Only color and type count'],
      [{ round: 2, charms: ['metronome'], prev: 'type', streak: 2 }, 'Last: Type'],
      [{ round: 4 }, 'New: shape and egg group count'],
      [{ round: 5 }, `Next boss: ${bosses[1]}`],
      [{ round: 13 }, `Final boss: ${bosses[4]}`],
    ] as [Partial<PokerState>, string][]) {
      const { text, el } = await resumed(dealt(over));
      expect(text('.about')).toBe(words);
      el.remove();
    }
  });

  it('announces before round 4 and in it that shape and egg group count from now on', async () => {
    const words = 'Shape and egg group count from round 4.';
    const { text, say, live, type, one, el } = await resumed(inShop({}, { round: 3 }));
    expect(text('pv-poker-shop header')).toContain(words);
    await say('Next round');
    expect(live()).toBe(`Round 4 of 15. Target 1,700. New: shape and egg group count. ${STAR}`);
    await type('i');
    expect(one('[role=dialog]').textContent).toContain(words);
    el.remove();
    const later = await resumed(inShop({}, { round: 4 }));
    expect(later.text('pv-poker-shop header')).not.toContain(words);
  });

  it('marks the cards a boss cuts, also when charms add more than it takes', async () => {
    const seed = seedWith('nest', 6);
    const state = dealt({ round: 6, charms: ['muscle-band', 'silk-scarf', 'macho-brace'] }, seed);
    const { el, type, one } = await resumed(state, seed);
    const evolved = state.hand.map((slot) => TRAITS[state.deck[slot]! - 1]!.evolvesFrom !== null);
    expect(new Set(evolved).size).toBe(2);
    const cards = [...el.querySelectorAll('[data-card]')];
    expect(cards.map((card) => card.querySelector('.cut') !== null)).toEqual(evolved);
    const labels = cards.map((card) => card.querySelector('.sr-only')!.textContent);
    expect(labels.map((label) => label.includes('evolved'))).toEqual(evolved);
    expect(cards.some((card) => card.querySelector('.cut') && card.querySelector('.up'))).toBe(
      true,
    );
    await type('i');
    const lines = [...one('[role=dialog]').querySelectorAll('ol li')];
    expect(lines.map((line) => line.textContent.includes('evolved'))).toEqual(evolved);
  });

  /* ------------------------------------------------------------- keys */

  it('plays a hand by keyboard alone', async () => {
    const { type, picked, wait, poker, focus } = await resumed(dealt());
    await type('2');
    await type('5');
    await type('2');
    expect(picked()).toEqual([5]);
    await type('Escape');
    expect(picked()).toEqual([]);
    await type('b');
    expect(picked().length).toBeGreaterThan(0);
    await type('Escape');
    await type('3');
    await type('p');
    await wait();
    expect(poker.state()!.hands).toBe(3);
    const at = Number(focus().dataset['card']);
    await type('ArrowRight');
    expect(Number(focus().dataset['card'])).toBe(at % 4 ? at + 1 : at);
    await type('t');
    expect(poker.state()!.swaps).toBe(3);
  });

  it('walks over the cards in rows of four and stops at the edges', async () => {
    const { type, focus } = await resumed(dealt());
    const at = async (key: string) => {
      await type(key);
      return focus().dataset['card'];
    };
    expect(await at('ArrowDown')).toBe('1');
    expect(await at('ArrowLeft')).toBe('1');
    expect(await at('ArrowUp')).toBe('1');
    expect(await at('ArrowDown')).toBe('5');
    expect(await at('ArrowDown')).toBe('5');
    for (let i = 0; i < 3; i++) await type('ArrowRight');
    expect(await at('ArrowRight')).toBe('8');
    expect(await at('ArrowUp')).toBe('4');
  });

  it('plays with Enter only while no button has the focus, and ignores held keys', async () => {
    const { type, focus, press, wait, poker, one } = await resumed(dealt());
    await type('1');
    await type('p', { repeat: true });
    await type('Enter', { repeat: true });
    expect(poker.state()!.rev).toBe(0);
    one('[data-card="2"]').focus();
    expect((await type('Enter')).defaultPrevented).toBe(false);
    expect((await type('Enter', { repeat: true })).defaultPrevented).toBe(true);
    expect(poker.state()!.rev).toBe(0);
    focus().blur();
    await type('Enter');
    await wait();
    expect(poker.state()!.rev).toBe(1);
    await press('[data-card="1"]');
  });

  it('leaves letters and digits alone when shortcuts are off, but not the arrows', async () => {
    const { type, picked, focus, one } = await resumed(dealt());
    TestBed.inject(ShortcutsService).setEnabled(false);
    await type('1');
    await type('b');
    expect(picked()).toEqual([]);
    expect(one('[data-card="1"]').hasAttribute('aria-keyshortcuts')).toBe(false);
    await type('ArrowRight');
    expect(focus().dataset['card']).toBe('1');
  });

  it('shows the details with I and gives the focus back to their button', async () => {
    const seed = seedWith('tunnel', 6);
    const { type, one, focus, press } = await resumed(
      dealt({ round: 6, charms: FIVE }, seed),
      seed,
    );
    await press('[data-card="1"]');
    await type('i');
    const words = one('[role=dialog]').textContent!;
    expect(words).toContain('Only your best bonus counts in full, the others count half.');
    expect(words).toContain('First hand of a round: +50% luck.');
    for (const id of bossesFor(seed, 'meadow')) expect(words).toContain(POKER_NAMES.boss[id]);
    expect(words).toContain('Your choice');
    expect(words).toContain('Unused hands and swaps bring 1 Mark each.');
    await type('Escape');
    expect(document.querySelector('[role=dialog]')).toBeNull();
    await vi.waitFor(() => expect(focus().dataset['key']).toBe('i'));
  });

  it('gives the focus back also when the deck was opened from the details', async () => {
    const { type, say, settle, focus } = await resumed(dealt());
    await type('i');
    await say('Look at your deck');
    expect(document.querySelector('pv-poker-pick-cards')).not.toBeNull();
    await type('Escape');
    await settle();
    expect(document.querySelector('[role=dialog]')).toBeNull();
    expect(focus().dataset['key']).toBe('i');
  });

  /* ------------------------------------------------------------- the shop */

  it('leaves out the Marks of the round after a reload', async () => {
    const { text, live } = await resumed(inShop({ money: 9 }));
    expect(text('pv-poker-shop h2')).toBe('Round won!');
    expect(live()).toBe(`Round won! You have 9 Marks. ${HINTS.buy}`);
  });

  it('buys a card, says so at that place and keeps the focus on the button', async () => {
    const { act, one, poker, focus, press, el } = await resumed(inShop({ money: 9 }));
    one('[data-item="card-0"]').focus();
    await act('[data-item="card-0"]');
    expect(poker.state()!.deck).toHaveLength(33);
    expect(el.querySelector('.cards pv-poker-said')!.textContent).toContain('is in your deck now.');
    expect(focus()).toBe(one('[data-item="card-0"]'));
    await press('[data-item="card-0"]');
    expect(el.querySelector('.cards pv-poker-said')!.textContent).toContain(
      'This card is in your deck already.',
    );
    expect(poker.state()!.deck).toHaveLength(33);
  });

  it.each([
    ['card-1', { money: 0 }, /That costs \d Marks, and you have 0\./],
    ['charm-0', { money: 0 }, /That costs \d Marks, and you have 0\./],
    ['evolve', { money: 1 }, /That costs 3 Marks, and you have 1\./],
    ['release', { money: 1 }, /That costs 2 Marks, and you have 1\./],
    ['reroll', { money: 1 }, /That costs 2 Marks, and you have 1\./],
  ] as const)('says at %s why it is not to be had', async (item, over, words) => {
    const { press, one, live, poker, text } = await resumed(inShop(over));
    expect(one(`[data-item="${item}"]`).getAttribute('aria-disabled')).toBe('true');
    await press(`[data-item="${item}"]`);
    expect(live()).toMatch(words);
    expect(text('pv-poker-said p')).toMatch(words);
    expect(poker.state()!.rev).toBe(1);
  });

  it('brings the answer of every press into sight, also the same one again', async () => {
    // jsdom has neither a layout nor this function.
    const seen: string[] = [];
    const proto = Element.prototype as { scrollIntoView?: unknown };
    proto.scrollIntoView = function (this: Element, how: unknown) {
      seen.push(`${this.textContent.trim()} ${JSON.stringify(how)}`);
    };
    try {
      const { press } = await resumed(inShop({ money: 1 }));
      const words = 'That costs 2 Marks, and you have 1. {"block":"nearest"}';
      await press('[data-item="release"]');
      expect(seen).toEqual([words]);
      await press('[data-item="release"]');
      expect(seen).toEqual([words, words]);
    } finally {
      delete proto.scrollIntoView;
    }
  });

  it('keeps a space between the sign of a message and its words', async () => {
    const { press, one } = await resumed(inShop({ money: 1 }));
    await press('[data-item="release"]');
    expect(one('.deck pv-poker-said p').textContent).toMatch(/^\s+That costs/);
  });

  it('evolves one card, after it has shown what changes', async () => {
    const { press, act, one, poker, text } = await resumed(inShop({ money: 9 }));
    await press('[data-item="evolve"]');
    await press('.done');
    expect(text('.choice .refused')).toBe('First pick a card.');
    await press('[data-slot]');
    const slot = Number(one('[data-slot]').dataset['slot']);
    const branch = one('[data-branch]');
    expect(branch.textContent).toMatch(/\d+ → \d+ chips/);
    const to = Number(branch.dataset['branch']);
    await press('[data-branch]');
    await act('.done');
    expect(poker.state()!.deck[slot]).toBe(to);
    expect(text('.deck pv-poker-said')).toMatch(/.+ is now .+!/);
    await press('[data-item="evolve"]');
    expect(text('.deck pv-poker-said')).toBe('You can evolve only one card per shop.');
  });

  it('releases up to two cards; the size of the deck stands beside it', async () => {
    const { press, act, el, poker, text } = await resumed(inShop({ money: 9 }));
    expect(text('.deck')).toContain('Deck: 32 cards A smaller deck finds its combos more often.');
    await press('[data-item="release"]');
    const cards = [...document.querySelectorAll<HTMLElement>('[data-slot]')];
    for (const card of cards.slice(0, 3)) card.click();
    await press('[role=dialog] [role=radio]:nth-child(3)');
    expect(text('.choice .refused')).toBe('You can release only 2 cards per shop.');
    await act('.done');
    expect(poker.state()!.deck).toHaveLength(30);
    expect(el.querySelector('.deck')!.textContent).toContain('Your deck has 30 cards now.');
  });

  it('asks which of five charms makes room, and what is left to pay', async () => {
    const own = inShop({ charms: FIVE, money: 30 });
    const offer = own.shop!.charms.map((id) => (id && FIVE.includes(id) ? 'metronome' : id));
    const state = { ...own, shop: { ...own.shop!, charms: offer } };
    const { press, act, one, poker, text } = await resumed(state);
    await press('[data-item="charm-0"]');
    expect(poker.state()!.rev).toBe(1);
    expect(one('[role=dialog]').textContent).toContain('You pay');
    await act('[role=dialog] li:nth-child(2) button');
    const { charms } = poker.state()!;
    expect(charms).toHaveLength(5);
    expect(charms).not.toContain('scope-lens');
    expect(text('.charms pv-poker-said')).toContain('is yours now.');
  });

  it('sells a charm and goes to the ones that are left', async () => {
    const { act, poker, focus, text } = await resumed(inShop({ charms: FIVE, money: 0 }));
    await act('.own li button');
    expect(poker.state()).toMatchObject({ money: 3, charms: FIVE.slice(1) });
    expect(text('.own pv-poker-said')).toBe('Sold: Quick Claw');
    expect(focus().id).toBe('poker-own');
  });

  it('sells only one charm with a slow double tap', async () => {
    const { press, one, poker, wait } = await resumed(inShop({ charms: FIVE, money: 0 }));
    await press('.own li button');
    await new Promise((resolve) => setTimeout(resolve, 450));
    one('.own li button').click();
    await wait();
    expect(poker.state()!.charms).toEqual(FIVE.slice(1));
  });

  it('shows new offers for Marks, then goes to the next round', async () => {
    const { act, say, poker, focus, live, text } = await resumed(inShop({ money: 9 }));
    await act('[data-item="reroll"]');
    expect(poker.state()).toMatchObject({ money: 7, shop: { roll: 1 } });
    expect(text('.bar pv-poker-said')).toBe('New cards and charms are here.');
    await say('Next round');
    expect(poker.state()).toMatchObject({ round: 2, phase: 'play' });
    expect(focus().tagName).toBe('H2');
    expect(live()).toBe(`Round 2 of 15. Target 900. ${STAR}`);
  });

  /* ------------------------------------------------------------- the end */

  it('gives up only after a question, and the rounds still count', async () => {
    const confirm = TestBed.inject(ConfirmService);
    const { press, one, poker, settle, focus, text } = await resumed(dealt({ round: 4 }));
    await press('[data-key="i"]');
    for (const yes of [false, true]) {
      one('[role=dialog] .danger').click();
      await settle();
      expect(confirm.current()).toMatchObject({ title: 'Give up this run?', danger: true });
      confirm.answer(yes);
      await settle();
      expect(poker.state()!.phase).toBe(yes ? 'end' : 'play');
    }
    expect(text('pv-poker-result h2')).toBe('You gave up. You made it through 3 rounds.');
    expect(focus().tagName).toBe('H2');
    expect(savedMeta()).toMatchObject({ rounds: 3 });
  });

  it('shows a lost run with its boss, what was missing and what is open now', async () => {
    const seed = seedWith('tunnel', 12);
    const { press, act, text, poker, el, say } = await resumed(
      dealt({ round: 12, hands: 1, bestHand: 900 }, seed),
      seed,
    );
    await press('[data-card="1"]');
    await act('[data-key="p"]');
    const { points } = poker.state()!.last!;
    const page = text('pv-poker-result');
    expect(page).toContain('Round lost. You made it through 11 rounds.');
    expect(page).toContain('Tunnel Vision: Only your best bonus counts in full');
    const missing = (targetOf(12, 1) - points).toLocaleString('en');
    expect(page).toContain(`${missing} points were missing.`);
    expect(page).toContain('Deck Ember');
    expect(el.querySelectorAll('.rounds .done')).toHaveLength(11);
    await say('Again with Meadow');
    expect(poker.state()).toMatchObject({ round: 1, pool: 11, deckId: 'meadow' });
  });

  it('comforts who loses the first round, and cheers who wins the last', async () => {
    const first = await resumed(dealt({ hands: 1 }));
    await first.press('[data-card="1"]');
    await first.act('[data-key="p"]');
    expect(first.text('pv-poker-result h2')).toBe('So close! Just try again.');
    first.el.remove();
    const last = await resumed(nearly({ round: 15 }), 'poker:free:other');
    await last.press('[data-card="1"]');
    await last.act('[data-key="p"]');
    expect(last.text('pv-poker-result h2')).toBe('You beat all 15 rounds!');
    expect(savedMeta()).toMatchObject({ wins: 1, runs: 2, rounds: 15 });
  });

  it.each([false, true])(
    'keeps a result that has just come, whatever is tapped at once (reduced motion: %s)',
    async (matches) => {
      vi.stubGlobal('matchMedia', () => ({
        matches,
        addEventListener() {},
        removeEventListener() {},
      }));
      const { press, one, el, poker, wait } = await resumed(dealt({ hands: 1 }));
      await press('[data-card="1"]');
      one('[data-key="p"]').click();
      await vi.waitFor(() => expect(el.querySelector('pv-poker-result')).not.toBeNull(), 3000);
      const { seed } = poker.run()!;
      const link = one('.actions a');
      const tap = new MouseEvent('click', { bubbles: true, cancelable: true });
      for (const n of [0, 1]) {
        await press('.again');
        await press('.actions button');
        if (!n) link.dispatchEvent(tap);
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
      expect(tap.defaultPrevented).toBe(true);
      expect(el.querySelector('pv-poker-result')).not.toBeNull();
      expect(poker.run()!.seed).toBe(seed);
      await wait();
      await press('.again');
      expect(poker.run()!.seed).not.toBe(seed);
    },
  );

  it('does not skip or sell anything in a shop that has just come', async () => {
    const { press, one, el, poker, wait } = await resumed(nearly({ charms: FIVE }));
    await press('[data-card="1"]');
    one('[data-key="p"]').click();
    await vi.waitFor(() => expect(el.querySelector('pv-poker-shop')).not.toBeNull(), 3000);
    const { rev } = poker.state()!;
    await new Promise((resolve) => setTimeout(resolve, 400));
    for (const at of ['.go', '[data-item="reroll"]', '.own li button', '.look']) await press(at);
    expect(poker.state()!.rev).toBe(rev);
    expect(document.querySelector('[role=dialog]')).toBeNull();
    await wait();
    await press('.go');
    expect(poker.state()!.phase).toBe('play');
  });

  it('shows the result again after a reload', async () => {
    const { text, focus, live } = await resumed({
      ...dealt({ round: 3 }),
      phase: 'end',
      quit: true,
    });
    expect(text('pv-poker-result h2')).toBe('You gave up. You made it through 2 rounds.');
    expect(focus().tagName).toBe('H2');
    expect(live()).toBe('You gave up. You made it through 2 rounds.');
  });

  /* ------------------------------------------------------------- other tabs */

  it('takes over what another tab played: dialog closed, choice gone, said in sight', async () => {
    const { press, settle, text, live, picked, focus } = await resumed(dealt());
    await press('[data-card="1"]');
    await press('[data-key="i"]');
    save(nearly({ rev: 4 }));
    hear();
    await settle();
    expect(document.querySelector('[role=dialog]')).toBeNull();
    expect(picked()).toEqual([]);
    expect(text('.preview')).toBe('Updated from another tab.');
    expect(live()).toBe('Updated from another tab.');
    save(inShop({ rev: 9 }));
    hear();
    await settle();
    expect(text('pv-poker-shop pv-poker-said p')).toBe('Updated from another tab.');
    expect(focus().tagName).toBe('H2');
  });

  it('stops counting a hand when another tab has moved on', async () => {
    const { press, one, el, settle, poker } = await resumed(nearly());
    await press('[data-card="1"]');
    one('[data-key="p"]').click();
    await vi.waitFor(() => expect(poker.state()!.phase).toBe('shop'));
    save(dealt({ round: 2, rev: 9 }));
    hear();
    await settle();
    expect(el.querySelector('.burst')).toBeNull();
    expect(el.querySelector('pv-poker-table h2')!.textContent).toContain('Round 2 of 15');
    expect(el.hasAttribute('data-locked')).toBe(false);
  });

  it('says it when the start was refused, and offers a reload', async () => {
    const real = localStorage.setItem.bind(localStorage);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
      if (key === 'pv:modes:poker:run') throw new Error('quota');
      real(key, value);
    });
    const { press, text, focus } = await mountPage();
    await press('[data-deck="meadow"]');
    expect(text('.note')).toContain("your browser can't save.");
    expect(focus().closest('.note')).not.toBeNull();
  });
});
