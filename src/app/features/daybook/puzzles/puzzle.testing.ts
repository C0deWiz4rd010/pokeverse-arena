/** Mounts one puzzle with a real page and runs its actions through the reducer, for specs. */
import { TestBed } from '@angular/core/testing';
import type { Type } from '@angular/core';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { buildPage } from '../../../game/modes/daybook/generate';
import { TRAITS } from '../../../game/modes/daybook/page.testing';
import { reduce } from '../../../game/modes/daybook/reduce';
import { daybookSeed } from '../../../game/modes/daybook/seed';
import type { DaybookAction, DaybookState } from '../../../game/modes/daybook/types';
import { DaybookAssets } from '../daybook-assets';
import { loaders } from '../daybook.testing';

export const DAY = '2026-12-23';
export const page = () => buildPage(daybookSeed(DAY), DAY, TRAITS, 'en');

/**
 * A picture or cry that arrives without a real stream: reading a `Response` body takes an
 * unknown number of turns of the event loop, so `settle` could not wait for it reliably.
 */
export const mediaFile = (ok = true) => ({ ok, blob: () => Promise.resolve(new Blob(['x'])) });

/** Call in `beforeEach`: media and data come from stubs. */
export function setUp(): void {
  vi.stubGlobal('fetch', () => Promise.resolve(mediaFile()));
  let n = 0;
  URL.createObjectURL = vi.fn(() => `blob:${n++}`);
  URL.revokeObjectURL = vi.fn();
  TestBed.configureTestingModule({
    providers: [DaybookAssets, provideRouter([]), ...loaders().providers],
  });
}

export async function mount<T>(
  component: Type<T>,
  slice: 'cry' | 'lineup' | 'bridge',
  start: DaybookState = page(),
) {
  const step = { cry: 1, lineup: 2, bridge: 3 }[slice] as 1 | 2 | 3;
  let state: DaybookState = { ...start, step };
  const data = (await TestBed.inject(DaybookAssets).load('en', 'en'))!;
  const fixture = TestBed.createComponent(component);
  const actions: DaybookAction[] = [];
  const said: string[] = [];
  const set = () => {
    fixture.componentRef.setInput('state', state[slice]);
    fixture.componentRef.setInput('data', data);
  };
  set();
  const instance = fixture.componentInstance as {
    action: { subscribe(fn: (a: DaybookAction) => void): void };
    announce: { subscribe(fn: (s: string) => void): void };
  };
  instance.action.subscribe((action) => {
    actions.push(action);
    state = reduce(state, action, { traits: TRAITS });
    set();
  });
  instance.announce.subscribe((text) => said.push(text));
  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    await fixture.whenStable();
  };
  await settle();

  const el = fixture.nativeElement as HTMLElement;
  const click = async (target: Element | string) => {
    const node =
      typeof target === 'string' ? el.querySelector<HTMLElement>(target)! : (target as HTMLElement);
    node.click();
    await settle();
  };
  const button = (label: string) =>
    [...el.querySelectorAll('button')].find(
      (b) => b.getAttribute('aria-label') === label || b.textContent.trim() === label,
    )!;
  return { fixture, el, actions, said, click, button, settle, state: () => state };
}
