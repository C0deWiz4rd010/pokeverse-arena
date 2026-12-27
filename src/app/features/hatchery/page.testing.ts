/** Loader stubs with the shipped data and hand-made saves, for the specs of the Hatchery page. */
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { BREEDING_LOADER } from '../../core/api/breeding-data';
import { TRAIT_INDEX_LOADER } from '../../core/api/trait-index';
import { appStore } from '../../core/storage/envelope-store';
import { ConfirmHostComponent } from '../../core/ui/confirm/confirm-host';
import { DATA, TRAITS, running } from '../../game/modes/hatchery/hatchery.testing';
import { HATCHERY_DAILY_KEY, dailySeed } from '../../game/modes/hatchery/daily';
import { HATCHERY_META_KEY, HATCHERY_RUN_KEY } from '../../game/modes/hatchery/meta';
import { parseHatcheryState } from '../../game/modes/hatchery/state';
import type { HatcheryMeta, HatcheryState } from '../../game/modes/hatchery/types';
import { EMPTY_DAILY_RUN, parseDailyRun, startDailyRun } from '../../game/run/daily-run';
import { startSession } from '../../game/run/session';
import { HatcheryComponent } from './hatchery';
import { HatcheryService } from './hatchery.service';

export const SEED = 'hatchery:free:test';

export function loaders() {
  const traits = vi.fn(() => Promise.resolve(TRAITS));
  const breeding = vi.fn(() => Promise.resolve(DATA));
  return {
    traits,
    breeding,
    providers: [
      // The family tree is a query of the page itself; the links to other pages lead nowhere.
      provideRouter([{ path: '**', children: [] }]),
      { provide: TRAIT_INDEX_LOADER, useValue: traits },
      { provide: BREEDING_LOADER, useValue: breeding },
    ],
  };
}

/**
 * The pauses of the page in a tenth of their time, for all specs that are not about them. Give the
 * clock back with `mockRestore` before a double tap.
 */
export function hurry() {
  const real = globalThis.setTimeout;
  const quick = (run: () => void, ms = 0) => real(run, ms >= 100 ? ms / 10 : ms);
  return vi.spyOn(globalThis, 'setTimeout').mockImplementation(quick as typeof setTimeout);
}

/** A run in the middle that would load again; throws when it would not. */
export function inRun(...args: Parameters<typeof running>): HatcheryState {
  const state = running(...args);
  if (!parseHatcheryState(state)) throw new Error('not a state of the game');
  return state;
}

/** Put a run into the save, as an earlier visit or another tab would have. */
export const save = (state: HatcheryState, seed = SEED, day?: string): void =>
  void appStore.write(
    HATCHERY_RUN_KEY,
    startSession('hatchery', seed, () => state, { day }),
  );

/** The same for the scored run of `day`, with its booking. */
export function saveDaily(day: string, state: HatcheryState): void {
  save(state, dailySeed(day), day);
  const old = appStore.read(HATCHERY_DAILY_KEY, EMPTY_DAILY_RUN, parseDailyRun);
  appStore.write(HATCHERY_DAILY_KEY, startDailyRun(old, day));
}

/** What the other tabs hear after {@link save}. */
export const hear = (): void => appStore.handleStorageEvent({ key: `pv:${HATCHERY_RUN_KEY}` });

export const savedMeta = (): HatcheryMeta | null =>
  appStore.read<HatcheryMeta | null>(HATCHERY_META_KEY, null, (v) => v as HatcheryMeta);
export const savedRun = () =>
  appStore.read<{ seed: string; state: HatcheryState } | null>(
    HATCHERY_RUN_KEY,
    null,
    (v) => v as { seed: string; state: HatcheryState },
  );

/** The page and the questions of the app in the document, with short ways to their parts. */
export async function mountPage() {
  const fixture: ComponentFixture<HatcheryComponent> = TestBed.createComponent(HatcheryComponent);
  const questions = TestBed.createComponent(ConfirmHostComponent);
  const el = fixture.nativeElement as HTMLElement;
  document.body.append(el, questions.nativeElement as HTMLElement);
  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      await fixture.whenStable();
      await questions.whenStable();
      await new Promise((resolve) => setTimeout(resolve));
    }
  };
  /** Until the page takes presses again: it first draws, then computes, then rests a moment. */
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
  const one = (selector: string) => document.querySelector<HTMLElement>(selector)!;
  const press = async (selector: string) => {
    const target = one(selector);
    if (!target) throw new Error(`nothing to press: ${selector}`);
    target.focus();
    target.click();
    await wait();
  };
  return {
    fixture,
    el,
    settle,
    wait,
    one,
    press,
    all: (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)],
    type: async (key: string) => {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      (document.activeElement ?? document.body).dispatchEvent(event);
      await wait();
    },
    hatchery: fixture.debugElement.injector.get(HatcheryService),
    state: () => fixture.debugElement.injector.get(HatcheryService).state()!,
    live: () => el.querySelector('[aria-live]')!.textContent.trim(),
    text: (selector: string) => one(selector).textContent.replace(/\s+/g, ' ').trim(),
    question: () =>
      document.querySelector('[role="alertdialog"]')?.textContent.replace(/\s+/g, ' ').trim() ?? '',
    focus: () => document.activeElement as HTMLElement,
  };
}
