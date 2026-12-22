import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { PageHeaderComponent } from '../../core/ui/page-header/page-header';
import { TypeBadgeComponent } from '../../core/ui/type-badge/type-badge';
import { StatBarComponent } from '../../core/ui/stat-bar/stat-bar';
import { IconComponent } from '../../core/ui/icon/icon';
import { ToastService } from '../../core/ui/toast/toast.service';
import { CryService } from '../../core/audio/cry.service';
import { SPRITE_BASE, officialArtwork } from '../../core/api/pokeapi-endpoints';
import { titleCase } from '../../core/ui/format';
import { PokedexService } from '../pokedex/pokedex.service';
import { FusionService, type SavedFusion } from './fusion.service';
import { dailyFusionPair, spliceName } from '../../game/fusion/fusion';
import { dailySeed } from '../../core/utils/rng';
import { searchDexEntries } from '../../core/utils/search';
import type { PokedexEntry } from '../../core/models/pokemon.model';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { I18nService } from '../../core/i18n/i18n.service';
import { LocaleNumberPipe } from '../../core/i18n/i18n.pipes';
import { SpeciesNamePipe, SpeciesNamesService } from '../../core/api/species-names';

const REDUCED_MOTION =
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** How long the DNA-merge staging runs before the fused form is revealed. */
const MERGE_MS = 950;

type Slot = 'head' | 'body';

/**
 * ⚗️ Fusion Lab — pick a head and a body donor, splice them into a brand-new
 * Pokémon with a blended name, typing, stats and palette, then keep the best
 * ones in a persistent Fusion Dex. Fusions are deterministic and shareable
 * via `?head=&body=` links.
 */
