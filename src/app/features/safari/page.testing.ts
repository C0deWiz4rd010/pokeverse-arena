/** Loader stubs with the shipped data and hand-made saves, for the specs of the Safari page. */
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { SAFARI_LOADER } from '../../core/api/safari-data';
import { TRAIT_INDEX_LOADER } from '../../core/api/trait-index';
import { appStore } from '../../core/storage/envelope-store';
import { SAFARI_DAILY_KEY, dailySeed } from '../../game/modes/safari/daily';
import { SAFARI_RUN_KEY } from '../../game/modes/safari/meta';
import { SHIPPED, TINY, TRAITS, freeSeed, meeting } from '../../game/modes/safari/safari.testing';
import { reduce } from '../../game/modes/safari/reduce';
import type { RegionId, SafariRegion, SafariState } from '../../game/modes/safari/types';
import { EMPTY_DAILY_RUN, parseDailyRun, startDailyRun } from '../../game/run/daily-run';
import { startSession } from '../../game/run/session';
import { SafariComponent } from './safari';
import { SafariService } from './safari.service';

/** Johto is the tiny region of the rules' specs; the others are as shipped. */
export function loaders() {
  const traits = vi.fn(() => Promise.resolve(TRAITS));
  const region = vi.fn(
    (id: RegionId): Promise<SafariRegion> =>
      Promise.resolve(id === 'johto' ? TINY : SHIPPED.find((one) => one.id === id)!),
  );
  return {
    traits,
    region,
    providers: [
      // The book is a query of the page itself; the links to other pages lead nowhere.
      provideRouter([{ path: '**', children: [] }]),
      { provide: TRAIT_INDEX_LOADER, useValue: traits },
      { provide: SAFARI_LOADER, useValue: region },
    ],
  };
}

/** Put a run into the save, as an earlier visit or another tab would have. */
export const save = (state: SafariState, seed = 'safari:free:test', day?: string): void =>
  void appStore.write(
    SAFARI_RUN_KEY,
    startSession('safari', seed, () => state, { day }),
  );

/** The same for the scored run of a day, which is booked too. */
export function saveDaily(day: string, state: SafariState): void {
  save(state, dailySeed(day), day);
  const old = appStore.read(SAFARI_DAILY_KEY, EMPTY_DAILY_RUN, parseDailyRun);
  appStore.write(SAFARI_DAILY_KEY, startDailyRun(old, day));
}

/** What the other tabs hear after {@link save}. */
export const hear = (): void => appStore.handleStorageEvent({ key: `pv:${SAFARI_RUN_KEY}` });

/** A seed with which the throws at this meeting end like this ('missed', 'caught', …). */
export function seedThrows(state: SafariState, ...ends: string[]): string {
  for (let i = 1; i < 20_000; i++) {
    const seed = freeSeed(i);
    let now = state;
    const fits = ends.every((end) => {
      if (!now.meet) return false;
      now = reduce(now, { t: 'ball' }, seed, { region: TINY, traits: TRAITS });
      return now.last?.t === end;
    });
    if (fits) return seed;
  }
  throw new Error('no such seed');
}

export { meeting };

/** The page in the document, with short ways to its parts. */
export async function mountPage() {
  const fixture: ComponentFixture<SafariComponent> = TestBed.createComponent(SafariComponent);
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
    await vi.waitFor(
      () => {
        if (el.querySelector('[data-key="l"][aria-disabled]')) throw new Error('locked');
      },
      { timeout: 3000, interval: 20 },
    );
    await settle();
  };
  await settle();
  const button = (text: string) =>
    [...document.querySelectorAll('button')].find((one) => one.textContent.includes(text))!;
  const key = (name: string) => el.querySelector<HTMLButtonElement>(`[data-key="${name}"]`)!;
  return {
    fixture,
    el,
    settle,
    wait,
    button,
    key,
    /** Press a button by its words. */
    press: async (text: string) => {
      button(text).click();
      await settle();
    },
    /** Press a button of the trail and wait for the end of the wobble. */
    act: async (name: string) => {
      const target = key(name);
      target.focus();
      target.click();
      await settle();
      await wait();
    },
    type: async (name: string) => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: name, cancelable: true }));
      await settle();
    },
    safari: fixture.debugElement.injector.get(SafariService),
    live: () => el.querySelector('[aria-live]')!.textContent.trim(),
    focus: () => document.activeElement as HTMLElement,
  };
}
