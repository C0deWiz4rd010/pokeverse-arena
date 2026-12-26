import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PokerState } from '../../game/modes/poker/types';
import { HINTS } from './hints';
import {
  SEED,
  bestOf,
  dealt,
  inShop,
  loaders,
  mountPage,
  nearly,
  save,
  savedMeta,
} from './page.testing';

describe('the first hints', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: loaders().providers });
  });
  afterEach(() => {
    document.querySelectorAll('pv-poker').forEach((one) => one.remove());
    vi.restoreAllMocks();
  });

  const resumed = async (state: PokerState, seed?: string) => {
    save(state, seed);
    const page = await mountPage();
    await page.press('.open .btn');
    return page;
  };
  /** All hints on screen. */
  const shown = () => [...document.querySelectorAll('.hint')].map((one) => one.textContent.trim());

  it('begin with the star and go on with the swap, one at a time', async () => {
    // So far from the target that even the best hand does not reach it.
    const { press, act, one, picked } = await resumed(dealt({ round: 5 }));
    const putBack = async () => {
      for (const n of picked()) await press(`[data-card="${n}"]`);
    };
    expect(shown()).toEqual([HINTS.star]);
    expect(one('[data-key="b"]').classList).toContain('hinted');
    // An own choice needs the line for its words.
    await press('[data-card="1"]');
    expect(shown()).toEqual([]);
    await press('[data-card="1"]');
    expect(shown()).toEqual([HINTS.star]);

    await press('[data-key="b"]');
    expect(savedMeta()!.hints).toMatchObject({ star: expect.any(String), swap: false });
    expect(one('[data-key="b"]').classList).not.toContain('hinted');
    // These are the best cards: a swap would throw them away.
    expect(shown()).toEqual([]);

    await putBack();
    expect(shown()).toEqual([HINTS.swap]);
    await press('[data-card="2"]');
    expect(shown()).toEqual([]);
    await act('[data-key="t"]');
    await press('[data-card="2"]');
    await putBack();
    expect(shown()).toEqual([]);
    expect(savedMeta()!.hints.swap).toBe(true);
  });

  it('speak of the swap after a hand that was not enough, when it can be followed', async () => {
    const { press, act, picked, poker, text, live } = await resumed(dealt({ round: 5 }));
    await press('[data-key="b"]');
    expect(text('.preview .sources.wide')).not.toBe('');
    await act('[data-key="p"]');
    const { score } = poker.state()!;
    expect(picked()).toEqual([]);
    const missing = (2200 - score).toLocaleString('en');
    // The number runs along with the count.
    await vi.waitFor(() => expect(text('.preview')).toBe(`Still ${missing} points ${HINTS.swap}`));
    expect(live()).toContain(`3 hands left. ${HINTS.swap}`);
    await press('[data-card="1"]');
    await act('[data-key="t"]');
    expect(poker.state()!.swaps).toBe(2);
    expect(shown()).toEqual([]);
  });

  it('do not ask for a better hand when this one wins or no swap is left', async () => {
    const seen = async (state: PokerState, seed?: string) => {
      const page = await resumed(state, seed);
      await page.press('[data-key="b"]');
      for (const n of page.picked()) await page.press(`[data-card="${n}"]`);
      const hints = shown();
      page.el.remove();
      return hints;
    };
    expect(await seen(nearly())).toEqual([]);
    expect(await seen(dealt({ round: 5, swaps: 0 }), 'poker:free:b')).toEqual([]);
    expect(await seen(dealt({ round: 5 }), 'poker:free:c')).toEqual([HINTS.swap]);
  });

  it('stay done on this page when the browser refuses to save', async () => {
    const { press, act, settle, poker, picked } = await resumed(dealt({ hands: 1 }));
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    await press('[data-key="b"]');
    for (const n of picked()) await press(`[data-card="${n}"]`);
    await press('[data-card="1"]');
    await act('[data-key="t"]');
    expect(savedMeta()).toBeNull();
    poker.refresh();
    await settle();
    expect(poker.meta().hints).toMatchObject({ star: SEED, swap: true });
    await press('[data-card="1"]');
    await act('[data-key="p"]');
    expect(poker.state()!.phase).toBe('end');
    expect(shown()).toEqual([]);
    expect(poker.meta().hints).toMatchObject({ star: SEED, swap: true });
  });

  it('name the card that fits until it was bought, but only while it can be', async () => {
    const poor = await resumed(inShop({ money: 0 }));
    expect(shown()).toEqual([]);
    poor.el.remove();
    const { act, one } = await resumed(inShop({ money: 20 }), 'poker:free:other');
    expect(shown()).toEqual([HINTS.buy]);
    await act('[data-item="card-1"]');
    expect(shown()).toEqual([HINTS.buy]);
    expect(one('.hinted').textContent).toContain('Fits your deck');
    await act('[data-item="card-0"]');
    expect(shown()).toEqual([]);
    expect(savedMeta()!.hints.buy).toBe(true);
  });

  it('say the first one again after an early loss without the star', async () => {
    const early = await resumed(dealt({ hands: 1 }), 'poker:free:a');
    await early.press('[data-card="1"]');
    await early.act('[data-key="p"]');
    expect(early.text('pv-poker-result .hint')).toBe(HINTS.star);
    expect(early.live()).toContain(`So close! Just try again. ${HINTS.star}`);
    early.el.remove();

    // Used in this run, though it did not help.
    const state = dealt({ hands: 1 });
    const starred = await resumed(state, 'poker:free:b');
    await starred.press('[data-key="b"]');
    expect(starred.picked()).toEqual(bestOf(state).map((i) => i + 1));
    for (const n of starred.picked().slice(1)) await starred.press(`[data-card="${n}"]`);
    await starred.act('[data-key="p"]');
    expect(starred.poker.state()!.phase).toBe('end');
    expect(shown()).toEqual([]);
    starred.el.remove();

    // Known from an older run, but forgotten in this one.
    const again = await resumed(dealt({ hands: 1 }), 'poker:free:c');
    expect(shown()).not.toContain(HINTS.star);
    await again.press('[data-card="1"]');
    await again.act('[data-key="p"]');
    expect(shown()).toEqual([HINTS.star]);
    again.el.remove();

    const late = await resumed(dealt({ round: 5, hands: 1 }), 'poker:free:d');
    await late.press('[data-card="1"]');
    await late.act('[data-key="p"]');
    expect(late.poker.state()!.phase).toBe('end');
    expect(shown()).toEqual([]);
  });
});
