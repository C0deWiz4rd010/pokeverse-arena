import { Injectable, InjectionToken, inject, signal, type Type } from '@angular/core';
import type { InputMode } from '../controls/rift-input';

export type MenuPage = 'options' | 'help' | 'camp' | 'daily' | 'book';

const PAGES: Readonly<Record<MenuPage, () => Promise<Type<unknown>>>> = {
  options: () => import('./options-page').then((m) => m.RiftOptionsComponent),
  help: () => import('../help/help-page').then((m) => m.RiftHelpComponent),
  camp: () => import('../camp/camp-page').then((m) => m.RiftCampComponent),
  daily: () => import('../daily/daily-page').then((m) => m.RiftDailyComponent),
  book: () => import('../book/book-page').then((m) => m.RiftBookComponent),
};

/** Fetches a page, each a chunk of its own. A token so that specs can let it fail. */
export const LOAD_OPTIONS = new InjectionToken<(page: MenuPage) => Promise<Type<unknown>>>(
  'LOAD_OPTIONS',
  { providedIn: 'root', factory: () => (page) => PAGES[page]() },
);

/**
 * Opens the options, the help, the camp, the Daily Run or the collector's book from wherever somebody may
 * want them. The menu below stays until the page has been fetched: in between nothing would hold the keys
 * and the gamepad back from the game.
 */
@Injectable()
export class OptionsMenu {
  private readonly load = inject(LOAD_OPTIONS);
  private readonly shown = signal<Type<unknown> | null>(null);
  private readonly name = signal<MenuPage | null>(null);
  private readonly missed = signal<MenuPage | null>(null);
  /** What is open, and its name; null while nothing is. */
  readonly page = this.shown.asReadonly();
  readonly what = this.name.asReadonly();
  /** What could not be fetched the last time. */
  readonly failed = this.missed.asReadonly();
  /** What you play with; the page of the game sets it. Fingers have another default. */
  mode: () => InputMode = () => 'keys';
  /** Begins the tutorial; null while a run or something else is on screen that it would close. */
  tutorial: () => (() => void) | null = () => null;
  /** Begins the Daily Run, or goes on with the open one. Only its page asks for it. */
  daily: Readonly<Record<'begin' | 'resume', () => void>> = {
    begin: () => undefined,
    resume: () => undefined,
  };
  /** Whoever closes everything meanwhile does not want it any more. */
  private asked = 0;

  async open(what: MenuPage = 'options'): Promise<void> {
    const own = ++this.asked;
    this.missed.set(null);
    try {
      const page = await this.load(what);
      if (own !== this.asked) return;
      this.shown.set(page);
      this.name.set(what);
    } catch {
      if (own === this.asked) this.missed.set(what);
    }
  }

  close(): void {
    this.asked++;
    this.shown.set(null);
    this.name.set(null);
    this.missed.set(null);
  }
}
