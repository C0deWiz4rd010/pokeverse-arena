import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appStore } from '../../core/storage/envelope-store';
import { EMPTY_META, POKER_META_KEY } from '../../game/modes/poker/meta';
import type { CharmId, PokerState } from '../../game/modes/poker/types';
import { PAD } from './pad';
import { bestOf, dealt, inShop, loaders, mountPage, nearly, save } from './page.testing';

const DPAD = { up: 1 << 12, down: 1 << 13, left: 1 << 14, right: 1 << 15 } as const;

/** A gamepad whose buttons the test holds down; the page asks for it once per frame. */
function plugIn() {
  let held = 0;
  let connected = true;
  const frame = () =>
    [
      {
        connected,
        axes: [0, 0],
        buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: !!(held & (1 << i)) })),
      },
    ] as unknown as Gamepad[];
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: frame });
  const frames = async (n: number) => {
    for (let i = 0; i < n; i++) await new Promise((resolve) => requestAnimationFrame(resolve));
  };
  return {
    hold: async (bits: number) => {
      held = bits;
      await frames(3);
    },
    /** The battery is empty. */
    pullOut: async () => {
      connected = false;
      await frames(3);
    },
    /** Down and up again. */
    push: async (...all: number[]) => {
      for (const bits of all) {
        held = bits;
        await frames(2);
        held = 0;
        await frames(2);
      }
    },
  };
}

