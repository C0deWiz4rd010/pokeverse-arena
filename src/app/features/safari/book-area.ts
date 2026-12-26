/** An area of the Safari book: everybody who lives there, as a picture or still as a shadow. */
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { spriteUrl } from '../../core/utils/dex';
import { speciesOf, waysOf } from '../../game/modes/safari/areas';
import { SAFARI_NAMES } from '../../game/modes/safari/names';
import type { SafariArea, SafariRegion } from '../../game/modes/safari/types';
import { SafariMeterComponent } from './meter';
import { REGION_LOOK } from './region-look';
import { SafariWords } from './safari-words';
import { SafariService } from './safari.service';
import { SafariWaySignComponent } from './way-sign';

@Component({
  selector: 'pv-safari-book-area',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent, RouterLink, SafariMeterComponent, SafariWaySignComponent],
  host: { '[style.--sky]': 'sky()' },
  templateUrl: './book-area.html',
  styleUrl: './book-area.scss',
})
export class SafariBookAreaComponent {
  private readonly safari = inject(SafariService);
  protected readonly words = inject(SafariWords);

  readonly area = input.required<SafariArea>();
  readonly region = input.required<SafariRegion>();

  protected readonly names = SAFARI_NAMES.way;
  protected readonly sprite = (id: number): string => spriteUrl(id);
  protected readonly sky = computed(() => REGION_LOOK[this.region().id][1]);
  protected readonly game = computed(() => this.words.game(this.area(), this.region()));
  protected readonly ways = computed(() => waysOf(this.area()));
  protected readonly isComplete = computed(() =>
    this.safari.meta().complete.includes(this.area().id),
  );
  /** In the order of the file: the most common on foot first, then what only the water has. */
  protected readonly species = computed(() => {
    const area = this.area();
    const caught = this.safari.meta().book[area.id] ?? [];
    return speciesOf(area).map((id) => ({
      id,
      caught: caught.includes(id),
      ways: waysOf(area).filter((way) => area.ways[way].some(([mon]) => mon === id)),
    }));
  });
  protected readonly have = computed(() => this.species().filter(({ caught }) => caught).length);
}
