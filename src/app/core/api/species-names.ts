import {
  Injectable,
  InjectionToken,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { I18nService } from '../i18n/i18n.service';
import { titleCase } from '../ui/format';
import { localNameKeys } from '../utils/search';

/** Where the generated German species names live (built by tools/gen-species-names.mjs). */
export const SPECIES_NAMES_DE_PATH = 'data/species-names-de.json';

/** Fetch and validate the German names: index `id - 1` holds National Dex #id ("" = none). */
export async function fetchGermanSpeciesNames(): Promise<readonly string[]> {
  const base = typeof document !== 'undefined' ? document.baseURI : '/';
  const res = await fetch(new URL(SPECIES_NAMES_DE_PATH, base));
  if (!res.ok) throw new Error(`species names: HTTP ${res.status}`);
  const data: unknown = await res.json();
  if (!Array.isArray(data) || !data.every((n) => typeof n === 'string')) {
    throw new Error('species names: unexpected format');
  }
  return data;
}

/** Loads the German species-name list (swap it in specs). */
export const SPECIES_NAMES_DE_LOADER = new InjectionToken<() => Promise<readonly string[]>>(
  'SPECIES_NAMES_DE_LOADER',
  { providedIn: 'root', factory: () => fetchGermanSpeciesNames },
);

/**
 * Pokémon names for the active language. PokéAPI slugs ("charizard") stay the canonical ids for
 * routes and saves; in the German UI the views show "Glurak" and every name search matches it.
 * The ~11 kB list is fetched once, only after a view asked for names ({@link use}) while German
 * is active or loading — English users never download it. Until it arrives, or when it cannot be
 * loaded (offline on a first visit), every name falls back to English.
 */
@Injectable({ providedIn: 'root' })
export class SpeciesNamesService {
  private readonly i18n = inject(I18nService);
  private readonly loader = inject(SPECIES_NAMES_DE_LOADER);

  private readonly wanted = signal(false);
  private readonly german = signal<readonly string[] | null>(null);
  private loading: Promise<boolean> | null = null;

  /** Whether the German names have arrived. */
  readonly loaded = computed(() => this.german() !== null);

  /** Normalised German search keys per dex id (index `id - 1`). */
  private readonly keys = computed(() => (this.german() ?? []).map((n) => localNameKeys(n)));

  constructor() {
    effect(() => {
      const needed = this.wanted() && (this.i18n.isGerman() || this.i18n.pending() === 'de');
      if (needed) untracked(() => void this.load());
    });
  }

  /** A view that shows Pokémon names calls this once; German names then load when needed. */
  use(): void {
    this.wanted.set(true);
  }

  /** Load the German list (once; a failure is retried on the next call). */
  load(): Promise<boolean> {
    if (this.german()) return Promise.resolve(true);
    return (this.loading ??= this.loader().then(
      (names) => {
        this.german.set(names);
        return true;
      },
      () => {
        this.loading = null;
        return false;
      },
    ));
  }

  /** The German name of a National Dex species while the UI is German, else `null`. */
  localName(id: number): string | null {
    if (!this.i18n.isGerman()) return null;
    return this.german()?.[id - 1] || null;
  }

  /**
   * The name to show for a Pokémon: German in the German UI when known, else the title-cased
   * PokéAPI slug ("mr-mime" → "Mr Mime"). Pass `id` only for a species' default form — forms
   * (ids above 10000) keep their English form name.
   */
  display(id: number, slug: string): string {
    return this.localName(id) ?? titleCase(slug);
  }

  /** Extra (normalised) search keys for a dex id — its German spellings once loaded. */
  searchKeys(id: number): readonly string[] {
    return this.keys()[id - 1] ?? [];
  }
}