@Component({
  selector: 'pv-fusion',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    SpeciesNamePipe,
    LocaleNumberPipe,
    PageHeaderComponent,
    TypeBadgeComponent,
    StatBarComponent,
    IconComponent,
  ],
  templateUrl: './fusion.html',
  styleUrl: './fusion.scss',
})
export class FusionComponent {
  protected readonly lab = inject(FusionService);
  protected readonly dex = inject(PokedexService);
  private readonly toasts = inject(ToastService);
  private readonly cries = inject(CryService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly i18n = inject(I18nService);
  private readonly speciesNames = inject(SpeciesNamesService);

  /** Which picker dropdown is open, and its live query text. */
  protected readonly activeSlot = signal<Slot | null>(null);
  protected readonly headQuery = signal('');
  protected readonly bodyQuery = signal('');

  /** 'idle' → 'merging' (DNA staging) → 'done' (fused form revealed). */
  protected readonly phase = signal<'idle' | 'merging' | 'done'>('idle');
  private mergeTimer: ReturnType<typeof setTimeout> | null = null;
  private lastCode: string | null = null;

  protected readonly fusion = this.lab.fusion;

  /** Today's Lab Special — the same seeded pair for every trainer. The name
   *  preview is spliced from the dex index alone, no fetches needed. */
  protected readonly special = computed(() => {
    const { head, body } = dailyFusionPair(dailySeed('fusion'));
    const h = this.dex.entryById(head);
    const b = this.dex.entryById(body);
    if (!h || !b) return null;
    return {
      head,
      body,
      headName: this.speciesNames.name(h.name),
      bodyName: this.speciesNames.name(b.name),
      name: spliceName(h.name, b.name),
      active: this.lab.headId() === head && this.lab.bodyId() === body,
    };
  });

  protected loadSpecial(): void {
    const s = this.special();
    if (!s) return;
    void this.lab.setPair(s.head, s.body);
  }

  protected readonly headArt = computed(() => {
    const id = this.lab.headId();
    return id ? officialArtwork(id) : null;
  });
  protected readonly bodyArt = computed(() => {
    const id = this.lab.bodyId();
    return id ? officialArtwork(id) : null;
  });

  /** The fused visual: body silhouette re-tinted toward the head's palette. */
  protected readonly fusedFilter = computed(() => {
    const f = this.fusion();
    if (!f) return 'none';
    return `hue-rotate(${f.hueShift}deg) saturate(1.08)`;
  });

  protected readonly statRows = computed(() => {
    const f = this.fusion();
    if (!f) return [];
    return [
      { label: 'HP', value: f.stats.hp },
      { label: 'Attack', value: f.stats.attack },
      { label: 'Defense', value: f.stats.defense },
      { label: 'Sp. Atk', value: f.stats['special-attack'] },
      { label: 'Sp. Def', value: f.stats['special-defense'] },
      { label: 'Speed', value: f.stats.speed },
    ];
  });

  constructor() {
    void this.dex.ensureLoaded();

    // Deep link: /fusion?head=6&body=150 restores a shared fusion; a lone
    // `head` (e.g. the detail page's "Fuse" button) pre-fills just that slot.
    const params = this.route.snapshot.queryParamMap;
    const head = Number(params.get('head'));
    const body = Number(params.get('body'));
    if (head > 0) void this.lab.setSlot('head', head);
    if (body > 0) void this.lab.setSlot('body', body);

    // Keep the picker inputs mirroring whatever is actually loaded (deep
    // links, swaps, gallery loads) — unless the user is typing in that box.
    effect(() => {
      const h = this.lab.head();
      if (h && this.activeSlot() !== 'head') this.headQuery.set(this.speciesNames.name(h.name));
    });
    effect(() => {
      const b = this.lab.body();
      if (b && this.activeSlot() !== 'body') this.bodyQuery.set(this.speciesNames.name(b.name));
    });

    // Stage the merge animation whenever a *new* pair finishes loading,
    // and mirror the pair into the URL so every fusion is shareable.
    effect(() => {
      const f = this.fusion();
      if (!f || f.code === this.lastCode) return;
      this.lastCode = f.code;
      this.syncUrl();
      this.playMerge();
    });

    this.destroyRef.onDestroy(() => {
      if (this.mergeTimer) clearTimeout(this.mergeTimer);
    });
  }

  /* ------------------------------------------------------------- pickers */

  /** Suggestions per slot, computed once per query change (not per change detection). */
  protected readonly headSuggestions = computed(() => this.match(this.headQuery()));
  protected readonly bodySuggestions = computed(() => this.match(this.bodyQuery()));
  /** Keyboard-highlighted option per slot (-1 = none) for the combobox pattern. */
  protected readonly headActive = signal(-1);
  protected readonly bodyActive = signal(-1);

  protected suggestions(slot: Slot): PokedexEntry[] {
    return slot === 'head' ? this.headSuggestions() : this.bodySuggestions();
  }

  protected activeIndex(slot: Slot): number {
    return slot === 'head' ? this.headActive() : this.bodyActive();
  }

  /** Whether a slot's listbox is open (drives `aria-expanded`). */
  protected expanded(slot: Slot): boolean {
    return this.activeSlot() === slot && this.suggestions(slot).length > 0;
  }

  /** The id of the highlighted option (for `aria-activedescendant`). */
  protected activeOptionId(slot: Slot): string | null {
    const i = this.activeIndex(slot);
    return this.expanded(slot) && i >= 0 ? `${slot}-option-${i}` : null;
  }

  /**
   * Combobox keys: ↓/↑ move through the suggestions (wrapping), Enter picks the highlighted
   * one (or the first), Escape closes the list.
   */
  protected onKeydown(slot: Slot, event: KeyboardEvent): void {
    const list = this.suggestions(slot);
    const active = slot === 'head' ? this.headActive : this.bodyActive;
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        if (!list.length) return;
        event.preventDefault();
        this.activeSlot.set(slot);
        const step = event.key === 'ArrowDown' ? 1 : -1;
        const cur = active();
        const next = cur < 0 ? (step > 0 ? 0 : list.length - 1) : cur + step;
        active.set((next + list.length) % list.length);
        break;
      }
      case 'Enter': {
        if (!list.length || this.activeSlot() !== slot) return;
        event.preventDefault();
        const entry = list[Math.max(0, active())] ?? list[0]!;
        this.pick(slot, entry);
        break;
      }
      case 'Escape':
        if (this.activeSlot() === slot) {
          event.preventDefault();
          this.activeSlot.set(null);
          active.set(-1);
        }
        break;
    }
  }

  private match(query: string): PokedexEntry[] {
    return searchDexEntries(this.dex.entries(), query, 8, (e) =>
      this.speciesNames.searchKeys(e.id),
    );
  }

  protected abilityName(slug: string): string {
    return titleCase(slug);
  }

  protected sprite(id: number): string {
    return `${SPRITE_BASE}/pokemon/${id}.png`;
  }

  protected onQuery(slot: Slot, event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    (slot === 'head' ? this.headQuery : this.bodyQuery).set(value);
    (slot === 'head' ? this.headActive : this.bodyActive).set(-1);
    this.activeSlot.set(slot);
  }

  protected pick(slot: Slot, entry: PokedexEntry): void {
    (slot === 'head' ? this.headQuery : this.bodyQuery).set(this.speciesNames.name(entry.name));
    (slot === 'head' ? this.headActive : this.bodyActive).set(-1);
    this.activeSlot.set(null);
    void this.lab.setSlot(slot, entry.id);
  }

  protected closeSuggestions(): void {
    // Delayed so a click on a suggestion lands before the list unmounts.
    setTimeout(() => this.activeSlot.set(null), 120);
  }

  protected randomize(slot: Slot): void {
    const other = slot === 'head' ? this.lab.bodyId() : this.lab.headId();
    const id = this.lab.randomId(other);
    const entry = this.dex.entryById(id);
    (slot === 'head' ? this.headQuery : this.bodyQuery).set(
      entry ? this.speciesNames.name(entry.name) : `#${id}`,
    );
    void this.lab.setSlot(slot, id);
  }

  protected surprise(): void {
    this.randomize('head');
    this.randomize('body');
  }

  protected swap(): void {
    if (this.lab.loading()) return;
    const hq = this.headQuery();
    this.headQuery.set(this.bodyQuery());
    this.bodyQuery.set(hq);
    this.lab.swap();
  }

  /* ------------------------------------------------------------- actions */

  /** Chimera cry: the head's voice, answered by the body's, pitched up. */
  protected playCry(): void {
    if (this.cries.muted()) return;
    const head = this.lab.headId();
    const body = this.lab.bodyId();
    if (!head || !body) return;
    this.cries.playPair(head, body);
  }

  protected async share(): Promise<void> {
    const f = this.fusion();
    // Never share while a donor is loading or after a failed load (the ids could mismatch).
    if (!f || !this.lab.ready()) return;
    const tree = this.router.createUrlTree(['/fusion'], {
      queryParams: { head: this.lab.headId(), body: this.lab.bodyId() },
    });
    // Hash routing (GitHub Pages): the app path lives after the '#'.
    const url = `${location.href.split('#')[0]}#${this.router.serializeUrl(tree)}`;
    const text = `⚗️ ${f.name} (#${f.code}) — ${f.types.map((t) => this.i18n.t(titleCase(t))).join(' / ')} · BST ${f.bst}\n${url}`;
    try {
      await navigator.clipboard.writeText(text);
      this.toasts.show({
        title: 'Fusion copied',
        text: 'Share link is on your clipboard.',
        icon: 'copy',
        kind: 'info',
      });
    } catch {
      this.toasts.show({ title: 'Could not copy', text, icon: 'triangle-alert', kind: 'info' });
    }
  }

  protected toggleSave(): void {
    if (!this.lab.ready()) return;
    const wasSaved = this.lab.isSaved();
    this.lab.toggleSaved();
    const f = this.fusion();
    if (!wasSaved && f) {
      this.toasts.show({
        title: `${f.name} registered!`,
        text: 'Added to your Fusion Dex.',
        icon: 'flask-conical',
        kind: 'achievement',
      });
    }
  }

  protected loadSaved(entry: SavedFusion): void {
    const head = this.dex.entryById(entry.headId);
    const body = this.dex.entryById(entry.bodyId);
    this.headQuery.set(head ? this.speciesNames.name(head.name) : `#${entry.headId}`);
    this.bodyQuery.set(body ? this.speciesNames.name(body.name) : `#${entry.bodyId}`);
    void this.lab.setPair(entry.headId, entry.bodyId);
    if (typeof scrollTo === 'function')
      scrollTo({ top: 0, behavior: REDUCED_MOTION ? 'auto' : 'smooth' });
  }

  protected removeSaved(code: string): void {
    this.lab.remove(code);
  }

  protected savedFilter(entry: SavedFusion): string {
    return `hue-rotate(${entry.hueShift}deg) saturate(1.08)`;
  }

  /* ------------------------------------------------------------- private */

  private playMerge(): void {
    if (this.mergeTimer) clearTimeout(this.mergeTimer);
    if (REDUCED_MOTION) {
      this.phase.set('done');
      return;
    }
    this.phase.set('merging');
    this.mergeTimer = setTimeout(() => this.phase.set('done'), MERGE_MS);
  }

  private syncUrl(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { head: this.lab.headId(), body: this.lab.bodyId() },
      replaceUrl: true,
    });
  }
}
