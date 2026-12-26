import { I18nService } from '../../core/i18n/i18n.service';
import { ModalDirective } from '../../core/ui/modal/modal';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { IconComponent } from '../../core/ui/icon/icon';
import type { IconName } from '../../core/ui/icon/icons.data';
import { RecentPokemonService } from '../../core/recent/recent-pokemon.service';
import { titleCase } from '../../core/ui/format';
import { SpeciesNamesService } from '../../core/api/species-names';
import { dailySeed } from '../../core/utils/rng';
import { APP_PAGES } from '../../core/pages/app-pages';
import { PAGE_DETAILS } from '../../core/pages/page-details';
import { randomDexId, spriteUrl } from '../../core/utils/dex';
import { searchDexEntries } from '../../core/utils/search';
import { CollectionService } from '../../core/collection/collection.service';
import { dailyFusionPair } from '../../game/fusion/fusion';
import { PokedexService } from '../pokedex/pokedex.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';

/** One executable row in the palette (page link, action or Pokémon hit). */
interface PaletteItem {
  readonly key: string;
  readonly label: string;
  readonly hint?: string;
  readonly icon?: IconName;
  readonly sprite?: string;
  readonly run: () => void;
}

interface PaletteGroup {
  readonly title: string;
  readonly items: PaletteItem[];
}

/** Every page from the shared registry (one list for nav, Home and palette). */
const PAGES = APP_PAGES.map((p) => ({ ...p, keywords: PAGE_DETAILS[p.path]?.keywords ?? '' }));

const MAX_POKEMON_HITS = 8;

/**
 * Global ⌘K / Ctrl+K command palette: jump to any page, run quick actions or
 * fuzzy-find a Pokémon by name/number. Opened by the shell (`open` input);
 * fully keyboard-driven (arrows + Enter, Escape closes).
 */
@Component({
  selector: 'pv-command-palette',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent, ModalDirective],
  templateUrl: './command-palette.html',
  styleUrl: './command-palette.scss',
})
export class CommandPaletteComponent {
  private readonly router = inject(Router);
  private readonly dex = inject(PokedexService);
  private readonly recent = inject(RecentPokemonService);
  private readonly i18n = inject(I18nService);
  private readonly collection = inject(CollectionService);
  private readonly species = inject(SpeciesNamesService);

  readonly open = input.required<boolean>();
  readonly closed = output<void>();

  protected readonly query = signal('');
  protected readonly selected = signal(0);
  private readonly inputEl = viewChild<ElementRef<HTMLInputElement>>('queryInput');

  constructor() {
    effect(() => {
      if (!this.open()) return;
      // Fresh state each time it opens; warm the dex index for Pokémon search.
      this.query.set('');
      this.selected.set(0);
      void this.dex.ensureLoaded();
      // Catches made in any mode since the last opening show up in the hits.
      this.collection.refresh();
      setTimeout(() => this.inputEl()?.nativeElement.focus());
    });
  }

  protected readonly groups = computed<PaletteGroup[]>(() => {
    const q = this.query().trim().toLowerCase();
    const groups: PaletteGroup[] = [];

    if (!q && this.recent.list().length) {
      groups.push({
        title: 'Recent',
        items: this.recent.list().map((r) => ({
          key: 'recent:' + r.id,
          label: this.species.name(r.name),
          hint: '#' + r.id,
          sprite: spriteUrl(r.id),
          run: () => void this.router.navigate(['/pokemon', r.id]),
        })),
      });
    }

    // Whoever types the name of a page means that page, not one that has the word in its search words.
    const isNamed = (p: (typeof PAGES)[number]) =>
      [p.title, p.navLabel].some((name) =>
        [name, this.i18n.t(name)].some((text) => text.toLowerCase().includes(q)),
      );
    const isAbout = (p: (typeof PAGES)[number]) =>
      p.keywords.includes(q) || this.i18n.t(p.keywords).includes(q);
    const named = PAGES.filter(isNamed);
    const about = PAGES.filter((p) => !named.includes(p) && isAbout(p));
    const pages = [...named, ...about].map<PaletteItem>((p) => ({
      key: 'page:' + p.path,
      label: p.title,
      hint: p.hint,
      icon: p.icon,
      run: () => void this.router.navigateByUrl(p.path),
    }));
    if (pages.length) groups.push({ title: 'Go to', items: pages });

    const actions = this.actionItems().filter(
      (a) =>
        !q || a.label.toLowerCase().includes(q) || this.i18n.t(a.label).toLowerCase().includes(q),
    );
    if (actions.length) groups.push({ title: 'Actions', items: actions });

    if (q.length >= 2) {
      const hits = this.searchPokemon(q);
      if (hits.length) groups.push({ title: 'Pokémon', items: hits });
    }
    return groups;
  });