describe('Dex Poker with a gamepad', () => {
  let pad: ReturnType<typeof plugIn>;
  beforeEach(() => {
    localStorage.clear();
    pad = plugIn();
    TestBed.configureTestingModule({ providers: loaders().providers });
  });
  afterEach(() => {
    document.querySelectorAll('pv-poker').forEach((one) => one.remove());
    Reflect.deleteProperty(navigator, 'getGamepads');
    vi.restoreAllMocks();
  });

  const resumed = async (state: PokerState) => {
    save(state);
    const page = await mountPage();
    await page.press('.open .btn');
    return page;
  };

  it('walks over the hand with the D-pad and stops at its edges', async () => {
    const { focus } = await resumed(dealt());
    const at = async (bits: number) => {
      await pad.push(bits);
      return focus().dataset['card'];
    };
    expect(await at(DPAD.down)).toBe('1');
    expect(await at(DPAD.up)).toBe('1');
    expect(await at(DPAD.left)).toBe('1');
    expect(await at(DPAD.right)).toBe('2');
    expect(await at(DPAD.down)).toBe('6');
    expect(await at(DPAD.right)).toBe('7');
    expect(await at(DPAD.right)).toBe('8');
    expect(await at(DPAD.right)).toBe('8');
    expect(await at(DPAD.up)).toBe('4');
  });

  it('has a button for everything at the table', async () => {
    const state = dealt();
    const { picked, poker, wait, focus, settle } = await resumed(state);
    await pad.push(PAD.lb);
    expect(picked()).toEqual(bestOf(state).map((i) => i + 1));
    await pad.push(PAD.b);
    expect(picked()).toEqual([]);

    await pad.push(PAD.a);
    expect(focus().dataset['card']).toBe('1');
    await pad.push(PAD.a, DPAD.right, PAD.a);
    expect(picked()).toEqual([1, 2]);
    await pad.push(PAD.x);
    await wait();
    expect(poker.state()).toMatchObject({ swaps: 2, hands: 4, rev: 1 });
    expect(focus().dataset['card']).toBe('1');

    await pad.push(PAD.a, PAD.start);
    await wait();
    expect(poker.state()).toMatchObject({ swaps: 2, hands: 3, rev: 2 });

    await pad.push(PAD.y);
    expect(document.querySelector('pv-poker-details')).not.toBeNull();
    await pad.push(PAD.b);
    await settle();
    expect(document.querySelector('pv-poker-details')).toBeNull();
    await vi.waitFor(() => expect(focus().dataset['key']).toBe('i'));
  });

  it('counts a button once, however long it is held', async () => {
    const { picked, poker, wait } = await resumed(dealt());
    await pad.push(DPAD.down);
    await pad.hold(PAD.a);
    await pad.hold(PAD.a);
    expect(picked()).toEqual([1]);
    await pad.hold(PAD.a | PAD.start);
    await wait();
    await pad.hold(PAD.a | PAD.start);
    expect(picked()).toEqual([]);
    expect(poker.state()!.rev).toBe(1);
  });

  it('skips the count of a deciding hand with a button and does nothing else', async () => {
    const { el, poker, press } = await resumed(nearly());
    await press('[data-card="1"]');
    await pad.push(PAD.start);
    await vi.waitFor(() => expect(poker.state()!.phase).toBe('shop'));
    await new Promise((resolve) => setTimeout(resolve, 350));
    expect(el.querySelector('pv-poker-table')).not.toBeNull();
    await pad.push(PAD.y);
    expect(el.querySelector('pv-poker-shop')).not.toBeNull();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it('buys, goes back out of a dialog, and goes to the next round', async () => {
    const { poker, focus, wait, settle } = await resumed(inShop({ money: 20 }));
    await pad.push(DPAD.down);
    expect(focus().dataset['item']).toBe('card-0');
    await pad.push(PAD.a);
    await wait();
    expect(poker.state()!.deck).toHaveLength(33);
    document.querySelector<HTMLElement>('[data-item="evolve"]')!.focus();
    await pad.push(PAD.a);
    expect(document.querySelector('pv-poker-pick-cards')).not.toBeNull();
    await pad.push(PAD.b);
    await settle();
    expect(document.querySelector('pv-poker-pick-cards')).toBeNull();
    document.querySelector<HTMLElement>('pv-poker-shop h2')!.focus();
    await pad.push(DPAD.up);
    expect(focus().textContent).toContain('Next round');
    await pad.push(PAD.a);
    await wait();
    expect(poker.state()).toMatchObject({ round: 2, phase: 'play' });
  });

  it('chooses the charm that makes room for a new one', async () => {
    const charms: CharmId[] = [
      'quick-claw',
      'scope-lens',
      'lucky-egg',
      'amulet-coin',
      'prism-scale',
    ];
    const own = inShop({ charms, money: 30 });
    const offer = own.shop!.charms.map((id) => (id && charms.includes(id) ? 'metronome' : id));
    const { poker, press, wait } = await resumed({
      ...own,
      shop: { ...own.shop!, charms: offer },
    });
    await press('[data-item="charm-0"]');
    // From the cross to the first and on to the second charm.
    await pad.push(DPAD.down, DPAD.down, PAD.a);
    await wait();
    expect(poker.state()!.charms).toEqual([
      ...charms.filter((id) => id !== 'scope-lens'),
      offer[0],
    ]);
  });

  it('shows the ring in a dialog and after it, also when a finger was used before', async () => {
    const { press, settle } = await resumed(dealt());
    // jsdom draws no ring, so this looks at how the focus was set.
    const spy = vi.spyOn(HTMLElement.prototype, 'focus');
    const last = () => [spy.mock.contexts.at(-1) as HTMLElement, spy.mock.lastCall?.[0]] as const;
    await press('[data-card="1"]');
    await pad.push(PAD.y);
    expect(last()[0].getAttribute('aria-label')).toBe('Close');
    expect(last()[1]).toMatchObject({ focusVisible: true });
    await pad.push(PAD.b);
    await settle();
    await vi.waitFor(() => expect(last()[0].dataset['key']).toBe('i'));
    expect(last()[1]).toMatchObject({ focusVisible: true });
  });

  it('chooses a stake with up and down, never a closed one, and starts from the button', async () => {
    const stake = { ...EMPTY_META.stake, meadow: 3 };
    appStore.write(POKER_META_KEY, { ...EMPTY_META, runs: 3, stake });
    const { one, wait, focus, poker } = await mountPage();
    one('[data-deck="meadow"]').focus();
    await pad.push(PAD.a);
    await wait();
    const chosen = () => one('[role=radio][aria-checked=true]').dataset['stake'];
    // Without a layout the way up from the button is unknown here; tools/poker-pad.mjs goes it.
    one('[role=radio][aria-checked=true]').focus();
    await pad.push(DPAD.down, DPAD.down);
    expect([chosen(), focus().dataset['stake']]).toEqual(['3', '3']);
    // The next one is not open, so the step leads out of the group.
    await pad.push(DPAD.down);
    expect(chosen()).toBe('3');
    expect(focus().textContent).toContain('Start at stake 3');
    await pad.push(PAD.a);
    await vi.waitFor(() => expect(poker.state()?.stake).toBe(3));
  });

  it('turns the pages of the combo book and leaves it with B', async () => {
    appStore.write(POKER_META_KEY, { ...EMPTY_META, runs: 1 });
    await TestBed.inject(Router).navigateByUrl('/poker?book=all');
    const { one, settle } = await mountPage();
    let top = 0;
    vi.spyOn(document.documentElement, 'scrollTop', 'get').mockImplementation(() => top);
    vi.spyOn(document.documentElement, 'scrollTop', 'set').mockImplementation((to) => {
      top = to;
    });
    await pad.push(DPAD.down);
    expect(top).toBeGreaterThan(innerHeight / 2);
    await pad.push(DPAD.up);
    expect(top).toBe(0);
    await pad.push(PAD.b);
    await vi.waitFor(() => expect(one('pv-poker-book')).toBeNull());
    await settle();
    expect(TestBed.inject(Router).url).toBe('/poker');
  });

  it('names the keys again when the gamepad is gone', async () => {
    const { text } = await resumed(dealt());
    await pad.push(DPAD.down);
    expect(text('[data-key="p"] kbd')).toBe('Start');
    await pad.pullOut();
    expect(text('[data-key="p"] kbd')).toBe('P');
  });

  it('gives the focus back when the deck was opened from the details', async () => {
    const { button, settle, focus } = await resumed(dealt());
    await pad.push(PAD.y);
    button('Look at your deck').focus();
    await pad.push(PAD.a);
    expect(document.querySelector('pv-poker-pick-cards')).not.toBeNull();
    await pad.push(PAD.b);
    await settle();
    expect(focus().dataset['key']).toBe('i');
  });

  it('answers the question before giving up', async () => {
    const { poker, press, settle } = await resumed(dealt({ round: 2 }));
    await press('[data-key="i"]');
    await press('[role="dialog"] .danger');
    // The question itself lies outside of the page; its answer is that of B.
    const question = document.createElement('div');
    question.setAttribute('role', 'alertdialog');
    document.body.append(question);
    await pad.push(PAD.b);
    question.remove();
    await settle();
    expect(poker.state()!.phase).toBe('play');
    expect(document.querySelector('pv-poker-details')).not.toBeNull();
  });
});
