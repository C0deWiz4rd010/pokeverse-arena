/**
 * The Safari book: every species caught, where it was caught. It leafs from the regions to the areas
 * of one and to the species of an area. This is the cover and the frame around the pages.
 */
import { Location } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { isRecord } from '../../core/storage/guards';
import { IconComponent } from '../../core/ui/icon/icon';
import { SpinnerComponent } from '../../core/ui/spinner/spinner';
import { spriteUrl } from '../../core/utils/dex';
import { SAFARI_REGIONS } from '../../game/modes/safari/areas';
import { ATLAS, ATLAS_AREAS, ATLAS_SPECIES, countBook } from '../../game/modes/safari/atlas';
import { SafariBookAreaComponent } from './book-area';
import { bookParams, isOpenedFrom, openedFrom, type BookPlace } from './book-place';
import { SafariBookRegionComponent } from './book-region';
import { SafariMeterComponent } from './meter';
import { REGION_LOOK } from './region-look';
import { SafariWords } from './safari-words';
import { SafariService } from './safari.service';

/** Input: `place` = the open page of the book. The address changes it, see book-place.ts. */
@Component({
  selector: 'pv-safari-book',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IconComponent,
    RouterLink,
    SpinnerComponent,
    SafariBookAreaComponent,
    SafariBookRegionComponent,
    SafariMeterComponent,
  ],
  // Set here and not in the stylesheet, so the path follows the base of the app.
  host: { '[style.--range]': "'url(rpg/backdrops/mountains.png)'" },
  templateUrl: './book.html',
  styleUrl: './book.scss',
})
export class SafariBookComponent {
  protected readonly safari = inject(SafariService);
  protected readonly words = inject(SafariWords);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  readonly place = input.required<BookPlace>();

  protected readonly fromCover = openedFrom({ region: null, area: null });
  protected readonly total = { species: ATLAS_SPECIES, areas: ATLAS_AREAS };
  protected readonly counts = computed(() => countBook(this.safari.meta()));
  protected readonly regions = computed(() =>
    SAFARI_REGIONS.map((id) => ({
      id,
      name: this.words.region(id),
      sprite: spriteUrl(REGION_LOOK[id][0]),
      sky: REGION_LOOK[id][1],
      params: bookParams({ region: id, area: null }),
      all: ATLAS[id],
      ...this.counts().regions[id],
    })),
  );
  /** The file of the open region, once it is there with the names of the species. */
  protected readonly region = computed(() => {
    const { region } = this.place();
    return region && this.safari.traits().length ? this.safari.regionData(region) : null;
  });
  protected readonly area = computed(
    () => this.region()?.areas.find(({ id }) => id === this.place().area) ?? null,
  );
  protected readonly isLost = computed(() => {
    const { region } = this.place();
    return region !== null && this.safari.isMissing(region);
  });

  /** The place before this one: going back, the focus returns to the entry that was opened. */
  private came: BookPlace | null = null;
  private focused: BookPlace | null = null;

  constructor() {
    effect(() => {
      const { region } = this.place();
      if (region) untracked(() => void this.safari.openRegion(region));
    });
    afterRenderEffect(() => {
      const place = this.place();
      const isThere = !place.region || this.region() !== null || this.isLost();
      if (!isThere || this.focused === place) return;
      this.came = this.focused;
      this.focused = place;
      this.moveFocus(place);
    });
  }

  private moveFocus({ region, area }: BookPlace): void {
    const from = this.came;
    const left =
      from?.area && !area && from.region === region
        ? `[data-area="${from.area}"]`
        : from?.region && !region
          ? `[data-book="${from.region}"]`
          : null;
    const entry = left && this.host.querySelector<HTMLElement>(left);
    // With the browser's own back button the router brings the old position back afterwards.
    if (entry) entry.focus();
    else this.host.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
  }

  /** The pressed button is gone meanwhile: the heading waits, and what comes gets the focus again. */
  protected retry(): void {
    const { region } = this.place();
    if (!region) return;
    this.host.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
    this.focused = null;
    void this.safari.openRegion(region);
  }

  /**
   * One level up, or out of the book. That is a step back in the history, unless the page was
   * opened in another way: then the place above takes its entry.
   */
  protected back(): void {
    const { region, area } = this.place();
    const up = area ? { region, area: null } : region ? { region: null, area: null } : null;
    const state = this.location.getState();
    if (isOpenedFrom(state, up)) return this.location.back();
    // Going up, the entry that gets the focus scrolls into view; the top would come after it.
    void this.router.navigate([], {
      queryParams: bookParams(up),
      queryParamsHandling: 'merge',
      scroll: 'manual',
      replaceUrl: true,
      // What lies before it stays the same.
      state: isRecord(state) ? state : undefined,
    });
  }
}
