/** Data and media of the Daybook page. Provided by the page, so leaving it frees the media. */
import { Injectable, OnDestroy, Signal, inject, signal } from '@angular/core';
import { DEX_TEXTS_LOADER, type DexTextLang } from '../../core/api/dex-texts';
import { cryUrl, officialArtwork } from '../../core/api/pokeapi-endpoints';
import { SPECIES_NAMES_DE_LOADER } from '../../core/api/species-names';
import { TRAIT_INDEX_LOADER, type Trait } from '../../core/api/trait-index';
import { createRedactor, type Redactor } from '../../game/modes/daybook/redact';

export interface DaybookData {
  /** Language of names, labels and the genus. */
  readonly uiLang: DexTextLang;
  readonly traits: readonly Trait[];
  /** Index `id - 1`. */
  readonly germanNames: readonly string[];
  /** Genus in the UI language, index `id - 1`. */
  readonly genus: readonly string[];
  /** The Pokédex texts of the languages loaded: the UI's and the dossier's. */
  readonly flavor: Partial<Record<DexTextLang, readonly string[]>>;
  /** Only for a language in `flavor`. */
  redactor(lang: DexTextLang): Redactor;
}

/** A blob URL; `undefined` while loading, `null` when it cannot be had. */
export type MediaUrl = Signal<string | null | undefined>;

@Injectable()
export class DaybookAssets implements OnDestroy {
  private readonly loadTraits = inject(TRAIT_INDEX_LOADER);
  private readonly loadNames = inject(SPECIES_NAMES_DE_LOADER);
  private readonly loadTexts = inject(DEX_TEXTS_LOADER);

  private readonly _data = signal<DaybookData | null>(null);
  /** The data of the latest successful {@link load}. */
  readonly data = this._data.asReadonly();

  private readonly cache = new Map<string, Promise<unknown>>();
  private readonly redactors = new Map<DexTextLang, Redactor>();
  private readonly urls = new Map<string, MediaUrl>();
  private readonly blobs = new Set<string>();
  private released = false;

  /**
   * Everything a page needs, or null when something is missing (offline on a first visit). A
   * missing language is never replaced by the other one; a failure is retried on the next call.
   */
  async load(uiLang: DexTextLang, textLang: DexTextLang): Promise<DaybookData | null> {
    try {
      const [traits, names, ui, text] = await Promise.all([
        this.once('traits', this.loadTraits),
        this.once('names', this.loadNames),
        this.once(`texts:${uiLang}`, () => this.loadTexts(uiLang)),
        this.once(`texts:${textLang}`, () => this.loadTexts(textLang)),
      ]);
      const flavor: Partial<Record<DexTextLang, readonly string[]>> = {
        [uiLang]: ui.flavor,
        [textLang]: text.flavor,
      };
      const data: DaybookData = {
        uiLang,
        traits,
        germanNames: names.de,
        genus: ui.genus,
        flavor,
        redactor: (lang) => {
          let own = this.redactors.get(lang);
          const texts = flavor[lang];
          if (!texts) throw new Error(`daybook: no ${lang} texts loaded`);
          if (!own) {
            own = createRedactor({ traits, germanNames: names.de, flavor: texts, lang });
            this.redactors.set(lang, own);
          }
          return own;
        },
      };
      this._data.set(data);
      return data;
    } catch {
      return null;
    }
  }

  art(id: number): MediaUrl {
    return this.media(officialArtwork(id));
  }

  cry(id: number): MediaUrl {
    return this.media(cryUrl(id));
  }

  /**
   * Fetch `url` once into a blob URL. A plain fetch goes through the service worker's cache,
   * which the Range requests of a media element would not.
   */
  private media(url: string): MediaUrl {
    let own = this.urls.get(url);
    if (!own) {
      const result = signal<string | null | undefined>(undefined);
      this.urls.set(url, (own = result.asReadonly()));
      void this.fetchBlob(url).then((blobUrl) => {
        // A failure is asked for again next time.
        if (blobUrl === null) this.urls.delete(url);
        result.set(blobUrl);
      });
    }
    return own;
  }

  private async fetchBlob(url: string): Promise<string | null> {
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const blobUrl = URL.createObjectURL(await res.blob());
      if (this.released) {
        URL.revokeObjectURL(blobUrl);
        return null;
      }
      this.blobs.add(blobUrl);
      return blobUrl;
    } catch {
      return null;
    }
  }

  /** Free every blob URL. */
  release(): void {
    for (const url of this.blobs) URL.revokeObjectURL(url);
    this.blobs.clear();
    this.urls.clear();
  }

  ngOnDestroy(): void {
    this.released = true;
    this.release();
  }

  private once<T>(key: string, load: () => Promise<T>): Promise<T> {
    let found = this.cache.get(key) as Promise<T> | undefined;
    if (!found) {
      found = load();
      this.cache.set(key, found);
      found.catch(() => this.cache.delete(key));
    }
    return found;
  }
}
