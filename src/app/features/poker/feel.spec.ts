import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SfxService } from '../../core/audio/sfx.service';
import type { PokerState } from '../../game/modes/poker/types';
import { dealt, inShop, loaders, mountPage, nearly, save } from './page.testing';
import { CHEER_MS } from './poker';

/** Twelve species of water: any five of them are five of a kind. */
const WATER = [7, 60, 728, 54, 61, 79, 86, 90, 98, 116, 118, 120];

describe('how a hand of Dex Poker sounds and moves', () => {
  let heard: string[];
  beforeEach(() => {
    localStorage.clear();
    heard = [];
    TestBed.configureTestingModule({ providers: loaders().providers });
    vi.spyOn(TestBed.inject(SfxService), 'play').mockImplementation((name) => {
      heard.push(name);
    });
  });
  afterEach(() => {
    document.querySelectorAll('pv-poker').forEach((one) => one.remove());
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const resumed = async (state: PokerState) => {
    save(state);
    const page = await mountPage();
    await page.press('.open .btn');
    heard.length = 0;
    return page;
  };
  const calm = () =>
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener() {},
      removeEventListener() {},
    }));

  it('sounds when a card is chosen, put back, swapped and played', async () => {
    const { press, act } = await resumed(dealt());
    await press('[data-card="1"]');
    await press('[data-card="1"]');
    await press('[data-card="2"]');
    await act('[data-key="t"]');
    await press('[data-card="2"]');
    await act('[data-key="p"]');
    expect(heard).toEqual(['select', 'tap', 'select', 'whoosh', 'select', 'hit']);
  });

  it('stays silent when a press only explains itself', async () => {
    const { press } = await resumed(dealt());
    await press('[data-key="p"]');
    await press('[data-key="t"]');
    expect(heard).toEqual([]);
  });

  it('hits harder with five of a kind', async () => {
    const own = dealt();
    const deck = own.deck.map((_, i) => WATER[i % WATER.length]!);
    const { press, one, act } = await resumed(dealt({ deck, round: 7 }));
    for (const n of [1, 2, 3, 4, 5]) await press(`[data-card="${n}"]`);
    heard.length = 0;
    one('[data-key="p"]').click();
    await vi.waitFor(() => expect(document.querySelector('.hand.five .burst')).not.toBeNull());
    expect(heard).toEqual(['crit']);
    await vi.waitFor(() => expect(document.querySelector('.burst')).toBeNull());
    await act('[data-card="1"]');
    expect(document.querySelector('.hand.five')).toBeNull();
  });

  it('cheers when the target is reached and not again in the shop', async () => {
    const { press, act } = await resumed(nearly());
    await press('[data-card="1"]');
    await act('[data-key="p"]');
    expect(heard).toEqual(['select', 'hit', 'super']);
    await act('[data-item="reroll"]');
    expect(heard.at(-1)).toBe('item');
  });

  it('leaves a gap between the hit and the cheer when only a few points were missing', async () => {
    const at: Record<string, number> = {};
    vi.spyOn(TestBed.inject(SfxService), 'play').mockImplementation((name) => {
      at[name] = performance.now();
    });
    const { press, act } = await resumed(nearly());
    await press('[data-card="1"]');
    await act('[data-key="p"]');
    expect(at['super']! - at['hit']!).toBeGreaterThan(CHEER_MS - 5);
  });

  it('ends a run with a sound of its own', async () => {
    const lost = await resumed(dealt({ hands: 1 }));
    await lost.press('[data-card="1"]');
    await lost.act('[data-key="p"]');
    expect(heard).toEqual(['select', 'hit', 'faint']);
    lost.el.remove();
    localStorage.clear();
    const won = await resumed(nearly({ round: 15 }));
    await won.press('[data-card="1"]');
    await won.act('[data-key="p"]');
    expect(heard).toEqual(['select', 'hit', 'super', 'levelup']);
  });

  it('lets the played cards answer over the new ones, which can be pressed at once', async () => {
    const { press, one, el, picked } = await resumed(dealt());
    await press('[data-card="3"]');
    await press('[data-card="6"]');
    one('[data-key="p"]').click();
    await vi.waitFor(() => expect(el.querySelectorAll('.leaving pv-poker-card')).toHaveLength(2));
    const places = [...el.querySelectorAll<HTMLElement>('.leaving pv-poker-card')].map(
      (card) => card.style.gridArea,
    );
    expect(places).toEqual(['1 / 3', '2 / 2']);
    expect(el.querySelector('.leaving')!.getAttribute('aria-hidden')).toBe('true');
    await press('[data-card="3"]');
    expect(picked()).toEqual([3]);
    expect(el.querySelector('.leaving')).toBeNull();
  });

  it('takes swapped cards away for a moment only', async () => {
    const { press, one, el, wait } = await resumed(dealt());
    await press('[data-card="8"]');
    one('[data-key="t"]').click();
    await vi.waitFor(() => expect(el.querySelector('.leaving:not(.played)')).not.toBeNull());
    await wait();
    expect(el.querySelector('.leaving')).toBeNull();
  });

  it('moves nothing and counts nothing with reduced motion, but still sounds', async () => {
    calm();
    const { press, el } = await resumed(dealt());
    await press('[data-card="1"]');
    await press('[data-key="p"]');
    expect(el.querySelector('.leaving, .burst')).toBeNull();
    expect(heard).toEqual(['select', 'hit']);
    el.remove();
    localStorage.clear();
    const won = await resumed(nearly());
    await won.press('[data-card="1"]');
    await won.press('[data-key="p"]');
    expect(heard).toEqual(['select', 'super']);
  });

  it('shows how far the chosen cards would bring the round', async () => {
    const { press, one } = await resumed(dealt());
    expect(one('.outlook').style.width).toBe('0%');
    await press('[data-key="b"]');
    expect(parseInt(one('.outlook').style.width)).toBeGreaterThan(5);
  });

  it('keeps the bought card in its place, and brings new ones with new offers', async () => {
    const { act, one, focus } = await resumed(inShop({ money: 20 }));
    const second = one('[data-item="card-1"]');
    one('[data-item="card-0"]').focus();
    await act('[data-item="card-0"]');
    expect(one('[data-item="card-1"]')).toBe(second);
    expect(focus().dataset['item']).toBe('card-0');
    await act('[data-item="reroll"]');
    expect(one('[data-item="card-1"]')).not.toBe(second);
  });
});
