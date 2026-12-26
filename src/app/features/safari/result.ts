/** Back home: points, stars, the best catch, and what came from which area. */
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PluralPipe } from '../../core/i18n/i18n.pipes';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { PayoutLineComponent } from '../../core/ui/payout-line/payout-line';
import { spriteUrl } from '../../core/utils/dex';
import { speciesOf } from '../../game/modes/safari/areas';
import { SAFARI_NAMES } from '../../game/modes/safari/names';
import { stars, varietyOf } from '../../game/modes/safari/score';
import type { Catch, SafariState } from '../../game/modes/safari/types';
import { openedFrom } from './book-place';
import { SafariGlyphComponent } from './glyph';
import { KIT_LOOK } from './kit-look';
import { SafariService } from './safari.service';
import { SafariWords } from './safari-words';
import { SafariSceneComponent } from './scene';
import { SafariStarsComponent } from './stars';

const HEADINGS = [
  'Back from the expedition',
  'A good trip!',
  'A great trip!',
  'A dream expedition!',
] as const;

/** Input: `state` of a run that is over. Outputs: `again` (the same region), `back`. */
@Component({
  selector: 'pv-safari-result',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    PluralPipe,
    IconComponent,
    PayoutLineComponent,
    RouterLink,
    SafariGlyphComponent,
    SafariSceneComponent,
    SafariStarsComponent,
  ],
  templateUrl: './result.html',
  styleUrl: './result.scss',
})
export class SafariResultComponent {
  protected readonly safari = inject(SafariService);
  protected readonly words = inject(SafariWords);

  readonly state = input.required<SafariState>();
  readonly again = output<void>();
  readonly back = output<void>();

  protected readonly fromHere = openedFrom(null);
  protected readonly names = SAFARI_NAMES.kit;
  protected readonly look = KIT_LOOK;
  protected readonly sprite = (id: number): string => spriteUrl(id);
  protected readonly isDaily = computed(() => this.safari.run()?.day !== undefined);
  /** A daily run without a point pays nothing, which the card did not say. */
  protected readonly isUnpaid = computed(() => this.isDaily() && !this.state().banked);
  protected readonly regionName = computed(() => this.words.region(this.state().region));
  protected readonly count = computed(() => stars(this.state().banked));
  protected readonly starRow = computed(() => '★'.repeat(this.count()).padEnd(3, '☆'));
  protected readonly heading = computed(() => HEADINGS[this.count()]!);
  protected readonly variety = computed(() => varietyOf(this.state().done));
  protected readonly best = computed(() =>
    this.state().done.reduce<Catch | null>((top, one) => (top && top.p >= one.p ? top : one), null),
  );

  /** Why the backpack brought less at the end; after a reload only the general sentence is left. */
  protected readonly halved = computed(() => {
    const { halved } = this.safari.news();
    const { last } = this.state();
    if (halved !== null) return halved > 0 ? { points: halved } : null;
    // The run ended by itself, on the last step.
    return last && ['caught', 'missed', 'fled'].includes(last.t) ? { points: null } : null;
  });

  /** The catches by area, with the state of the Safari book there. */
  protected readonly places = computed(() => {
    const { done } = this.state();
    const { book } = this.safari.meta();
    const { found } = this.safari.news();
    const region = this.safari.region();
    return [...new Set(done.map(({ a }) => a))].map((id) => {
      const area = region?.areas.find((one) => one.id === id);
      const species = [...new Set(done.filter(({ a }) => a === id).map((one) => one.id))];
      return {
        id,
        name: area ? this.words.area(area) : this.regionName(),
        have: book[id]?.length ?? 0,
        all: area ? speciesOf(area).length : 0,
        complete: this.safari.meta().complete.includes(id),
        species: species.map((mon) => ({
          id: mon,
          times: done.filter((one) => one.a === id && one.id === mon).length,
          isNew: found.has(`${id}:${mon}`),
        })),
      };
    });
  });
}
