/** The stakes: when they are asked for, which can be chosen, and what a win opens. */
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { appStore } from '../../core/storage/envelope-store';
import { EMPTY_META, POKER_META_KEY } from '../../game/modes/poker/meta';
import { STAKES, targetOf } from '../../game/modes/poker/targets';
import type { PokerMeta, PokerState } from '../../game/modes/poker/types';
import { dealt, loaders, mountPage, nearly, save, savedMeta } from './page.testing';

const TILE = '[data-deck="meadow"]';
const GO = '[role=dialog] .btn-primary';
const TOP = 'You won at the highest stake!';

describe('the stakes of Dex Poker', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: loaders().providers });
  });
  afterEach(() => document.querySelectorAll('pv-poker').forEach((one) => one.remove()));

  const known = (stake: number, pick = 1, over: Partial<PokerMeta> = {}) =>
    appStore.write(POKER_META_KEY, {
      ...EMPTY_META,
      runs: 3,
      rounds: 40,
      stake: { ...EMPTY_META.stake, meadow: stake },
      pick: { ...EMPTY_META.pick, meadow: pick },
      ...over,
    });
  const radios = () => [...document.querySelectorAll<HTMLButtonElement>('[role=radio]')];
  const chosen = () =>
    radios()
      .filter((one) => one.getAttribute('aria-checked') === 'true')
      .map((one) => Number(one.dataset['stake']));

  it('does not ask a beginner', async () => {
    const { press, one, poker } = await mountPage();
    expect(one(TILE).hasAttribute('aria-haspopup')).toBe(false);
    await press(TILE);
    expect(one('[role=dialog]')).toBeNull();
    expect(poker.state()!.stake).toBe(1);
  });

  it('says of all eight what gets harder, and lets choose the open ones only', async () => {
    known(3);
    const { text, one, act, press, poker } = await mountPage();
    expect(text(TILE)).toContain('Stakes 1 to 3');
    expect(one(TILE).getAttribute('aria-haspopup')).toBe('dialog');
    await act(TILE);
    expect(radios()).toHaveLength(8);
    expect(radios().map((radio) => radio.disabled)).toEqual([
      ...Array(3).fill(false),
      ...Array(5).fill(true),
    ]);
    expect(text('[data-stake="2"]')).toBe('Stake 2: 2 You start with only 1 Mark.');
    expect(text('#poker-stakes')).toContain('Win at stake 3 to open stake 4.');
    await press('[data-stake="4"]');
    expect(chosen()).toEqual([1]);
    await press('[data-stake="3"]');
    expect(chosen()).toEqual([3]);
    expect(text(GO)).toBe('Start at stake 3');
    await press(GO);
    expect(poker.state()).toMatchObject({ deckId: 'meadow', stake: 3 });
    expect(savedMeta()!.pick.meadow).toBe(3);
  });

  it('offers the stake chosen last, and says nothing of a next one at the last', async () => {
    known(8, 6);
    const { act, text, focus } = await mountPage();
    await act(TILE);
    expect(chosen()).toEqual([6]);
    expect(text('#poker-stakes')).not.toContain('to open stake');
    expect(focus().textContent).toContain('Start at stake 6');
  });

  it('says what a higher stake is good for, and that it pays nothing', async () => {
    known(8);
    const { act, text } = await mountPage();
    await act(TILE);
    expect(text('[role=dialog] h2')).toBe('Deck Meadow: pick your stake');
    expect(text('#poker-stakes')).toContain(
      'A higher stake brings no coins. It shows how good you are.',
    );
  });

  it('keeps the choice when the page reads its saves again', async () => {
    known(3);
    const { act, press, settle, text } = await mountPage();
    await act(TILE);
    await press('[data-stake="3"]');
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(chosen()).toEqual([3]);
    // Another tab started a run at stake 2 meanwhile.
    known(3, 2);
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(chosen()).toEqual([3]);
    expect(text(GO)).toBe('Start at stake 3');
    // The progress was put back meanwhile, so stake 3 is closed again.
    known(2);
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(chosen()).toEqual([2]);
  });

  it('ignores the second half of a double tap on the deck', async () => {
    known(2);
    const { press, wait, poker, one } = await mountPage();
    await press(TILE);
    one(GO).click();
    await wait();
    expect(one('[role=dialog]')).not.toBeNull();
    expect(poker.run()).toBeNull();
    await press(GO);
    expect(poker.run()).not.toBeNull();
  });

  it('still asks before an open run is given up, and goes back to the deck', async () => {
    known(2, 2);
    const state = dealt();
    save(state);
    const { act, press, say, poker, focus, settle } = await mountPage();
    await act(TILE);
    await press(GO);
    expect(document.querySelectorAll('[role=dialog]')).toHaveLength(1);
    expect(document.querySelector('pv-poker-replace')).not.toBeNull();
    document
      .querySelector('[role=dialog]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await settle();
    expect(poker.state()).toEqual(state);
    expect(focus().dataset['deck']).toBe('meadow');
    await act(TILE);
    await press(GO);
    await say('New run');
    expect(poker.state()).toMatchObject({ stake: 2, round: 1 });
  });

  it('names the new stake after a win, and asks for it before the next run', async () => {
    known(1);
    save(nearly({ round: 15 }));
    const { press, act, text, live, poker, one } = await mountPage();
    await press('.open .btn');
    await press('[data-card="1"]');
    await act('[data-key="p"]');
    expect(text('pv-poker-result')).toContain(
      `Stake 2 for the deck ${text('.deck').replace('Deck ', '')} – You start with only 1 Mark.`,
    );
    expect(live()).toContain('Now open for you: Stake 2 for the deck');
    expect(savedMeta()).toMatchObject({ stake: { meadow: 2, tide: 1 }, pick: { meadow: 1 } });
    // On a small screen the list of what is open lies below the bar, so the headline says it too.
    expect(one('pv-poker-result h2').nextElementSibling!.textContent.trim()).toBe('New: Stake 2');
    await act('.again');
    expect(one('pv-poker-pick-stake')).not.toBeNull();
    expect(radios().map((radio) => radio.textContent.includes('New!'))).toEqual(
      STAKES.map((_, i) => i === 1),
    );
    await press('[data-stake="2"]');
    await press(GO);
    expect(poker.state()!.stake).toBe(2);
  });

  it.each<[string, Partial<PokerState>, string]>([
    ['won at the last stake', { stake: 8, score: targetOf(15, 8) - 1 }, TOP],
    ['won below it', { stake: 7, score: targetOf(15, 7) - 1 }, ''],
    ['lost at it', { stake: 8, score: 0, hands: 1 }, ''],
  ])('praises a run %s', async (_, over, praise) => {
    known(8, 8);
    save(dealt({ round: 15, ...over }));
    const { press, act, text, live } = await mountPage();
    await press('.open .btn');
    await press('[data-card="1"]');
    await act('[data-key="p"]');
    expect(text('.sheet').includes(TOP)).toBe(!!praise);
    expect(live().includes(TOP)).toBe(!!praise);
  });

  it('opens nothing after a loss, and starts again at the same stake', async () => {
    known(4, 2);
    save(dealt({ stake: 2, hands: 1 }));
    const { press, act, text, poker } = await mountPage();
    expect(text('.open')).toContain('Stake 2');
    await press('.open .btn');
    await press('[data-card="1"]');
    await act('[data-key="p"]');
    expect(poker.news().stake).toBeNull();
    expect(text('.again')).toMatch(/^Again with .+ · Stake 2$/);
    await press('.again');
    expect(poker.state()).toMatchObject({ stake: 2, round: 1, cleared: 0 });
  });

  it('lists in the details what the stake makes harder, with the lower ones', async () => {
    known(4);
    save(dealt({ stake: 4 }));
    const { press, text, type } = await mountPage();
    await press('.open .btn');
    await type('i');
    const words = text('[role=dialog]');
    for (const one of [
      'Stake 4',
      'You start with only 1 Mark.',
      'by up to 4%.',
      'A beaten boss brings only 1 extra Mark, not 3.',
    ])
      expect(words).toContain(one);
    expect(words).not.toContain('In boss rounds');
  });

  it('starts at the highest open stake when the save knows less than the call', async () => {
    known(2);
    const { poker, settle } = await mountPage();
    expect(await poker.start('meadow', 7)).toBe('started');
    await settle();
    expect(poker.state()!.stake).toBe(2);
    expect(savedMeta()!.pick.meadow).toBe(2);
  });

  // The sentences say "by up to 4%"; the targets are the truth.
  it('raises a target by 4% at most with every stake that says so', () => {
    const last = { 3: 1, 5: 3, 7: 5 } as const;
    for (const [stake, before] of Object.entries(last)) {
      const rises = Array.from(
        { length: 15 },
        (_, i) => targetOf(i + 1, Number(stake)) / targetOf(i + 1, before) - 1,
      );
      expect(Math.max(...rises), stake).toBeLessThanOrEqual(0.04);
      expect(Math.max(...rises), stake).toBeGreaterThan(0.03);
      rises.forEach((rise, i) => {
        if (stake === '5' && (i + 1) % 3) expect(rise).toBe(0);
        if (stake === '7' && i + 1 < 7) expect(rise).toBe(0);
      });
    }
    expect(STAKES).toHaveLength(8);
  });
});
