import {
  Injectable,
  InjectionToken,
  Pipe,
  PipeTransform,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { I18nService } from '../i18n/i18n.service';
import { titleCase } from '../ui/format';
import { localNameKeys } from '../utils/search';

/** Where the generated names live (built by tools/gen-species-names.mjs). */
export const SPECIES_NAMES_DE_PATH = 'data/species-names-de.json';

/** Index `id - 1` holds National Dex #id: its German name ("" = none) and PokéAPI slug. */
export interface SpeciesNameList {
  readonly de: readonly string[];
  readonly slugs: readonly string[];
  /** German move names by PokéAPI slug. */
  readonly moves: Readonly<Record<string, string>>;
  /** German ability names by PokéAPI slug. */
  readonly abilities: Readonly<Record<string, string>>;
  /** German names of alternate forms by PokéAPI slug. */
  readonly forms?: Readonly<Record<string, string>>;
}

const isStrings = (x: unknown): x is string[] =>
  Array.isArray(x) && x.every((n) => typeof n === 'string');

/** Fetch and validate the German names. */
export async function fetchGermanSpeciesNames(): Promise<SpeciesNameList> {
  const base = typeof document !== 'undefined' ? document.baseURI : '/';
  const res = await fetch(new URL(SPECIES_NAMES_DE_PATH, base));
  if (!res.ok) throw new Error(`species names: HTTP ${res.status}`);
  const data = (await res.json()) as Partial<SpeciesNameList> | null;
  if (!isStrings(data?.de) || !isStrings(data.slugs) || !data.moves || !data.abilities) {
    throw new Error('species names: unexpected format');
  }
  const { de, slugs, moves, abilities, forms } = data;
  // Optional: a list cached from before the forms were named has none.
  return { de, slugs, moves, abilities, ...(forms && { forms }) };
}

/** Loads the German species-name list (swap it in specs). */
export const SPECIES_NAMES_DE_LOADER = new InjectionToken<() => Promise<SpeciesNameList>>(
  'SPECIES_NAMES_DE_LOADER',
  { providedIn: 'root', factory: () => fetchGermanSpeciesNames },
);

/**
 * Pokémon names for the active language. PokéAPI slugs ("charizard") stay the canonical ids for
 * routes and saves; in the German UI the views show "Glurak" and every name search matches it.
 * The app root creates this service; the list is fetched once, only while German is active or
 * loading — English users never download it. Until it arrives, or when it cannot be loaded
 * (offline on a first visit), every name falls back to English.
 *
 * Templates use {@link SpeciesNamePipe}: `{{ mon.name | pvSpecies }}`. Sentences need nothing
 * extra: `i18n.t('Go, Charizard!')` already says "Los, Glurak!".
 */
@Injectable({ providedIn: 'root' })
export class SpeciesNamesService {
  private readonly i18n = inject(I18nService);
  private readonly loader = inject(SPECIES_NAMES_DE_LOADER);

  private readonly list = signal<SpeciesNameList | null>(null);
  private loading: Promise<boolean> | null = null;

  /** Whether the German names have arrived. */
  readonly loaded = computed(() => this.list() !== null);

  private readonly bySlug = computed(() => {
    const list = this.list();
    const map = new Map<string, string>();
    list?.slugs.forEach((slug, i) => {
      const name = list.de[i];
      if (slug && name) map.set(slug, name);
    });
    for (const [slug, name] of Object.entries(list?.forms ?? {})) map.set(slug, name);
    return map;
  });

  /** Normalised German search keys per dex id (index `id - 1`). */
  private readonly keys = computed(() => (this.list()?.de ?? []).map((n) => localNameKeys(n)));

  /** Normalised German search keys of the alternate forms. */
  private readonly formKeys = computed(() =>
    Object.entries(this.list()?.forms ?? {}).map(
      ([slug, name]) => [slug, localNameKeys(name)] as const,
    ),
  );

  constructor() {
    effect(() => {
      const needed = this.i18n.isGerman() || this.i18n.pending() === 'de';
      if (needed) untracked(() => void this.load());
    });
  }

  /** Load the German list (once; a failure is retried on the next call). */
  load(): Promise<boolean> {
    if (this.list()) return Promise.resolve(true);
    return (this.loading ??= this.loader().then(
      (list) => {
        this.list.set(list);
        const byTitle = (names: Iterable<[string, string]>) =>
          new Map(Array.from(names, ([slug, name]) => [titleCase(slug), name]));
        this.i18n.setGameNames(
          byTitle([...Object.entries(list.abilities), ...this.bySlug()]),
          byTitle(Object.entries(list.moves)),
        );
        return true;
      },
      () => {
        this.loading = null;
        return false;
      },
    ));
  }

  /**
   * The name to show for a PokéAPI slug: "charizard" → "Glurak" in the German UI, else
   * title-cased ("mr-mime" → "Mr Mime"). Alternate forms without a German name stay English.
   */
  name(slug: string): string {
    return (this.i18n.isGerman() && this.bySlug().get(slug)) || titleCase(slug);
  }

  /** The name to show for a move slug: "flamethrower" → "Flammenwurf" / "Flamethrower". */
  move(slug: string): string {
    return (this.i18n.isGerman() && this.list()?.moves[slug]) || titleCase(slug);
  }

  /** Extra (normalised) search keys for a dex id — its German spellings once loaded. */
  searchKeys(id: number): readonly string[] {
    return this.keys()[id - 1] ?? [];
  }

  /** The slug of an exactly typed German name ("Glurak" → "charizard"), else `null`. */
  slugFor(query: string): string | null {
    const [plain] = localNameKeys(query);
    if (!plain) return null;
    const at = this.keys().findIndex((k) => k.includes(plain));
    if (at >= 0) return this.list()?.slugs[at] ?? null;
    return this.formKeys().find(([, k]) => k.includes(plain))?.[0] ?? null;
  }
}

/** `{{ 'mr-mime' | pvSpecies }}` → "Mr Mime" / "Pantimos". Takes the PokéAPI slug. */
@Pipe({ name: 'pvSpecies', pure: false })
export class SpeciesNamePipe implements PipeTransform {
  private readonly names = inject(SpeciesNamesService);

  transform(slug: string | null | undefined): string {
    return slug ? this.names.name(slug) : '';
  }
}

/** `{{ 'flamethrower' | pvMove }}` → "Flamethrower" / "Flammenwurf". Takes the PokéAPI slug. */
@Pipe({ name: 'pvMove', pure: false })
export class MoveNamePipe implements PipeTransform {
  private readonly names = inject(SpeciesNamesService);

  transform(slug: string | null | undefined): string {
    return slug ? this.names.move(slug) : '';
  }
}
