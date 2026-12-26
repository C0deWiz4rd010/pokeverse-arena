/**
 * The travel board: the open run, today's scored one, eight regions, the rules in short, and the
 * record. A beginner sees only that. The Safari book comes with the first expedition, the choice of
 * the rank with the second rank, and the equipment piece by piece: both stand where a run starts.
 */
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PluralPipe } from '../../core/i18n/i18n.pipes';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { spriteUrl } from '../../core/utils/dex';
import { SAFARI_REGIONS } from '../../game/modes/safari/areas';
import { ATLAS, ATLAS_SPECIES, countBook } from '../../game/modes/safari/atlas';
import { stars } from '../../game/modes/safari/score';
import type { RegionId } from '../../game/modes/safari/types';
import { openedFrom } from './book-place';
import { SafariDailyComponent } from './daily';
import { SafariGlyphComponent } from './glyph';
import { SafariKitComponent } from './kit';
import { SafariKitGoalComponent } from './kit-goal';
import { SafariMeterComponent } from './meter';
import { SafariRankPickerComponent } from './rank-picker';
import { REGION_LOOK } from './region-look';
import { SafariWords } from './safari-words';
import { SafariService } from './safari.service';
import { SafariStandingComponent } from './standing';

/** What a start can be about: a free run in this region, or the scored one of today. */
export type Trip = RegionId | 'daily';

/**
 * Inputs: `packing` = the trip whose data are being fetched; `lost` = the one whose data could not
 * be had; `blocked` = the run could not be saved. Outputs: `go`, `resume` (also to the result of a
 * run that is over), `reload`.
 */
@Component({
  selector: 'pv-safari-start',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    PluralPipe,
    IconComponent,
    RouterLink,
    SafariDailyComponent,
    SafariGlyphComponent,
    SafariKitComponent,
    SafariKitGoalComponent,
    SafariMeterComponent,
    SafariRankPickerComponent,
    SafariStandingComponent,
  ],
  // Set here and not in the stylesheet, so the path follows the base of the app.
  host: { '[style.--range]': "'url(rpg/backdrops/mountains.png)'" },
  templateUrl: './start.html',
  styleUrl: './start.scss',
})
export class SafariStartComponent {
  protected readonly safari = inject(SafariService);
  protected readonly words = inject(SafariWords);

  readonly packing = input<Trip | null>(null);
  readonly lost = input<Trip | null>(null);
  readonly blocked = input(false);
  readonly go = output<Trip>();
  readonly resume = output<void>();
  readonly reload = output<void>();

  /** The open run, unless it is the one of today: that has its own card. */
  protected readonly open = computed(() => (this.safari.daily().run ? null : this.safari.open()));
  /** The run that ended last: a reload during its last throw must not hide how it went. */
  protected readonly over = computed(() => {
    const state = this.safari.over();
    if (!state || this.safari.daily().run) return null;
    return {
      region: this.words.region(state.region),
      points: state.banked,
      stars: stars(state.banked),
      // The names of the Pokémon come with the traits.
      last: this.safari.traits().length && state.last?.t !== 'camp' ? this.words.last(state) : null,
    };
  });
  protected readonly tiles = SAFARI_REGIONS.map((id) => ({
    id,
    sprite: spriteUrl(REGION_LOOK[id][0]),
    sky: REGION_LOOK[id][1],
    species: ATLAS[id].species,
  }));
  protected readonly fromHere = openedFrom(null);
  protected readonly species = ATLAS_SPECIES;
  protected readonly book = computed(() => countBook(this.safari.meta()));
  protected readonly beginner = computed(() => !this.safari.meta().runs);

  constructor() {
    // A region is kept a moment after its first use, so look whenever this screen opens.
    void this.safari.lookForKept();
  }
}
