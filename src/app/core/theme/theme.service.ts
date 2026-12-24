import { Injectable, computed, inject, signal } from '@angular/core';
import { SHOP_OWNED_KEY, accentItem, ownsItem, readOwned } from '../../game/shop/owned';
import { asOneOf } from '../storage/guards';
import { SaveService } from '../storage/save.service';

export interface AccentTheme {
  readonly id: string;
  readonly name: string;
  /** Primary accent (buttons, focus, highlights). */
  readonly accent: string;
  /** Secondary accent (gradient partner). */
  readonly accent2: string;
  /** Tertiary accent (eyebrows, sparks). */
  readonly accent3: string;
  /** Sold in the coin shop: only a player who bought it can wear it. */
  readonly shop?: true;
}

/** Curated accent palettes — all light enough for dark-navy button text. */
export const ACCENT_THEMES: readonly AccentTheme[] = [
  { id: 'aurora', name: 'Aurora', accent: '#6ce0ff', accent2: '#c46bff', accent3: '#ffd166' },
  { id: 'ember', name: 'Ember', accent: '#ff9d55', accent2: '#ff5d73', accent3: '#ffd166' },
  { id: 'verdant', name: 'Verdant', accent: '#56e39f', accent2: '#6ce0ff', accent3: '#d9f99d' },
  { id: 'sakura', name: 'Sakura', accent: '#ec8fe6', accent2: '#c46bff', accent3: '#ffd166' },
  { id: 'solar', name: 'Solar', accent: '#ffd166', accent2: '#ff9d55', accent3: '#6ce0ff' },
  {
    id: 'lagoon',
    name: 'Lagoon',
    accent: '#4fe3d0',
    accent2: '#6aa9ff',
    accent3: '#c9ff9d',
    shop: true,
  },
  {
    id: 'meadow',
    name: 'Meadow',
    accent: '#b9e86b',
    accent2: '#56e39f',
    accent3: '#ffd166',
    shop: true,
  },
  {
    id: 'peach',
    name: 'Peach',
    accent: '#ffb59e',
    accent2: '#ff8fa3',
    accent3: '#ffe0b8',
    shop: true,
  },
  {
    id: 'orchid',
    name: 'Orchid',
    accent: '#c9a6ff',
    accent2: '#ff8ad1',
    accent3: '#9be7ff',
    shop: true,
  },
  {
    id: 'moonlight',
    name: 'Moonlight',
    accent: '#d7def5',
    accent2: '#a9b4e8',
    accent3: '#ffe9a8',
    shop: true,
  },
];

/** Worn when nothing (allowed) was chosen, and after "Take off" in the coin shop. */
export const DEFAULT_THEME = 'aurora';

const KEY = 'theme:accent';

/**
 * Applies the chosen accent palette by overriding the `--accent*` design
 * tokens on `<html>` — every component picks it up for free. Persisted; the
 * app shell injects this service so the saved palette applies at startup.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly save = inject(SaveService);

  private readonly owned = signal(readOwned(this.save));
  /** The stored choice. It survives a reset, so it may be a palette that is no longer owned. */
  private readonly chosen = signal<string>(
    this.save.read(KEY, DEFAULT_THEME, asOneOf(ACCENT_THEMES.map((t) => t.id))),
  );
  readonly themes = ACCENT_THEMES;
  /** The palettes the player may wear: the free ones and those bought in the coin shop. */
  readonly choices = computed<readonly AccentTheme[]>(() =>
    ACCENT_THEMES.filter((t) => !t.shop || ownsItem(this.owned(), accentItem(t.id))),
  );
  readonly current = computed<AccentTheme>(
    () => this.choices().find((t) => t.id === this.chosen()) ?? ACCENT_THEMES[0]!,
  );
  readonly themeId = computed(() => this.current().id);
  /** Tried on in the coin shop: shown instead of the worn palette, and never saved. */
  private readonly previewed = signal<AccentTheme | null>(null);
  readonly previewId = computed(() => this.previewed()?.id ?? null);

  constructor() {
    this.paint();
    this.save.onExternalChange(SHOP_OWNED_KEY, () => this.refreshOwned());
  }

  /** Read the purchases again, after buying something here or in another tab. */
  refreshOwned(): void {
    this.owned.set(readOwned(this.save));
    // What was tried on and is owned now needs no preview: the shop offers to wear it instead.
    if (this.choices().some((t) => t.id === this.previewId())) this.previewed.set(null);
    this.paint();
  }

  /** Try palette `id` on without saving it; `null` shows the worn one again. */
  preview(id: string | null): void {
    this.previewed.set(ACCENT_THEMES.find((t) => t.id === id) ?? null);
    this.paint();
  }

  /** Wear palette `id`; unknown ones and ones that were not bought are refused. */
  setTheme(id: string): void {
    if (!this.choices().some((t) => t.id === id)) return;
    this.chosen.set(id);
    this.save.write(KEY, id);
    this.previewed.set(null);
    this.paint();
  }

  private paint(): void {
    const theme = this.previewed() ?? this.current();
    const root = document.documentElement.style;
    if (theme.id === DEFAULT_THEME) {
      // Default palette lives in theme.scss — drop the overrides entirely.
      root.removeProperty('--accent');
      root.removeProperty('--accent-2');
      root.removeProperty('--accent-3');
      return;
    }
    root.setProperty('--accent', theme.accent);
    root.setProperty('--accent-2', theme.accent2);
    root.setProperty('--accent-3', theme.accent3);
  }
}
