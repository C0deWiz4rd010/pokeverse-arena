/** At camp, where nothing can happen: the three areas to choose from, and the way out. */
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { waysOf } from '../../game/modes/safari/areas';
import type { AreaTrio } from '../../game/modes/safari/areas';
import { SAFARI_NAMES } from '../../game/modes/safari/names';
import type { SafariState, Way } from '../../game/modes/safari/types';
import { SafariGlyphComponent } from './glyph';
import { SafariService } from './safari.service';
import { SafariWords } from './safari-words';
import { SafariSceneComponent } from './scene';
import { SafariSightListComponent } from './sight-list';
import { sightsAhead, sightsOf } from './sights';
import { SafariStarsComponent } from './stars';
import { SafariValuesComponent } from './values';
import { SafariWayPickerComponent } from './way-picker';

type Index = 0 | 1 | 2;

/** An area, and the way on it when only another place is wanted. */
export interface PlaceChoice {
  readonly i: Index;
  readonly way?: Way;
}

/**
 * Inputs: `state` (at camp); `areas` of the run. Outputs: `choose`; `setOff` = back to the trail,
 * without a step; `finish` = end the run (the page asks first).
 */
@Component({
  selector: 'pv-safari-camp',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IconComponent,
    SafariGlyphComponent,
    SafariSceneComponent,
    SafariSightListComponent,
    SafariStarsComponent,
    SafariValuesComponent,
    SafariWayPickerComponent,
  ],
  templateUrl: './camp.html',
  styleUrl: './camp.scss',
})
export class SafariCampComponent {
  private readonly safari = inject(SafariService);
  private readonly i18n = inject(I18nService);
  protected readonly words = inject(SafariWords);

  readonly state = input.required<SafariState>();
  readonly areas = input.required<AreaTrio>();
  readonly choose = output<PlaceChoice>();
  readonly setOff = output<void>();
  readonly finish = output<void>();

  protected readonly fresh = computed(() => !this.state().walks);
  protected readonly regionName = computed(() => this.words.region(this.state().region));
  protected readonly cards = computed(() => {
    const state = this.state();
    return this.areas().map((area, at) => {
      const i = at as Index;
      const ways = waysOf(area);
      // The same rule as when the area is chosen: the way stays if there is one.
      const way = ways.includes(state.way) ? state.way : ways[0]!;
      return {
        i,
        area,
        way,
        name: this.words.area(area),
        game: this.words.game(area),
        chosen: state.at === i,
        ...sightsOf(area, way, state, this.safari.traits(), this.safari.meta().book),
        // Used before the first step from here, the binoculars show all three areas.
        ahead: sightsAhead(this.safari.seenIn(area), state, this.safari.traits()),
      };
    });
  });
  protected readonly half = computed(() =>
    this.cards().some(({ ahead, common }) =>
      (ahead.length ? ahead : common).some((mon) => mon.known),
    ),
  );
  /** Where the big button leads. */
  protected readonly goal = computed(() => {
    const card = this.cards()[this.state().at]!;
    return `${card.name} · ${this.i18n.t(SAFARI_NAMES.way[card.way])}`;
  });
}
