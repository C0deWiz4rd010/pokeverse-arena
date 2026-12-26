/** A region of the Safari book: first the areas with a catch, then those still blank. */
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { spriteUrl } from '../../core/utils/dex';
import { speciesOf } from '../../game/modes/safari/areas';
import { ATLAS, countBook } from '../../game/modes/safari/atlas';
import type { SafariRegion } from '../../game/modes/safari/types';
import { bookParams, openedFrom } from './book-place';
import { SafariMeterComponent } from './meter';
import { REGION_LOOK } from './region-look';
import { SafariWords } from './safari-words';
import { SafariService } from './safari.service';

/** Pictures on the card of an area; the rest is a number. */
const SHOWN = 4;

@Component({
  selector: 'pv-safari-book-region',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent, RouterLink, SafariMeterComponent],
  host: { '[style.--sky]': 'sky()' },
  templateUrl: './book-region.html',
  styleUrl: './book-region.scss',
})
export class SafariBookRegionComponent {
  private readonly safari = inject(SafariService);
  private readonly words = inject(SafariWords);

  readonly region = input.required<SafariRegion>();

  protected readonly sprite = (id: number): string => spriteUrl(id);
  protected readonly fromHere = computed(() =>
    openedFrom({ region: this.region().id, area: null }),
  );
  protected readonly sky = computed(() => REGION_LOOK[this.region().id][1]);
  protected readonly name = computed(() => this.words.region(this.region().id));
  protected readonly all = computed(() => ATLAS[this.region().id]);
  protected readonly count = computed(
    () => countBook(this.safari.meta()).regions[this.region().id],
  );

  private readonly areas = computed(() => {
    const { id: region, areas } = this.region();
    const { book, complete } = this.safari.meta();
    return areas.map((area) => {
      const all = speciesOf(area);
      // Only who lives there: a newer file may have dropped a species that the save still has.
      const have = all.filter((id) => book[area.id]?.includes(id));
      return {
        id: area.id,
        name: this.words.area(area),
        params: bookParams({ region, area: area.id }),
        all: all.length,
        have: have.length,
        shown: have.slice(0, SHOWN),
        more: Math.max(0, have.length - SHOWN),
        complete: complete.includes(area.id),
      };
    });
  });
  protected readonly started = computed(() => this.areas().filter(({ have }) => have));
  protected readonly blank = computed(() => this.areas().filter(({ have }) => !have));
}
