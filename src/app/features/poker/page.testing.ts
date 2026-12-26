/** Loader stubs with the shipped data and hand-made saves, for the specs of the Dex Poker page. */
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { TRAIT_INDEX_LOADER } from '../../core/api/trait-index';
import { appStore } from '../../core/storage/envelope-store';
import { EMPTY_DAILY_RUN, parseDailyRun, startDailyRun } from '../../game/run/daily-run';
import { POKER_DAILY_KEY, dailySeed } from '../../game/modes/poker/daily';
import { bossAt } from '../../game/modes/poker/bosses';
import { TRAITS } from '../../game/modes/poker/cards.testing';
import { POKER_META_KEY, POKER_RUN_KEY } from '../../game/modes/poker/meta';
import { handCtx, reduce, startPoker } from '../../game/modes/poker/reduce';
import { bestHand } from '../../game/modes/poker/score';
import { parsePokerState } from '../../game/modes/poker/state';
import { targetOf } from '../../game/modes/poker/targets';
import type { BossId, PokerMeta, PokerState } from '../../game/modes/poker/types';
import { startSession } from '../../game/run/session';
import { PokerComponent } from './poker';
import { PokerService } from './poker.service';

export const SEED = 'poker:free:test';

export function loaders() {
  const traits = vi.fn(() => Promise.resolve(TRAITS));
  return {
    traits,
    providers: [
      // The book is a query of the page itself; the links to other pages lead nowhere.
      provideRouter([{ path: '**', children: [] }]),
      { provide: TRAIT_INDEX_LOADER, useValue: traits },
    ],
  };
}

/** A run in this round, just dealt. Throws when the save would not load again. */
export function dealt(over: Partial<PokerState> = {}, seed = SEED): PokerState {
  const round = over.round ?? 1;
  const state = {
    ...startPoker(seed, over.deckId ?? 'meadow', 1, 0),
    cleared: round - 1,
    ...over,
  };
  if (!parsePokerState(state)) throw new Error('not a state of the game');
  return state;
}

/** The first hand decides this round: any card wins it. */
export const nearly = (over: Partial<PokerState> = {}): PokerState =>
  dealt({ score: targetOf(over.round ?? 1, 1) - 1, ...over });

/** A run that has just been lost in this round. */
export const lost = (over: Partial<PokerState> = {}, seed = SEED): PokerState => {
  const state = reduce(dealt({ hands: 1, ...over }, seed), { t: 'play', at: [0] }, seed, TRAITS);
  if (state.phase !== 'end' || !parsePokerState(state)) throw new Error('not lost');
  return state;
};

/** The shop after a round that was won with one card. */
export const inShop = (over: Partial<PokerState> = {}, before: Partial<PokerState> = {}) => {
  const state = reduce(nearly(before), { t: 'play', at: [0] }, SEED, TRAITS);
  const shop = { ...state, ...over };
  if (!parsePokerState(shop)) throw new Error('not a state of the game');
  return shop;
};

/** Places of the best hand. */
export const bestOf = (state: PokerState, seed = SEED): readonly number[] =>
  bestHand(
    state.hand.map((slot) => TRAITS[state.deck[slot]! - 1]!),
    handCtx(state, seed),
    TRAITS,
  ).at;

/** A seed whose boss of this round is `boss`. */
export function seedWith(boss: BossId, round: number): string {
  for (let i = 0; i < 5000; i++) {
    const seed = `${SEED}:${i}`;
    if (bossAt(seed, 'meadow', round) === boss) return seed;
  }
  throw new Error('no such seed');
}

/** Put a run into the save, as an earlier visit or another tab would have. */
export const save = (state: PokerState, seed = SEED, day?: string): void =>
  void appStore.write(
    POKER_RUN_KEY,
    startSession('poker', seed, () => state, { day }),
  );

/** The scored run of this day in the save, booked like a real one. */
export function saveDaily(day: string, state: PokerState): void {
  save(state, dailySeed(day), day);
  const old = appStore.read(POKER_DAILY_KEY, EMPTY_DAILY_RUN, parseDailyRun);
  appStore.write(POKER_DAILY_KEY, startDailyRun(old, day));
}

/** What the other tabs hear after {@link save}. */
export const hear = (): void => appStore.handleStorageEvent({ key: `pv:${POKER_RUN_KEY}` });

export const savedMeta = (): PokerMeta | null =>
  appStore.read<PokerMeta | null>(POKER_META_KEY, null, (v) => v as PokerMeta);
export const savedRun = () =>
  appStore.read<{ seed: string; state: PokerState } | null>(
    POKER_RUN_KEY,
    null,
    (v) => v as { seed: string; state: PokerState },
  );

/** The words of an element as they are read, with a space between its parts. */
function wordsOf(el: Node): string {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const parts: string[] = [];
  while (walker.nextNode()) parts.push(walker.currentNode.nodeValue ?? '');
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

/** The page in the document, with short ways to its parts. */
export async function mountPage() {
  const fixture: ComponentFixture<PokerComponent> = TestBed.createComponent(PokerComponent);
  const el = fixture.nativeElement as HTMLElement;
  document.body.appendChild(el);
  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve));
    }
  };
  /** Until the page takes presses again. */
  const wait = async () => {
    await settle();
    await vi.waitFor(
      () => {
        if (el.hasAttribute('data-locked')) throw new Error('locked');
      },
      { timeout: 4000, interval: 20 },
    );
    await settle();
  };
  await settle();
  const button = (text: string) =>
    [...document.querySelectorAll('button')].find((one) => one.textContent.includes(text))!;
  const one = (selector: string) => document.querySelector<HTMLElement>(selector)!;
  const press = async (selector: string) => {
    one(selector).click();
    await settle();
  };
  return {
    fixture,
    el,
    settle,
    wait,
    button,
    one,
    /** Press what this selector finds. */
    press,
    /** Press a button by its words. */
    say: async (text: string) => {
      button(text).click();
      await settle();
    },
    /** The same, and wait for the end of the count. */
    act: async (selector: string) => {
      await press(selector);
      await wait();
    },
    type: async (key: string, over: KeyboardEventInit = {}) => {
      const target = document.activeElement ?? document.body;
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...over });
      target.dispatchEvent(event);
      await settle();
      return event;
    },
    picked: () =>
      [...el.querySelectorAll<HTMLElement>('[data-card][aria-pressed=true]')].map((card) =>
        Number(card.dataset['card']),
      ),
    poker: fixture.debugElement.injector.get(PokerService),
    live: () => el.querySelector('[aria-live]')!.textContent.trim(),
    text: (selector: string) => wordsOf(one(selector)),
    focus: () => document.activeElement as HTMLElement,
  };
}
