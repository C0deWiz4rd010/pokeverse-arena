/** Data and pictures of the Hatchery page. Everything else about an animal is worked out from them. */
import { Injectable, computed, inject, signal } from '@angular/core';
import { BREEDING_LOADER } from '../../core/api/breeding-data';
import { SpeciesNamesService } from '../../core/api/species-names';
import { TRAIT_INDEX_LOADER, type Trait } from '../../core/api/trait-index';
import { I18nService } from '../../core/i18n/i18n.service';
import { spriteUrl } from '../../core/utils/dex';
import type { Breeding } from '../../game/modes/hatchery/types';

/** 'offline' = one of the two files cannot be had. Without the German names the page is English. */
export type HatcheryStatus = 'loading' | 'ready' | 'offline';

interface Loaded {
  readonly traits: readonly Trait[];
  readonly breeding: Breeding;
}

@Injectable()
export class HatcheryAssets {
  private readonly loadTraits = inject(TRAIT_INDEX_LOADER);
  private readonly loadBreeding = inject(BREEDING_LOADER);
  private readonly names = inject(SpeciesNamesService);
  private readonly i18n = inject(I18nService);

  private readonly loaded = signal<Loaded | null>(null);
  /** Lines and moves; null until they are loaded. */
  readonly breeding = computed(() => this.loaded()?.breeding ?? null);
  /** Index `id - 1`; only for the names. */
  readonly traits = computed(() => this.loaded()?.traits ?? []);
  private readonly missing = signal(false);
  readonly status = computed<HatcheryStatus>(() =>
    this.loaded() ? 'ready' : this.missing() ? 'offline' : 'loading',
  );

  private readonly warmed = new Set<string>();
  private loading: Promise<boolean> | null = null;

  /** False = not now; the next call tries again. */
  load(): Promise<boolean> {
    // Names that could not be loaded at the start of the app get another chance.
    if (this.i18n.isGerman()) void this.names.load();
    if (this.loaded()) return Promise.resolve(true);
    return (this.loading ??= this.fetchBoth().finally(() => (this.loading = null)));
  }

  private async fetchBoth(): Promise<boolean> {
    this.missing.set(false);
    try {
      const traits = await this.loadTraits();
      this.loaded.set({ traits, breeding: await this.loadBreeding(traits) });
      return true;
    } catch {
      this.missing.set(true);
      return false;
    }
  }

  /** Fetch pictures before they are shown, so that nobody hatches as an empty frame. */
  warm(animals: readonly { readonly dex: number; readonly shiny: boolean }[]): void {
    for (const { dex, shiny } of animals) {
      const url = spriteUrl(dex, shiny);
      if (this.warmed.has(url)) continue;
      this.warmed.add(url);
      new Image().src = url;
    }
  }
}