  /** Groups flattened in render order — what the arrow keys walk over. */
  protected readonly flat = computed<PaletteItem[]>(() => this.groups().flatMap((g) => g.items));

  protected indexOf(item: PaletteItem): number {
    return this.flat().indexOf(item);
  }

  private actionItems(): PaletteItem[] {
    return [
      {
        key: 'act:daily',
        label: 'Fight the Daily Challenge',
        hint: 'Seeded battle of the day',
        icon: 'flame',
        run: () => void this.router.navigate(['/battle'], { queryParams: { daily: '1' } }),
      },
      {
        key: 'act:random',
        label: 'Surprise me — random Pokémon',
        hint: 'Opens a random detail page',
        icon: 'dices',
        run: () => void this.router.navigate(['/pokemon', randomDexId()]),
      },
      {
        key: 'act:showdown',
        label: 'Play Stat Showdown',
        hint: 'Higher-or-lower stat duel',
        icon: 'dices',
        run: () => void this.router.navigateByUrl('/showdown'),
      },
      {
        key: 'act:special',
        label: "Splice today's Lab Special",
        hint: 'The seeded fusion of the day',
        icon: 'wand-sparkles',
        run: () => {
          const { head, body } = dailyFusionPair(dailySeed('fusion'));
          void this.router.navigate(['/fusion'], { queryParams: { head, body } });
        },
      },
      {
        key: 'act:fuse',
        label: 'Fuse two random Pokémon',
        hint: 'A surprise trip to the Fusion Lab',
        icon: 'dna',
        run: () =>
          void this.router.navigate(['/fusion'], {
            queryParams: { head: randomDexId(), body: randomDexId() },
          }),
      },
      {
        key: 'act:shiny',
        label: this.dex.shiny() ? 'Disable shiny sprites' : 'Enable shiny sprites',
        hint: 'Pokédex artwork mode',
        icon: 'sparkles',
        run: () => this.dex.toggleShiny(),
      },
      {
        key: 'act:favs',
        label: 'Show my favorites',
        hint: 'Pokédex filtered to ♥',
        icon: 'heart',
        run: () => void this.router.navigate(['/pokedex'], { queryParams: { fav: '1' } }),
      },
    ];
  }

  /** Pokémon hits through the shared search ("mr mime", "#25", "tapu koko" …). */
  private searchPokemon(q: string): PaletteItem[] {
    const caught = this.collection.caught();
    return searchDexEntries(this.dex.entries(), q, MAX_POKEMON_HITS, (e) =>
      this.species.searchKeys(e.id),
    ).map((e) => ({
      key: 'mon:' + e.id,
      label: this.species.name(e.name),
      hint:
        '#' +
        e.id +
        (e.types.length ? ' · ' + e.types.map((t) => this.i18n.t(titleCase(t))).join(' / ') : '') +
        (caught.has(e.id) ? ' · ✓' : ''),
      sprite: spriteUrl(e.id),
      run: () => void this.router.navigate(['/pokemon', e.id]),
    }));
  }

  /* ------------------------------------------------------------ events */

  protected onInput(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
    this.selected.set(0);
  }

  protected onKeydown(event: KeyboardEvent): void {
    const items = this.flat();
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        this.move(1, items.length);
        break;
      case 'ArrowUp':
        event.preventDefault();
        this.move(-1, items.length);
        break;
      case 'Enter':
        event.preventDefault();
        this.execute(items[this.selected()]);
        break;
      case 'Escape':
        event.preventDefault();
        this.close();
        break;
    }
  }

  private move(step: number, len: number): void {
    if (!len) return;
    const next = (this.selected() + step + len) % len;
    this.selected.set(next);
    document.getElementById('cmd-opt-' + next)?.scrollIntoView({ block: 'nearest' });
  }

  protected execute(item: PaletteItem | undefined): void {
    if (!item) return;
    this.close();
    item.run();
  }

  protected hover(item: PaletteItem): void {
    const i = this.indexOf(item);
    if (i >= 0) this.selected.set(i);
  }

  protected onBackdrop(event: MouseEvent): void {
    // Only a click on the dimmed backdrop itself dismisses — not one inside the panel.
    if (event.target === event.currentTarget) this.close();
  }

  protected close(): void {
    this.closed.emit();
  }
}
