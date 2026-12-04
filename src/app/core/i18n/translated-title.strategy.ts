import { Injectable, effect, inject, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { I18nService } from './i18n.service';

/**
 * Lets a page put its subject in front of the route title — e.g. the detail page sets the
 * Pokémon's name so tabs, history and bookmarks read "Pikachu · Pokémon · PokéVerse Arena".
 * The page clears it (null) when it goes away.
 */
@Injectable({ providedIn: 'root' })
export class PageTitleService {
  private readonly _subject = signal<string | null>(null);
  readonly subject = this._subject.asReadonly();

  setSubject(subject: string | null): void {
    this._subject.set(subject?.trim() || null);
  }
}

/** Sets the document title from the route's `title`, translated — and re-translates on a language switch. */
@Injectable({ providedIn: 'root' })
export class TranslatedTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);
  private readonly i18n = inject(I18nService);
  private readonly page = inject(PageTitleService);
  private current: string | undefined;

  constructor() {
    super();
    effect(() => {
      this.i18n.locale();
      this.page.subject();
      this.apply();
    });
  }

  override updateTitle(snapshot: RouterStateSnapshot): void {
    this.current = this.buildTitle(snapshot);
    this.apply();
  }

  private apply(): void {
    if (!this.current) return;
    const base = this.i18n.t(this.current);
    const subject = this.page.subject();
    this.title.setTitle(subject ? `${subject} · ${base}` : base);
  }
}
