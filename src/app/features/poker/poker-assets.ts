/** Data and pictures of the Dex Poker page. Everything else about a card is worked out from them. */
import { Injectable, computed, inject, signal } from '@angular/core';
import { SpeciesNamesService } from '../../core/api/species-names';
import { TRAIT_INDEX_LOADER, type Trait } from '../../core/api/trait-index';
import { I18nService } from '../../core/i18n/i18n.service';
import { spriteUrl } from '../../core/utils/dex';

/** 'offline' = the traits cannot be had. Without the German names the page plays on in English. */
export type PokerStatus = 'loading' | 'ready' | 'offline';

@Injectable()
export class PokerAssets {
  private readonly loadTraits = inject(TRAIT_INDEX_LOADER);
  private readonly names = inject(SpeciesNamesService);
  private readonly i18n = inject(I18nService);

  private readonly _traits = signal<readonly Trait[]>([]);
  /** Index `id - 1`; empty until they are loaded. */
  readonly traits = this._traits.asReadonly();
  private readonly missing = signal(false);
  readonly status = computed<PokerStatus>(() =>
    this._traits().length ? 'ready' : this.missing() ? 'offline' : 'loading',
  );

  private readonly warmed = new Set<number>();
  private loading: Promise<boolean> | null = null;

  /** False = not now; the next call tries again. */
  load(): Promise<boolean> {
    // Names that could not be loaded at the start of the app get another chance.
    if (this.i18n.isGerman()) void this.names.load();
    if (this._traits().length) return Promise.resolve(true);
    return (this.loading ??= this.fetchTraits().finally(() => (this.loading = null)));
  }

  private async fetchTraits(): Promise<boolean> {
    this.missing.set(false);
    try {
      this._traits.set(await this.loadTraits());
      return true;
    } catch {
      this.missing.set(true);
      return false;
    }
  }

  /** Fetch the sprites of these species before they are shown; the browser keeps them. */
  warm(ids: readonly (number | null)[]): void {
    for (const id of ids) {
      if (id === null || this.warmed.has(id)) continue;
      this.warmed.add(id);
      new Image().src = spriteUrl(id);
    }
  }
}
